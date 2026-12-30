"""Fallen bodies at rest, the starts of the get-up training, in output/fallen.npz.

Usage: python tools/fallen_pool.py output/move4/published.pt output/runcmd3/model_000750.pt

A body under the walk or run policy, at a random moment of standing, walking or running, or just after a hard hit,
goes limp and falls by the physics alone until it rests.
"""

import os
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import torch

import acceptance
import addsim
import run_test
from command_test import HEADING, STOP, command, policy
from skill_envs import FALLEN, clips_of

CAUSES = ["stand", "walk", "run", "hit"]


def fall(state, hit, rng):
    """The state after at most 4 s limp, or None if the body did not come down and rest."""
    q, v = state[:43].copy(), state[43:77].copy()
    if hit:
        angle = rng.uniform(0, 2 * np.pi)
        v[:2] += rng.uniform(1.5, 3.5) * np.array([np.cos(angle), np.sin(angle)], np.float32)
        v[3:6] += rng.normal(0, 2.0, 3).astype(np.float32)
    target, warm = np.zeros(addsim.NU, np.float32), np.zeros(addsim.WARM, np.float32)
    for tenth in range(40):
        addsim.physics(q, v, target, 0.0, 24, warm)
        if tenth > 8 and np.linalg.norm(v[:3]) < 0.25:
            break
    if not (q[2] < 0.5 and np.linalg.norm(v[:3]) < 0.5 and np.isfinite(q).all()):
        return None
    out = state.copy()
    out[:43], out[43:77] = q, v
    out[96:] = 0.0
    return out


def main():
    torch.set_num_threads(3)
    _, move = policy(sys.argv[1])
    _, sprint = policy(sys.argv[2])
    motions = addsim.Motions(clips_of())
    bodies = 256
    envs = addsim.Envs(motions, bodies, threads=3, seed=5, augment=acceptance.COMMANDS | acceptance.ENDLESS)
    envs.reset()
    act = run_test.Pair(move, sprint, bodies)
    rng = np.random.default_rng(5)
    picked = []
    start = acceptance.heading_of(envs.state[:, 3:7]).copy()
    for cause in CAUSES:
        kind, run = (STOP, 0) if cause in ("stand", "hit") else (HEADING, int(cause == "run"))
        envs.reset()
        command(envs, kind, run, start)
        for step in range(150):
            fell = envs.step(act(envs)) == 1
            if fell.any():
                envs.reset(fell.astype(np.uint32))
            command(envs, kind, run, start)
            if step >= 45 and step % 15 == 0:
                picked.extend((cause, s.copy()) for s in envs.state[~fell])
    rng.shuffle(picked)
    pool = ThreadPoolExecutor(3)
    seeds = rng.integers(0, 2**31, len(picked))
    results = list(pool.map(lambda a: (a[0][0], fall(a[0][1], a[0][0] == "hit", np.random.default_rng(a[1]))),
                            zip(picked[:6000], seeds[:6000])))
    states = np.stack([s for _, s in results if s is not None])
    causes = [c for c, s in results if s is not None]
    # How each body lies: the chest up, down or to a side.
    x, y, z, w = states[:, 3], states[:, 4], states[:, 5], states[:, 6]
    chest = 2 * (x * z - w * y)
    lies = np.where(chest > 0.6, "face up", np.where(chest < -0.6, "face down", "side"))
    np.savez(FALLEN, states=states)
    print(f"{len(states)} fallen states of {len(results)} falls: " + ", ".join(f"{c} {causes.count(c)}" for c in CAUSES) + "; " +
          ", ".join(f"{name} {int((lies == name).sum())}" for name in ("face up", "face down", "side")))


if __name__ == "__main__":
    main()
