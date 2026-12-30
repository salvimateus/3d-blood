"""How long the body takes to reach a new direction while it runs.

Usage: ADD_LIB=build/libadd.so python tools/turn_time.py output/move4/published.pt output/runcmd2/model.pt

1 s of walk, 1.5 s of run, then a run command 90 or 180 degrees to either side. The time counts until the
direction of the travel of the last 0.5 s stays within 20 degrees of the new one, for the next 4.5 s.
"""

import sys

import numpy as np
import torch

import acceptance
import addsim
import run_test
from command_test import HEADING, command, policy
from train import parse_clips


def main():
    torch.set_num_threads(8)
    _, move = policy(sys.argv[1])
    _, sprint = policy(sys.argv[2])
    motions = addsim.Motions(parse_clips(run_test.CLIPS))
    for degrees in (90, 180):
        envs = run_test.make(motions)
        act = run_test.Pair(move, sprint, run_test.BODIES)
        start = acceptance.heading_of(envs.state[:, 3:7]).copy()
        alive = envs.state[:, run_test.S_CLIP].astype(int) != run_test.RUN_CLIP
        target = start + np.radians(degrees) * np.where(np.arange(run_test.BODIES) % 2, 1.0, -1.0)
        positions, lives = [], []
        for seconds, run, heading in [(1.0, 0, start), (1.5, 1, start), (4.5, 1, target)]:
            command(envs, HEADING, run, heading)
            for _ in range(int(seconds * 30)):
                positions.append(envs.state[:, :2].copy())
                alive &= envs.step(act(envs)) != 1
                lives.append(alive.copy())
        positions.append(envs.state[:, :2].copy())
        positions = np.stack(positions)
        begin = 75
        travel = positions[begin + 1:] - positions[begin - 14:-15]
        error = acceptance.angle(np.arctan2(travel[..., 1], travel[..., 0]), target[None])
        inside = error < np.radians(20)
        # Inside from this step to the end.
        stays = np.flip(np.logical_and.accumulate(np.flip(inside, 0), 0), 0)
        kept = lives[-1]
        reached = stays.any(0) & kept
        times = (np.argmax(stays, 0)[reached] + 1) / 30.0
        print(f"turn {degrees:3d}: n={int(lives[begin - 1].sum())}, no fall {100 * kept[lives[begin - 1]].mean():.1f}%, reached "
              f"{100 * reached.sum() / max(kept.sum(), 1):.0f}% of those standing, time median {np.median(times):.2f} s, "
              f"90th percentile {np.percentile(times, 90):.2f} s")


if __name__ == "__main__":
    main()
