"""The limits of the run in the page. The move policy drives all, the run policy drives the run and its brake.

Usage: ADD_LIB=build/libadd.so python tools/run_test.py output/move4/published.pt output/runcmd2/model.pt

Handover, the same as in the page: the run policy takes over when the reference starts the run clip, and gives
back when the reference has left the run and its brake walk has ended.
A fall: a part other than a foot touches the ground, or the body is 1 m from the reference. 512 bodies, seed 17.
A scripted case measures only the bodies that stand when the tested command comes, and leaves out the bodies
whose first pose is in the run.

Limits:
1. run straight: mean speed of the last second of 2.5 s of run, after 1 s of walk: 2.5 m/s or more.
2. stop after a run (1 s walk, 2.5 s run, 3 s stop): no fall from the stop command on in 95% of the bodies.
3. back to a walk (1 s walk, 2.5 s run, 3 s walk): no fall from the walk command on in 95% of the bodies.
4. random commands for 20 s, each walk or run by equal chance, a new one every 1 to 4 s, with a new heading
   anywhere on the circle: no fall in 90% of the bodies.
5. turn while running (1 s walk, 1.5 s run, 2.5 s run at 45 to 180 degrees to either side, all sizes by equal
   chance): no fall from the turn on in 90% of the bodies.
The arena wall is at 12 m and acts as in the page. A fall at the wall counts.
"""

import os
import sys

import numpy as np
import torch

import acceptance
import addsim
from command_test import HEADING, STOP, command, policy
from train import parse_clips

S_CLIP, S_BRAKE = 79, 90
RUN_CLIP = 2
BODIES = 512
SEED = 17
CLIPS = "idle:3:a,walk:3:at,run:2:at"


class Pair:
    """Two policies and the handover between them."""

    def __init__(self, move, sprint, bodies):
        self.move, self.sprint = move, sprint
        self.active = np.zeros(bodies, bool)

    def __call__(self, envs):
        clip = envs.state[:, S_CLIP].astype(int)
        self.active = (clip == RUN_CLIP) | (self.active & (envs.state[:, S_BRAKE] > 0))
        return np.where(self.active[:, None], self.sprint(envs.obs), self.move(envs.obs))


def make(motions):
    envs = addsim.Envs(motions, BODIES, threads=10, seed=SEED, augment=acceptance.COMMANDS | acceptance.ENDLESS)
    envs.reset()
    return envs


def scripted(motions, move, sprint, parts, rng):
    """`parts` are (seconds, kind, run, turn). Returns the share with no fall in the last part, and its speed."""
    envs = make(motions)
    act = Pair(move, sprint, BODIES)
    start = acceptance.heading_of(envs.state[:, 3:7]).copy()
    alive = envs.state[:, S_CLIP].astype(int) != RUN_CLIP
    turns = rng.uniform(np.radians(45), np.radians(180), BODIES) * rng.choice([-1.0, 1.0], BODIES)
    for seconds, kind, run, turn in parts:
        command(envs, kind, run, start + (turns if turn else 0.0))
        before = alive.copy()
        positions = []
        for _ in range(int(seconds * 30)):
            positions.append(envs.state[:, :2].copy())
            alive &= envs.step(act(envs)) != 1
    travel = envs.state[:, :2] - positions[-30]
    speed = float(np.hypot(travel[:, 0], travel[:, 1])[alive].mean()) if alive.any() else 0.0
    return float(alive[before].mean()) if before.any() else 0.0, speed, int(before.sum())


def random_run(motions, move, sprint, rng):
    envs = make(motions)
    act = Pair(move, sprint, BODIES)
    alive = np.ones(BODIES, bool)
    left = np.zeros(BODIES)
    kind_run = np.zeros(BODIES)
    heading = acceptance.heading_of(envs.state[:, 3:7]).copy()
    for _ in range(600):
        fresh = left <= 0
        kind_run[fresh] = rng.integers(0, 2, fresh.sum())
        heading[fresh] += rng.uniform(-np.pi, np.pi, fresh.sum())
        left[fresh] = rng.uniform(1.0, 4.0, fresh.sum())
        since = envs.state[:, 89].copy()
        command(envs, HEADING, kind_run, heading)
        envs.state[:, 89] = np.where(fresh, 0.0, since)
        left -= 1.0 / 30.0
        alive &= envs.step(act(envs)) != 1
    return float(alive.mean())


def measure(motions, move, sprint):
    rng = np.random.default_rng(SEED)
    _, speed, _ = scripted(motions, move, sprint, [(1, HEADING, 0, 0), (2.5, HEADING, 1, 0)], rng)
    stop, _, stop_n = scripted(motions, move, sprint, [(1, HEADING, 0, 0), (2.5, HEADING, 1, 0), (3, STOP, 0, 0)], rng)
    walk, _, walk_n = scripted(motions, move, sprint, [(1, HEADING, 0, 0), (2.5, HEADING, 1, 0), (3, HEADING, 0, 0)], rng)
    turn, _, turn_n = scripted(motions, move, sprint, [(1, HEADING, 0, 0), (1.5, HEADING, 1, 0), (2.5, HEADING, 1, 1)], rng)
    free = random_run(motions, move, sprint, rng)
    rows = [("run straight, m/s", speed, 2.5, BODIES), ("stop after a run, no fall", stop, 0.95, stop_n),
            ("back to a walk, no fall", walk, 0.95, walk_n), ("random 20 s, no fall", free, 0.90, BODIES),
            ("turn while running, no fall", turn, 0.90, turn_n)]
    return rows


def main():
    torch.set_num_threads(int(os.environ.get("OMP_NUM_THREADS", "4")))
    state_move, move = policy(sys.argv[1])
    state_run, sprint = policy(sys.argv[2])
    rows = measure(addsim.Motions(parse_clips(CLIPS)), move, sprint)
    print(f"move {state_move['samples'] / 1e6:.0f}M  run {state_run['samples'] / 1e6:.0f}M ({sys.argv[2]})")
    for name, value, limit, n in rows:
        shown = f"{value:5.2f}" if limit > 1 else f"{100 * value:4.1f}%"
        print(f"  {name:28s} {shown}  limit {limit if limit > 1 else f'{100 * limit:.0f}%'}  n={n}  {'ok' if value >= limit else 'NOT'}")
    print("passed", all(value >= limit for _, value, limit, _ in rows))


if __name__ == "__main__":
    main()
