"""PPO with the Adversarial Differential Discriminator (ADD), on the Blood simulator.

The equations follow the paper (arXiv 2505.04961) and the MimicKit agent (Apache-2.0).
The physics and the observations run in Blood on the CPU; the networks learn on the GPU.
"""

import argparse
import json
import math
import os
import signal
import time

import numpy as np
import torch
from torch import nn

import acceptance
import addsim
from skill_envs import SkillEnvs, clips_of

HIDDEN = (1024, 512)
ACTION_STD = 0.05
STEPS = 32
GAMMA, LAMBDA, CLIP, ADV_CLIP, BOUND_WEIGHT = 0.99, 0.95, 0.2, 4.0, 10.0
ACTOR_LR, CRITIC_LR, DISC_LR, DISC_DECAY = 1e-4, 1e-4, 2.5e-4, 1e-4
# Epochs and minibatch size as a multiple of the number of environments.
ACTOR, CRITIC, DISC_LOOP = (5, 4), (2, 2), (2, 2)
REPLAY_SIZE, REPLAY_PER_ITER = 200000, 1000
GRAD_PENALTY, LOGIT_REG, REWARD_SCALE = 2.0, 0.01, 2.0
NORMALIZER_SAMPLES = 100_000_000


def body(inputs):
    layers, size = [], inputs
    for width in HIDDEN:
        linear = nn.Linear(size, width)
        nn.init.zeros_(linear.bias)
        layers += [linear, nn.ReLU()]
        size = width
    return nn.Sequential(*layers), size


class Networks(nn.Module):
    def __init__(self, obs, actions, disc):
        super().__init__()
        trunk, size = body(obs)
        mean = nn.Linear(size, actions)
        nn.init.uniform_(mean.weight, -0.01, 0.01)
        nn.init.zeros_(mean.bias)
        self.actor = nn.Sequential(*trunk, mean)
        trunk, size = body(obs)
        value = nn.Linear(size, 1)
        nn.init.zeros_(value.bias)
        self.critic = nn.Sequential(*trunk, value)
        trunk, size = body(disc)
        logit = nn.Linear(size, 1)
        nn.init.uniform_(logit.weight, -1.0, 1.0)
        nn.init.zeros_(logit.bias)
        self.disc = nn.Sequential(*trunk, logit)


class Normalizer:
    """Running mean and deviation of the observations."""

    def __init__(self, size, device):
        self.mean = torch.zeros(size, device=device)
        self.std = torch.ones(size, device=device)
        self.square = torch.ones(size, device=device)
        self.count = 0
        self._clear()

    def _clear(self):
        self.new_count, self.new_sum, self.new_square = 0, 0.0, 0.0

    def record(self, x):
        self.new_count += len(x)
        self.new_sum = self.new_sum + x.sum(0)
        self.new_square = self.new_square + (x * x).sum(0)

    def update(self):
        if self.new_count == 0:
            return
        total = self.count + self.new_count
        keep, add = self.count / total, self.new_count / total
        self.mean = keep * self.mean + add * self.new_sum / self.new_count
        self.square = keep * self.square + add * self.new_square / self.new_count
        self.count = total
        self.std = (self.square - self.mean * self.mean).clamp_min(1e-8).sqrt()
        self._clear()

    def __call__(self, x):
        return ((x - self.mean) / self.std).clamp(-10.0, 10.0)

    def state(self):
        return {"mean": self.mean, "std": self.std, "square": self.square, "count": self.count}

    def load(self, state):
        self.mean, self.std, self.square, self.count = state["mean"], state["std"], state["square"], state["count"]


class DiffNormalizer:
    """The difference vector has zero as its target, so it is only scaled by its mean magnitude."""

    def __init__(self, size, device):
        self.scale = torch.ones(size, device=device)
        self.count, self.new_count, self.new_sum = 0, 0, 0.0

    def record(self, x):
        self.new_count += len(x)
        self.new_sum = self.new_sum + x.abs().sum(0)

    def update(self):
        if self.new_count == 0:
            return
        total = self.count + self.new_count
        self.scale = self.count / total * self.scale + self.new_count / total * self.new_sum / self.new_count
        self.count, self.new_count, self.new_sum = total, 0, 0.0

    def __call__(self, x):
        return x / self.scale.clamp_min(1e-4)

    def state(self):
        return {"scale": self.scale, "count": self.count}

    def load(self, state):
        self.scale, self.count = state["scale"], state["count"]


