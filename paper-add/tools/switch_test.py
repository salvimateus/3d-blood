"""Walk to run and back with two policies: the run policy drives the run and the brake back to a walk.

Usage: ADD_LIB=build/libadd.so python tools/switch_test.py output/move4/published.pt output/run/model.pt
"""

import os
import sys

import numpy as np
import torch

import acceptance
import addsim
from command_test import HEADING, STOP, command, policy
from train import parse_clips

S_CLIP, S_BRAKE, S_HEADING, S_KIND = 79, 90, 85 + 1, 85
RUN_CLIP, WALK_CLIP = 2, 1
BODIES = 64
HOLD = os.environ.get("HOLD", "1") == "1"
# name: the commands in turn as (seconds, kind, run, turn in degrees)
# The run cases are short: at 3.5 m/s the wall of the arena is a few seconds away.
CASES = {
    "run straight 2.5 s": [(1, HEADING, 0, 0), (2.5, HEADING, 1, 0)],
    "stand -> run": [(2, STOP, 0, 0), (3, HEADING, 1, 0)],
    "walk -> run -> walk": [(2, HEADING, 0, 0), (2.5, HEADING, 1, 0), (3, HEADING, 0, 0)],
    "run -> stop": [(1, HEADING, 0, 0), (2.5, HEADING, 1, 0), (3, STOP, 0, 0)],
    "run, turn 90": [(1, HEADING, 0, 0), (1.5, HEADING, 1, 0), (2, HEADING, 1, 90)],
}


def main():
    torch.set_num_threads(4)
    _, move = policy(sys.argv[1])
    _, sprint = policy(sys.argv[2])
    motions = addsim.Motions(parse_clips("idle:3:a,walk:3:at,run:2:at"))
    print(f"move {sys.argv[1]}  run {sys.argv[2]}")
    for name, parts in CASES.items():
        envs = addsim.Envs(motions, BODIES, threads=8, seed=7, augment=acceptance.COMMANDS | acceptance.ENDLESS)
        envs.reset()
        start = acceptance.heading_of(envs.state[:, 3:7]).copy()
        # Bodies that start in the middle of a run are not part of the test.
        alive = envs.state[:, S_CLIP].astype(int) != RUN_CLIP
        total = int(alive.sum())
        fast = np.zeros(BODIES, bool)
        report = []
        for seconds, kind, run, turn in parts:
            command(envs, kind, run, start + np.radians(turn))
            positions = [envs.state[:, :2].copy()]
            before = alive.sum()
            for _ in range(int(seconds * 30)):
                clip = envs.state[:, S_CLIP].astype(int)
                # HOLD=0: the move policy takes over as soon as the reference leaves the run.
                fast = (clip == RUN_CLIP) | (HOLD & fast & (clip == WALK_CLIP) & (envs.state[:, S_BRAKE] > 0))
                actions = np.where(fast[:, None], sprint(envs.obs), move(envs.obs))
                alive &= envs.step(actions) != 1
                positions.append(envs.state[:, :2].copy())
            travel = (positions[-1] - positions[-31])[alive]
            speed = float(np.hypot(travel[:, 0], travel[:, 1]).mean()) if alive.any() else float("nan")
            label = "stop" if kind == STOP else "run" if run else "walk"
            report.append(f"{label}{f' {turn} deg' if turn else ''} {speed:.2f} m/s, {before - alive.sum()} fell")
        print(f"  {name:22s} n={total}  " + " | ".join(report) + f"  | standing at the end {alive.sum()}")


if __name__ == "__main__":
    main()
