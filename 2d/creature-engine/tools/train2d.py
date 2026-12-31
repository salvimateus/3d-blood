"""PPO with ADD for the planar creatures: the trainer of paper-add with the planar environments in its place.

Usage: CREATURE=robot python train2d.py --out <folder> [--augment 6 --task 1.5] [--skill jump --start <movement model>]
Augment 2 gives random speed commands, 4 rough ground and 32 random friction, mass and strength (use 38). A skill starts 60% of its episodes where the movement
policy of --start left a body.
"""

import os
import sys

import numpy as np
import torch

import getup2d
import sim2d
import test2d

sys.path.insert(0, "/home/salvi/www/salvi/labs/3d-blood/paper-add/tools")
import train

S_CLIP, S_HOLD, S_SPEED, S_LEFT = 64, 70, 67, 68


class Ground(sim2d.Envs):
    """Environments whose ground gets rougher with the samples that they have run."""

    run = 0
    # Share of the episodes on ground that goes down, from the environment variable DOWNHILL.
    downhill = float(os.environ.get("DOWNHILL", "0"))
    lot = np.random.default_rng(9)

    def reset(self, mask=None):
        mask = np.ones(self.count, np.uint32) if mask is None else np.ascontiguousarray(mask, np.uint32)
        super().reset(mask)
        self.state[mask == 1, sim2d.S_LEVEL] *= min(1.0, self.run / sim2d.CURRICULUM)
        if Ground.downhill > 0.0:
            # A share of the grounds goes down ahead (S_SEED above 150000 in sim/src/env.blood).
            ids = np.flatnonzero((mask == 1) & (self.state[:, 71] > 0))
            chosen = ids[self.lot.random(len(ids)) < Ground.downhill]
            self.state[chosen, 71] += 200000.0
            # The level counts at once: these episodes are for the steps down.
            self.state[chosen, sim2d.S_LEVEL] = self.lot.uniform(0.5, 1.0, len(chosen))

    def step(self, actions):
        self.run += self.count
        return super().step(actions)


class SkillEnvs(Ground):
    """Episodes of one skill: some start at the button, from a body that stands or walks."""

    pool = None

    def __init__(self, motions, count, skill, handover=0.6, seed=1, threads=12, push=0.0):
        # A body gets up from flat ground, where it fell flat.
        rough = 0 if skill == "getup" else sim2d.ROUGH
        super().__init__(motions, count, threads=threads, seed=seed, push=push, augment=sim2d.SKILL | rough | sim2d.VARIED)
        self.skill, self.handover = skill, handover
        self.clip = None if skill == "getup" else motions.names.index(skill)
        self.draw = np.random.default_rng(seed + 100)

    def reset(self, mask=None):
        mask = np.ones(self.count, np.uint32) if mask is None else np.ascontiguousarray(mask, np.uint32)
        super().reset(mask)
        ids = np.flatnonzero(mask)
        press = ids[self.draw.random(len(ids)) < self.handover]
        self.state[press] = SkillEnvs.pool[self.draw.integers(len(SkillEnvs.pool), size=len(press))]
        # Every start is at the origin, where the gap and the flat start of the ground are.
        self.state[press, 0] = 0.0
        self.state[ids, sim2d.S_GAP] = 0.0
        self.state[ids, sim2d.S_BAG_X] = 0.0
        if self.skill == "jump":
            gapped = ids[self.draw.random(len(ids)) < 0.5]
            self.state[gapped, sim2d.S_GAP] = self.draw.uniform(0.1, 0.5, len(gapped))
        if self.skill in ("punch", "kick"):
            bagged = press[self.draw.random(len(press)) < 0.5]
            near = 0.65 if self.skill == "punch" else 0.85
            self.state[bagged, sim2d.S_BAG_X] = self.draw.uniform(near, near + 0.2, len(bagged))
            self.state[bagged, sim2d.S_BAG_Z] = 1.85 if self.skill == "punch" else 1.6
        if self.skill == "crouch":
            self.state[ids, S_HOLD] = self.draw.uniform(0.0, 7.0, len(ids))
        m = self.motions
        if self.skill == "getup":
            back = getup2d.on_back(self.state[press])
            buttons = [(press[~back], m.names.index("getup_front")), (press[back], m.names.index("getup_back"))]
        else:
            buttons = [(press, self.clip)]
        for ids_pressed, clip in buttons:
            chosen = np.zeros(self.count, np.uint32)
            chosen[ids_pressed] = 1
            for s in self.slices:
                if chosen[s].any():
                    sim2d.call("cr_press", sim2d.TABLE, m.clips, m.frames, self.state[s].reshape(-1), chosen[s], clip,
                               self.obs[s].reshape(-1), self.disc[s].reshape(-1), self.demo[s].reshape(-1))


def collect(path, bodies=256, steps=600):
    """Bodies that stand or walk under commands of the movement policy, once a second."""
    act = test2d.policy(path)
    motions = sim2d.Motions()
    walk = motions.clips.reshape(-1, 8)[motions.names.index("walk"), 5]
    envs = sim2d.Envs(motions, bodies, threads=4, seed=3, augment=test2d.COMMANDS | test2d.ENDLESS)
    envs.reset()
    rng = np.random.default_rng(3)
    want, left, pool = np.zeros(bodies), np.zeros(bodies), []
    for step in range(steps):
        fresh = left <= 0
        want = np.where(fresh, np.where(rng.random(bodies) < 0.5, 0.0, walk), want)
        left = np.where(fresh, rng.uniform(1.0, 4.0, bodies), left - 1.0 / 30.0)
        envs.state[:, S_SPEED] = want
        envs.state[:, S_LEFT] = 1.0e6
        fell = envs.step(act(envs.obs)) == 1
        if fell.any():
            envs.reset(fell.astype(np.uint32))
        if step > 60 and step % 30 == 0:
            pool.extend(envs.state[~fell])
    return np.stack(pool)


class Obedience:
    """What train.py asks every 50 iterations: the movement numbers of the frozen test, on fewer bodies."""

    @staticmethod
    def run(motions, act):
        no_fall, ok = test2d.movement(act, 0, bodies_count=128, seconds=20.0, seed=5, threads=4)
        out = {"no_fall_20s": float(no_fall)}
        for speed, value in ok.items():
            out[f"ok_{speed:.2f}"] = value
        return out


def clips_of(skill):
    if skill == "getup":
        return {"weights": {name: 1.0 for name in getup2d.CLIPS}}
    return {"weights": {skill: 1.0}}


class Motions(sim2d.Motions):
    def __init__(self, clips=None):
        super().__init__(**(clips or {}))


def main():
    train.addsim = type("Planar", (), {name: getattr(sim2d, name) for name in ("OBS", "NU", "DISC", "STATE", "ACTION_LOW", "ACTION_HIGH", "Envs")})
    train.addsim.Motions = Motions
    train.addsim.Envs = Ground
    train.parse_clips = lambda text: None
    train.acceptance = Obedience
    train.clips_of = clips_of
    train.SkillEnvs = SkillEnvs
    if "--skill" in sys.argv:
        start = sys.argv[sys.argv.index("--start") + 1]
        skill = sys.argv[sys.argv.index("--skill") + 1]
        SkillEnvs.pool = getup2d.fallen(start, 4096, 7) if skill == "getup" else collect(start)
        print(f"{len(SkillEnvs.pool)} starting bodies", flush=True)
    train.main()


if __name__ == "__main__":
    main()
