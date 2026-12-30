"""One command at a time: what was asked, what the reference did and what the body did.

Usage: ADD_LIB=output/move/libadd.so python tools/command_test.py output/move/model.pt

Each case has 3 s of a first command and then 4 s of the tested one. Only bodies that stand after the first
phase are measured.
"""

import argparse

import numpy as np
import torch

import acceptance
import addsim
from train import Networks, Normalizer, parse_clips

S_CLIP, S_KIND, S_HEADING, S_RUNNING, S_LEFT, S_SINCE = 79, 85, 86, 87, 88, 89
STOP, HEADING, TURN = 0, 1, 3
# name: first command (kind, run), tested command (kind, run), change of heading in degrees
CASES = {
    "stand, hold": ((STOP, 0), (STOP, 0), 0),
    "walk -> stop": ((HEADING, 0), (STOP, 0), 0),
    "run -> stop": ((HEADING, 1), (STOP, 0), 0),
    "walk, hold": ((HEADING, 0), (HEADING, 0), 0),
    "stand -> walk": ((STOP, 0), (HEADING, 0), 0),
    "run, hold": ((HEADING, 1), (HEADING, 1), 0),
    "walk -> run": ((HEADING, 0), (HEADING, 1), 0),
    "stand -> run": ((STOP, 0), (HEADING, 1), 0),
    "walk, turn 90": ((HEADING, 0), (HEADING, 0), 90),
    "walk, turn 180": ((HEADING, 0), (HEADING, 0), 180),
    "stand, turn 90": ((STOP, 0), (TURN, 0), 90),
}


def policy(path):
    state = torch.load(path, map_location="cpu", weights_only=True)
    net = Networks(addsim.OBS, addsim.NU, addsim.DISC)
    net.load_state_dict(state["net"])
    norm = Normalizer(addsim.OBS, "cpu")
    norm.load(state["obs_norm"])
    mean = 0.5 * (addsim.ACTION_HIGH + addsim.ACTION_LOW)
    scale = 0.5 * (addsim.ACTION_HIGH - addsim.ACTION_LOW)

    def act(obs):
        with torch.no_grad():
            return net.actor(norm(torch.from_numpy(obs))).numpy() * scale + mean

    return state, act


def reference_speed(obs):
    """From the first and third target positions of the observation."""
    first = 128
    third = 128 + 2 * 96
    delta = obs[:, third:third + 2] - obs[:, first:first + 2]
    return np.hypot(delta[:, 0], delta[:, 1]) * 15.0


def command(envs, kind, run, heading):
    envs.state[:, S_KIND] = kind
    envs.state[:, S_RUNNING] = run
    envs.state[:, S_HEADING] = heading
    envs.state[:, S_LEFT] = 1.0e6
    envs.state[:, S_SINCE] = 0.0


def run(motions, act, first, then, turn, bodies=64):
    envs = addsim.Envs(motions, bodies, threads=8, seed=7, augment=acceptance.COMMANDS | acceptance.ENDLESS)
    envs.reset()
    heading = acceptance.heading_of(envs.state[:, 3:7]).copy()
    command(envs, first[0], first[1], heading)
    alive = np.ones(bodies, bool)
    for _ in range(90):
        alive &= envs.step(act(envs.obs)) != 1
    ready = alive.copy()
    target = acceptance.heading_of(envs.state[:, 3:7]) + np.radians(turn)
    command(envs, then[0], then[1], target)
    positions, headings, refs, lives = [envs.state[:, :2].copy()], [], [], []
    for _ in range(120):
        alive &= envs.step(act(envs.obs)) != 1
        positions.append(envs.state[:, :2].copy())
        headings.append(acceptance.heading_of(envs.state[:, 3:7]).copy())
        refs.append(reference_speed(envs.obs))
        lives.append(alive.copy())
    positions, headings, refs, lives = map(np.stack, (positions, headings, refs, lives))

    def speed(a, b):
        """Speed of the travel between steps a and b, of the bodies that still stand at b."""
        mask = ready & lives[b - 1]
        if not mask.any():
            return float("nan"), 0
        d = positions[b][mask] - positions[a][mask]
        return float(np.mean(np.hypot(d[:, 0], d[:, 1])) / ((b - a) / 30.0)), int(mask.sum())

    def heading_error(step):
        mask = ready & lives[step - 1]
        if not mask.any():
            return float("nan")
        if then[0] == HEADING:
            d = positions[step][mask] - positions[step - 15][mask]
            value = np.arctan2(d[:, 1], d[:, 0])
        else:
            value = headings[step - 1][mask]
        return float(np.degrees(acceptance.angle(value, target[mask])).mean())

    fell = ready & ~lives[-1]
    when = [int(np.argmin(lives[:, i])) / 30.0 for i in np.where(fell)[0]]
    mask15 = ready & lives[44]
    return {
        "n": int(ready.sum()), "v15": speed(30, 45), "v4": speed(60, 120), "ref": float(refs[30:45][:, mask15].mean()) if mask15.any() else float("nan"),
        "stopped": float((np.hypot(*(positions[45] - positions[30])[mask15].T) * 2 < 0.3).mean()) if mask15.any() else float("nan"),
        "h1": heading_error(30) if then[0] != STOP else float("nan"), "h3": heading_error(90) if then[0] != STOP else float("nan"),
        "falls": int(fell.sum()), "fall_after": float(np.median(when)) if when else float("nan"),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("model")
    parser.add_argument("--clips", default="idle:1.5:a,walk:3:at,run:2.5:at")
    args = parser.parse_args()
    torch.set_num_threads(4)
    state, act = policy(args.model)
    motions = addsim.Motions(parse_clips(args.clips))
    speeds = acceptance.clip_speeds(motions)
    print(f"iteration={state['iteration']} samples={state['samples']}")
    print(f"{'case':16s} {'n':>3s} {'asked':>6s} {'ref':>5s} {'v1-1.5':>6s} {'v2-4':>5s} {'head1s':>6s} {'head3s':>6s} {'falls':>5s} {'after':>6s}")
    for name, (first, then, turn) in CASES.items():
        r = run(motions, act, first, then, turn)
        asked = 0.0 if then[0] != HEADING else speeds[2 if then[1] else 1]
        print(f"{name:16s} {r['n']:3d} {asked:6.2f} {r['ref']:5.2f} {r['v15'][0]:6.2f} {r['v4'][0]:5.2f} {r['h1']:6.0f} {r['h3']:6.0f} "
              f"{r['falls']:5d} {r['fall_after']:5.1f}s" + (f"  stopped at 1.5 s: {100 * r['stopped']:.0f}%" if then[0] == STOP else ""))


if __name__ == "__main__":
    main()
