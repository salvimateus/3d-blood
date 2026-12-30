"""The training environments of a skill. A share of the episodes starts where the walk or run policy left a
body, with the button just pressed, as in the game. The others start at a random time of the clip.

`python tools/skill_envs.py output/move4/published.pt output/runcmd3/model_000750.pt` collects the pool of those
bodies in output/pool.npz.
"""

import os
import sys

import numpy as np

import addsim

# The order of the clips in every skill training and in the game.
GETUPS = ["skill_getup_faceup", "skill_getup_facedown", "skill_getup_left", "skill_getup_right"]
ORDER = ["idle", "walk", "run", "skill_jump", "skill_crouch", "skill_punch", "skill_kick"] + GETUPS
FALLEN = os.path.join(addsim.ROOT, "output/fallen.npz")
S_CLIP, S_HOLD = 79, 94
A_SKILL = 16
POOL = os.path.join(addsim.ROOT, "output/pool.npz")


def clips_of(skill=None):
    """Clip list for addsim.Motions. Only the clip of the trained skill has a weight."""
    flags = {"idle": "a", "walk": "at", "run": "at"}
    flags.update({name: "cg" for name in GETUPS})
    chosen = GETUPS if skill == "getup" else [f"skill_{skill}"]
    return [(name, 1.0 if skill and name in chosen else 0.0, flags.get(name, "")) for name in ORDER]


class SkillEnvs(addsim.Envs):
    def __init__(self, motions, count, skill, handover=0.6, seed=1, threads=12, push=0.0):
        super().__init__(motions, count, threads=threads, seed=seed, push=push, augment=A_SKILL)
        self.skill, self.handover = skill, handover
        self.clip = None if skill == "getup" else ORDER.index(f"skill_{skill}")
        self.draw = np.random.default_rng(seed + 100)
        pool = np.load(FALLEN if skill == "getup" else POOL)
        # The jump also starts from a run; the other skills start from a stand or a walk.
        self.starts = pool["states"] if skill == "getup" else np.concatenate([pool["walk"], pool["run"][: len(pool["walk"]) // 4]]) if skill == "jump" else pool["walk"]

    def reset(self, mask=None):
        mask = np.ones(self.count, np.uint32) if mask is None else np.ascontiguousarray(mask, np.uint32)
        super().reset(mask)
        ids = np.flatnonzero(mask)
        if self.skill == "getup":
            self._rise(ids)
            return
        if self.skill == "jump" and self.handover < 1.0:
            self._phases(ids)
            return
        press = ids[self.draw.random(len(ids)) < self.handover]
        self.state[press] = self.starts[self.draw.integers(len(self.starts), size=len(press))]
        if self.skill == "crouch":
            self.state[ids, S_HOLD] = self.draw.uniform(0.0, 7.0, len(ids))
        chosen = np.zeros(self.count, np.uint32)
        chosen[press] = 1
        m = self.motions
        for s in self.slices:
            if chosen[s].any():
                addsim.call("add_press", m.table, m.clips, self.state[s].reshape(-1), chosen[s], self.clip,
                            self.obs[s].reshape(-1), self.disc[s].reshape(-1), self.demo[s].reshape(-1))


def _phases(self, ids):
    """The starts of the jump: 30% at the button from the walk policy, 20% from the stand of the clip with the feet
    side by side, 50% inside the push-off, the flight and the landing (0.45 to 1.6 s of the clip)."""
    draw = self.draw.random(len(ids))
    press, stand, phase = ids[draw < 0.3], ids[(draw >= 0.3) & (draw < 0.5)], ids[draw >= 0.5]
    times = np.full(self.count, -1.0, np.float32)
    times[stand] = 0.0
    times[phase] = self.draw.uniform(0.45, 1.6, len(phase))
    self.state[press] = self.starts[self.draw.integers(len(self.starts), size=len(press))]
    chosen = np.zeros(self.count, np.uint32)
    chosen[press] = 1
    m = self.motions
    for s in self.slices:
        if chosen[s].any():
            addsim.call("add_press", m.table, m.clips, self.state[s].reshape(-1), chosen[s], self.clip,
                        self.obs[s].reshape(-1), self.disc[s].reshape(-1), self.demo[s].reshape(-1))
        if (times[s] >= 0).any():
            addsim.call("add_start", m.table, m.clips, self.state[s].reshape(-1), times[s], self.clip,
                        self.obs[s].reshape(-1), self.disc[s].reshape(-1), self.demo[s].reshape(-1))


SkillEnvs._phases = _phases


def _rise(self, ids):
    """60% of the get-ups start from a body that fell, at rest; the others inside the clips."""
    fallen = ids[self.draw.random(len(ids)) < self.handover]
    self.state[fallen] = self.starts[self.draw.integers(len(self.starts), size=len(fallen))]
    chosen = np.zeros(self.count, np.uint32)
    chosen[fallen] = 1
    m = self.motions
    for s in self.slices:
        if chosen[s].any():
            addsim.call("add_rise", m.table, m.clips, self.state[s].reshape(-1), chosen[s],
                        self.obs[s].reshape(-1), self.disc[s].reshape(-1), self.demo[s].reshape(-1))


SkillEnvs._rise = _rise


def collect(move_path, run_path, bodies=256, steps=900):
    """States of bodies that stand, walk or run under commands, once a second."""
    import torch

    import acceptance
    import run_test
    from command_test import HEADING, STOP, command, policy

    torch.set_num_threads(4)
    _, move = policy(move_path)
    _, sprint = policy(run_path)
    motions = addsim.Motions(clips_of())
    rng = np.random.default_rng(3)
    envs = addsim.Envs(motions, bodies, threads=4, seed=3, augment=acceptance.COMMANDS | acceptance.ENDLESS)
    envs.reset()
    act = run_test.Pair(move, sprint, bodies)
    kind, run, heading = np.zeros(bodies), np.zeros(bodies), acceptance.heading_of(envs.state[:, 3:7]).copy()
    left = np.zeros(bodies)
    pool = {"walk": [], "run": []}
    for step in range(steps):
        fresh = left <= 0
        draw = rng.random(bodies)
        kind = np.where(fresh, np.where(draw < 0.4, STOP, HEADING), kind)
        run = np.where(fresh, (draw > 0.75).astype(float), run)
        heading = np.where(fresh, heading + rng.uniform(-np.pi, np.pi, bodies), heading)
        left = np.where(fresh, rng.uniform(1.0, 4.0, bodies), left - 1.0 / 30.0)
        command(envs, kind, run, heading)
        fell = envs.step(act(envs)) == 1
        if fell.any():
            envs.reset(fell.astype(np.uint32))
        if step > 60 and step % 30 == 0:
            clip = envs.state[:, S_CLIP].astype(int)
            good = ~fell & (envs.state[:, 2] > 0.7) & (np.abs(envs.state[:, :2]).max(1) < 8.0)
            pool["walk"].extend(envs.state[good & (clip <= 1)])
            pool["run"].extend(envs.state[good & (clip == 2)])
    out = {}
    for name, states in pool.items():
        states = np.stack(states)
        out[name] = states[rng.permutation(len(states))]
    np.savez(POOL, **out)
    print({k: len(v) for k, v in out.items()})


if __name__ == "__main__":
    collect(sys.argv[1], sys.argv[2])