class Batches:
    """Minibatches that cycle through a random order of the samples."""

    def __init__(self, size, device):
        self.size, self.device = size, device
        self.order, self.head = torch.randperm(size, device=device), 0

    def take(self, n):
        if self.head + n > self.size:
            self.order, self.head = torch.randperm(self.size, device=self.device), 0
        out = self.order[self.head:self.head + n]
        self.head += n
        return out


def parse_clips(text):
    clips = []
    for part in text.split(","):
        name, *rest = part.split(":")
        weight = float(rest[0]) if rest else 1.0
        clips.append((name, weight, rest[1] if len(rest) > 1 else ""))
    return clips


class Trainer:
    def __init__(self, args):
        self.args = args
        torch.manual_seed(args.seed)
        torch.set_float32_matmul_precision("high")
        torch.set_num_threads(2)
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self.motions = addsim.Motions(clips_of(args.skill) if args.skill else parse_clips(args.clips))
        if args.skill:
            self.envs = SkillEnvs(self.motions, args.envs, args.skill, threads=args.threads, seed=args.seed, push=args.push)
            # The test starts every episode as the button does.
            self.test = SkillEnvs(self.motions, 256, args.skill, handover=1.0, threads=args.threads, seed=args.seed + 7)
        else:
            self.envs = addsim.Envs(self.motions, args.envs, threads=args.threads, seed=args.seed, push=args.push,
                                    augment=args.augment)
            self.test = addsim.Envs(self.motions, 256, threads=args.threads, seed=args.seed + 7, augment=args.augment)
        self.net = Networks(addsim.OBS, addsim.NU, addsim.DISC).to(self.device)
        self.actor_opt = torch.optim.SGD(self.net.actor.parameters(), ACTOR_LR, momentum=0.9)
        self.critic_opt = torch.optim.SGD(self.net.critic.parameters(), CRITIC_LR, momentum=0.9)
        self.disc_opt = torch.optim.SGD(self.net.disc.parameters(), DISC_LR, momentum=0.9, weight_decay=DISC_DECAY)
        self.obs_norm = Normalizer(addsim.OBS, self.device)
        self.diff_norm = DiffNormalizer(addsim.DISC, self.device)
        low = torch.tensor(addsim.ACTION_LOW, device=self.device)
        high = torch.tensor(addsim.ACTION_HIGH, device=self.device)
        self.a_mean, self.a_std = 0.5 * (high + low), 0.5 * (high - low)
        # Exploration noise for each action, in normalized units. The jump explores twice as much at hips and knees.
        self.noise = torch.full((addsim.NU,), ACTION_STD, device=self.device)
        # The positions of the hips and knees are those of the 3D body; a planar creature has fewer actions.
        if args.skill == "jump" and addsim.NU == 28:
            self.noise[[14, 15, 16, 17, 21, 22, 23, 24]] = 2.0 * ACTION_STD

        n, size = args.envs, STEPS * args.envs
        blank = lambda *shape: torch.zeros(shape, device=self.device)
        self.obs = blank(STEPS, n, addsim.OBS)
        self.next_obs = blank(STEPS, n, addsim.OBS)
        self.actions = blank(STEPS, n, addsim.NU)
        self.logp = blank(STEPS, n)
        self.done = blank(STEPS, n)
        self.task = blank(STEPS, n)
        self.diff = blank(STEPS, n, addsim.DISC)
        self.replay = blank(REPLAY_SIZE, addsim.DISC)
        self.replay_count, self.replay_head = 0, 0
        self.batches = Batches(size, self.device)
        self.iteration, self.samples, self.seconds = 0, 0, 0.0

    def logp_of(self, mean, action):
        z = (action - mean) / self.noise
        return -0.5 * (z * z).sum(-1) - self.noise.log().sum() - addsim.NU * 0.5 * math.log(2.0 * math.pi)

    def to_env(self, normalized):
        return (normalized * self.a_std + self.a_mean).cpu().numpy()

    @torch.no_grad()
    def rollout(self):
        envs = self.envs
        learn = self.samples < NORMALIZER_SAMPLES
        falls, ends, length_sum = 0, 0, 0.0
        obs = torch.from_numpy(envs.obs).to(self.device)
        for t in range(STEPS):
            self.obs[t] = obs
            if learn:
                self.obs_norm.record(obs)
            mean = self.net.actor(self.obs_norm(obs))
            action = mean + self.noise * torch.randn_like(mean)
            self.actions[t] = action
            self.logp[t] = self.logp_of(mean, action)
            done = envs.step(self.to_env(action))
            self.task[t] = torch.from_numpy(envs.task).to(self.device)
            self.next_obs[t] = torch.from_numpy(envs.obs).to(self.device)
            self.diff[t] = torch.from_numpy(envs.demo - envs.disc).to(self.device)
            self.done[t] = torch.from_numpy(done.astype(np.float32)).to(self.device)
            finished = done != 0
            if finished.any():
                falls += int(np.count_nonzero(done == 1))
                ends += int(np.count_nonzero(finished))
                length_sum += float(envs.state[finished, 77].sum())
                envs.reset(done)
            obs = torch.from_numpy(envs.obs).to(self.device)
        return {"train_episodes": ends, "train_falls": falls, "train_length": length_sum / max(ends, 1)}

    def learn(self):
        args, n, size = self.args, self.args.envs, STEPS * self.args.envs
        diff = self.diff.reshape(size, -1)
        with torch.no_grad():
            logits = torch.cat([self.net.disc(self.diff_norm(part)) for part in diff.split(16384)]).squeeze(-1)
            prob = torch.sigmoid(logits)
            reward = (-torch.log((1.0 - prob).clamp_min(1e-4)) * REWARD_SCALE).reshape(STEPS, n)
            disc_reward = float(reward.mean())
            reward = reward + args.task * self.task
            if self.samples < NORMALIZER_SAMPLES:
                self.diff_norm.record(diff)

            value = lambda x: torch.cat([self.net.critic(self.obs_norm(p)) for p in x.split(16384)]).squeeze(-1)
            next_value = value(self.next_obs.reshape(size, -1)).reshape(STEPS, n)
            next_value = torch.where(self.done == 1.0, torch.zeros_like(next_value), next_value)
            returns = torch.empty_like(reward)
            returns[-1] = reward[-1] + GAMMA * next_value[-1]
            for t in range(STEPS - 2, -1, -1):
                lam = LAMBDA * (self.done[t] == 0.0)
                returns[t] = reward[t] + GAMMA * ((1.0 - lam) * next_value[t] + lam * returns[t + 1])
            adv = returns - value(self.obs.reshape(size, -1)).reshape(STEPS, n)
            std, mean = torch.std_mean(adv)
            adv = ((adv - mean) / std.clamp_min(1e-5)).clamp(-ADV_CLIP, ADV_CLIP)

            keep = size if self.replay_count < REPLAY_SIZE else REPLAY_PER_ITER
            keep = min(keep, REPLAY_SIZE)
            picked = diff[torch.randperm(size, device=self.device)[:keep]]
            at = (self.replay_head + torch.arange(keep, device=self.device)) % REPLAY_SIZE
            self.replay[at] = picked
            self.replay_head = (self.replay_head + keep) % REPLAY_SIZE
            self.replay_count = min(self.replay_count + keep, REPLAY_SIZE)

        obs, actions = self.obs.reshape(size, -1), self.actions.reshape(size, -1)
        logp, adv, returns = self.logp.reshape(size), adv.reshape(size), returns.reshape(size)

        batch = CRITIC[1] * n
        for _ in range(CRITIC[0] * size // batch):
            i = self.batches.take(batch)
            loss = (returns[i] - self.net.critic(self.obs_norm(obs[i])).squeeze(-1)).square().mean()
            self.critic_opt.zero_grad(set_to_none=True)
            loss.backward()
            self.critic_opt.step()

        batch = ACTOR[1] * n
        for _ in range(ACTOR[0] * size // batch):
            i = self.batches.take(batch)
            mean = self.net.actor(self.obs_norm(obs[i]))
            ratio = torch.exp(self.logp_of(mean, actions[i]) - logp[i])
            gain = torch.minimum(adv[i] * ratio, adv[i] * ratio.clamp(1.0 - CLIP, 1.0 + CLIP))
            outside = (mean + 1.0).clamp_max(0.0).square().sum(-1) + (mean - 1.0).clamp_min(0.0).square().sum(-1)
            loss = -gain.mean() + BOUND_WEIGHT * outside.mean()
            self.actor_opt.zero_grad(set_to_none=True)
            loss.backward()
            self.actor_opt.step()

        batch = DISC_LOOP[1] * n
        steps = DISC_LOOP[0] * size // batch
        accuracy = torch.zeros(2, device=self.device)
        bce = nn.functional.binary_cross_entropy_with_logits
        for _ in range(steps):
            i = self.batches.take(batch)
            replay = torch.randint(0, self.replay_count, (batch,), device=self.device)
            negative = self.diff_norm(torch.cat([diff[i], self.replay[replay]])).requires_grad_(True)
            # The only positive sample of ADD: a difference of zero.
            positive = torch.zeros(1, addsim.DISC, device=self.device, requires_grad=True)
            neg_logit = self.net.disc(negative)
            pos_logit = self.net.disc(positive)
            loss = 0.5 * (bce(pos_logit, torch.ones_like(pos_logit)) + bce(neg_logit, torch.zeros_like(neg_logit)))
            loss = loss + LOGIT_REG * self.net.disc[-1].weight.square().sum()
            neg_grad, = torch.autograd.grad(neg_logit.sum(), negative, create_graph=True)
            pos_grad, = torch.autograd.grad(pos_logit.sum(), positive, create_graph=True)
            loss = loss + GRAD_PENALTY * 0.5 * (neg_grad.square().sum(-1).mean() + pos_grad.square().sum(-1).mean())
            self.disc_opt.zero_grad(set_to_none=True)
            loss.backward()
            self.disc_opt.step()
            with torch.no_grad():
                accuracy += torch.stack([(neg_logit < 0).float().mean(), (pos_logit > 0).float().mean()])
        accuracy /= steps
        self.obs_norm.update()
        self.diff_norm.update()
        return {"disc_reward": disc_reward, "command_reward": float(self.task.mean()), "disc_neg_acc": float(accuracy[0]), "disc_pos_acc": float(accuracy[1])}

    @torch.no_grad()
    def evaluate(self, seconds=10.0):
        """One episode of each test environment with the mean action."""
        envs = self.test
        envs.reset()
        alive = np.ones(envs.count, bool)
        fell = np.zeros(envs.count, bool)
        length = np.zeros(envs.count)
        error_sum, error_count = 0.0, 0
        for _ in range(int(seconds * 30) + 1):
            obs = torch.from_numpy(envs.obs).to(self.device)
            action = self.net.actor(self.obs_norm(obs))
            done = envs.step(self.to_env(action))
            errors = envs.errors()
            error_sum += float(errors[alive].sum())
            error_count += int(alive.sum())
            length[alive] += 1
            fell |= alive & (done == 1)
            alive &= done == 0
            if not alive.any():
                break
        return {"test_length": float(length.mean()), "test_full": float((length >= 299).mean()), "test_no_fall": float(1.0 - fell.mean()),
                "body_pos_err": error_sum / max(error_count, 1)}

    def obedience(self):
        def act(obs):
            return self.to_env(self.net.actor(self.obs_norm(torch.from_numpy(obs).to(self.device))))

        with torch.no_grad():
            return acceptance.run(self.motions, act)

    def save(self, path):
        state = {
            "net": self.net.state_dict(), "actor_opt": self.actor_opt.state_dict(),
            "critic_opt": self.critic_opt.state_dict(), "disc_opt": self.disc_opt.state_dict(),
            "obs_norm": self.obs_norm.state(), "diff_norm": self.diff_norm.state(),
            "replay": self.replay[:self.replay_count].cpu(), "replay_head": self.replay_head,
            "iteration": self.iteration, "samples": self.samples, "seconds": self.seconds, "args": vars(self.args),
        }
        torch.save(state, path + ".tmp")
        os.replace(path + ".tmp", path)

    def load(self, path, weights_only_start=False):
        state = torch.load(path, map_location=self.device, weights_only=True)
        if weights_only_start and self.args.skill:
            # A skill has another reward than the policy that it starts from: a critic and a discriminator of that
            # reward make the first updates diverge. Only the way to move the body carries over.
            actor = {k.removeprefix("actor."): v for k, v in state["net"].items() if k.startswith("actor.")}
            self.net.actor.load_state_dict(actor)
            self.obs_norm.load(state["obs_norm"])
            self.obs_norm.count = min(self.obs_norm.count, 3_000_000)
            return
        self.net.load_state_dict(state["net"])
        self.obs_norm.load(state["obs_norm"])
        self.diff_norm.load(state["diff_norm"])
        if weights_only_start:
            # The new data must be able to move the normalizers.
            self.obs_norm.count = min(self.obs_norm.count, 3_000_000)
            self.diff_norm.count = min(self.diff_norm.count, 3_000_000)
            return
        self.actor_opt.load_state_dict(state["actor_opt"])
        self.critic_opt.load_state_dict(state["critic_opt"])
        self.disc_opt.load_state_dict(state["disc_opt"])
        replay = state["replay"].to(self.device)
        self.replay[:len(replay)] = replay
        self.replay_count, self.replay_head = len(replay), state["replay_head"]
        self.iteration, self.samples, self.seconds = state["iteration"], state["samples"], state["seconds"]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    parser.add_argument("--clips", default="humanoid_spinkick", help="name[:weight[:flags]],... (flags: see addsim.Motions)")
    parser.add_argument("--augment", type=int, default=0, help="1: falls and clip changes by chance; 2: random commands")
    parser.add_argument("--task", type=float, default=0.0, help="weight of the reward for doing what the command asks")
    parser.add_argument("--envs", type=int, default=4096)
    parser.add_argument("--threads", type=int, default=12)
    parser.add_argument("--samples", type=float, default=200e6)
    parser.add_argument("--hours", type=float, default=3.0)
    parser.add_argument("--push", type=float, default=0.0, help="chance of a shove in each control step")
    parser.add_argument("--start", default="", help="checkpoint that gives the first weights")
    parser.add_argument("--skill", default="", help="jump, crouch, punch or kick: the training of one skill, see tools/skill_envs.py")
    parser.add_argument("--seed", type=int, default=1)
    args = parser.parse_args()
    os.makedirs(args.out, exist_ok=True)
    with open(os.path.join(args.out, "args.json"), "w") as handle:
        json.dump(vars(args), handle)

    stop = []
    for name in (signal.SIGTERM, signal.SIGINT):
        signal.signal(name, lambda *_: stop.append(True))

    trainer = Trainer(args)
    checkpoint = os.path.join(args.out, "model.pt")
    if os.path.exists(checkpoint):
        trainer.load(checkpoint)
        print(f"resumed at iteration {trainer.iteration}, {trainer.samples} samples", flush=True)
    elif args.start:
        trainer.load(args.start, weights_only_start=True)
        print(f"first weights from {args.start}", flush=True)
    trainer.envs.reset()
    log_path = os.path.join(args.out, "log.jsonl")
    begun = time.time()

    while trainer.samples < args.samples and time.time() - begun < args.hours * 3600 and not stop:
        start = time.time()
        row = trainer.rollout()
        rolled = time.time()
        row.update(trainer.learn())
        trainer.iteration += 1
        trainer.samples += STEPS * args.envs
        trainer.seconds += time.time() - start
        if not all(bool(torch.isfinite(p).all()) for p in trainer.net.parameters()):
            raise SystemExit(f"Traceback: a weight is not finite at iteration {trainer.iteration}; the last checkpoint is kept")
        row.update(iteration=trainer.iteration, samples=trainer.samples, hours=trainer.seconds / 3600,
                   rollout_s=rolled - start, learn_s=time.time() - rolled)
        if trainer.iteration % 50 == 0 or trainer.iteration == 1:
            row.update(trainer.evaluate())
            if args.augment & 2:
                row.update(trainer.obedience())
            trainer.save(checkpoint)
            if trainer.iteration % 250 == 0:
                trainer.save(os.path.join(args.out, f"model_{trainer.iteration:06d}.pt"))
        with open(log_path, "a") as handle:
            handle.write(json.dumps(row) + "\n")
        if trainer.iteration % 10 == 0 or "test_length" in row:
            print(" ".join(f"{k}={v:.4g}" if isinstance(v, float) else f"{k}={v}" for k, v in row.items()), flush=True)

    trainer.save(checkpoint)
    print("stopped" if stop else "finished", f"at iteration {trainer.iteration}, {trainer.samples} samples", flush=True)


if __name__ == "__main__":
    main()
