"""Does the character obey? Random commands for 60 s in many bodies, and the numbers of the acceptance test.

Usage: python tools/acceptance.py output/move/model.pt idle:3:a,walk:3:at,run:2:at

A body that falls starts again, so that the falls do not remove the hard commands from the numbers.
Speed: 1.5 s after a new command, against the speed of the walk or run clip, and against zero for a stop.
Speeds are means over the 0.5 s before the instant. A fall before the instant fails the command.
Fall: a part other than a foot touches the ground, or the body is 1 m from the reference.

Limits for stand, walk and turn (`passed`):
- no fall in 20 s of random commands in 90% of the bodies;
- heading of walk and turn commands within 15 degrees, 1 s after a turn of up to 60 degrees, or 2 s after a
  larger one, because the reference needs time to turn;
- 85% of the walk commands, 90% of the stop commands and 85% of the turns in place carried out.
The first limits are reported too: heading of all moving commands 1 s after any turn, and no fall in 60 s.
"""

import argparse

import numpy as np

import addsim

# Positions in the state of sim/src/env.blood.
S_CLIP, S_KIND, S_HEADING, S_RUNNING, S_SINCE = 79, 85, 86, 87, 89
COMMANDS, ENDLESS = 2, 4
WINDOW = 15
# Half side of the arena, as in sim/src/tune.blood.
ARENA = 12.0
TYPES = ["stop", "walk", "run", "turn"]


def heading_of(q):
    x, y, z, w = q[:, 0], q[:, 1], q[:, 2], q[:, 3]
    return np.arctan2(2 * (x * y + z * w), 1 - 2 * (y * y + z * z))


def angle(a, b):
    return np.abs((a - b + np.pi) % (2 * np.pi) - np.pi)


def clip_speeds(motions):
    meta = motions.clips.reshape(-1, addsim.CLIP)
    return np.hypot(meta[:, 6], meta[:, 7]) / ((meta[:, 1] - 1) / meta[:, 2])


def run(motions, act, bodies=256, seconds=60.0, seed=123):
    """`act` gives the actions of the policy for a batch of observations."""
    envs = addsim.Envs(motions, bodies, seed=seed, augment=COMMANDS | ENDLESS)
    envs.reset()
    speeds = clip_speeds(motions)
    flags = motions.clips.reshape(-1, addsim.CLIP)[:, 5].astype(int)
    turning = [c for c in range(len(flags)) if flags[c] & 4]
    walk, sprint = min(turning, key=lambda c: speeds[c]), max(turning, key=lambda c: speeds[c])
    fell_ever = np.zeros(bodies, bool)
    falls = 0
    past = np.zeros((WINDOW + 1, bodies, 2))
    age = np.zeros(bodies, int)
    # The command that each body is following: its type, -1 for none.
    kind = np.full(bodies, -1)
    since = np.zeros(bodies, int)
    goal = np.zeros(bodies)
    # The turn that the command asked for when it came.
    size = np.zeros(bodies)
    windows = np.zeros((bodies, int(np.ceil(seconds / 20.0))), bool)
    settled = {t: [] for t in TYPES}
    heading_errors = {t: [] for t in TYPES}
    asked = {t: [] for t in TYPES}
    real = {t: [] for t in TYPES}
    passed = {t: [] for t in TYPES}
    lost = {t: 0 for t in TYPES}
    total = {t: 0 for t in TYPES}
    for step in range(int(seconds * 30)):
        past = np.roll(past, -1, axis=0)
        past[-1] = envs.state[:, :2]
        done = envs.step(act(envs.obs))
        age += 1
        since += 1
        state = envs.state
        fresh = (done == 0) & (np.rint(state[:, S_SINCE] * 30).astype(int) == 0)
        code = state[:, S_KIND].astype(int)
        for i in np.where(fresh)[0]:
            kind[i] = 0 if code[i] == 0 else 3 if code[i] == 3 else 2 if state[i, S_RUNNING] > 0.5 else 1
            since[i], goal[i] = 0, state[i, S_HEADING]
            size[i] = angle(state[i, S_HEADING], heading_of(state[i:i + 1, 3:7])[0])
        failed = done == 1
        windows[failed, step // 600] = True
        for i in np.where(failed)[0]:
            falls += 1
            fell_ever[i] = True
            if kind[i] >= 0 and since[i] <= 45:
                name = TYPES[kind[i]]
                lost[name] += 1
                total[name] += 1
                passed[name].append(False)
        travel = state[:, :2] - past[1]
        speed = np.hypot(travel[:, 0], travel[:, 1]) / (WINDOW / 30.0)
        standing = ~failed & (age > WINDOW) & ((flags[state[:, S_CLIP].astype(int)] & 2) != 0)
        # At the edge of the arena a command can be refused by the wall: those are not measured. Falls are.
        standing &= np.abs(state[:, :2]).max(1) < ARENA - 1.0
        for index, name in enumerate(TYPES):
            at = standing & (kind == index) & (since == 30) & (index != 0)
            direction = heading_of(state[:, 3:7]) if name == "turn" else np.arctan2(travel[:, 1], travel[:, 0])
            heading_errors[name].extend(angle(direction[at], goal[at]))
            small = size <= np.radians(60)
            at = standing & (kind == index) & (index != 0) & np.where(small, since == 30, since == 60)
            settled[name].extend(angle(direction[at], goal[at]))
            at = standing & (kind == index) & (since == 45)
            wanted = speeds[walk] if name == "walk" else speeds[sprint] if name == "run" else 0.0
            asked[name].extend(np.full(at.sum(), wanted))
            real[name].extend(speed[at])
            if name == "turn":
                passed[name].extend(angle(heading_of(state[at, 3:7]), goal[at]) < np.radians(15))
            else:
                passed[name].extend(np.abs(speed[at] - wanted) < 0.3)
            total[name] += int(at.sum())
        if failed.any():
            envs.reset(failed.astype(np.uint32))
            age[failed] = 0
            kind[failed] = -1

    mean = lambda values, missing: float(np.mean(values)) if len(values) else missing
    every = np.concatenate([np.degrees(np.asarray(heading_errors[t])) for t in TYPES[1:]])
    moving_errors = [abs(r - a) for t in ("walk", "run") for r, a in zip(real[t], asked[t])]
    result = {
        "heading_err_deg": mean(every, 180.0), "heading_within_15": mean(every < 15, 0.0),
        "speed_err": mean(moving_errors, 9.0), "speed_within_03": mean(passed["walk"] + passed["run"], 0.0),
        "stop_within_1_5s": mean(passed["stop"], 0.0), "no_fall_60s": float(1.0 - fell_ever.mean()),
        "falls_per_body_minute": falls / bodies * 60.0 / seconds,
    }
    for name in TYPES:
        result[f"{name}_n"] = total[name]
        result[f"{name}_asked"] = mean(asked[name], 0.0)
        result[f"{name}_real"] = mean(real[name], float("nan"))
        result[f"{name}_heading_deg"] = mean(np.degrees(heading_errors[name]), float("nan"))
        result[f"{name}_fell"] = lost[name] / max(total[name], 1)
        result[f"{name}_ok"] = mean(passed[name], 0.0)
    result["no_fall_20s"] = float(1.0 - windows.mean())
    result["heading_settled_deg"] = mean(np.degrees(settled["walk"] + settled["turn"]), 180.0)
    result["run_heading_settled_deg"] = mean(np.degrees(settled["run"]), float("nan"))
    result["passed"] = bool(result["no_fall_20s"] >= 0.9 and result["heading_settled_deg"] < 15 and result["walk_ok"] >= 0.85
                            and result["stop_ok"] >= 0.9 and result["turn_ok"] >= 0.85)
    return result


def table(result):
    lines = [f"  {'command':6s} {'n':>5s} {'asked':>6s} {'real':>5s} {'heading':>7s} {'fell':>5s} {'ok':>5s}"]
    for name in TYPES:
        lines.append(f"  {name:6s} {result[name + '_n']:5d} {result[name + '_asked']:6.2f} {result[name + '_real']:5.2f} "
                     f"{result[name + '_heading_deg']:7.0f} {100 * result[name + '_fell']:4.0f}% {100 * result[name + '_ok']:4.0f}%")
    return "\n".join(lines)


def main():
    import torch

    from command_test import policy
    from train import parse_clips

    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("model")
    parser.add_argument("clips")
    args = parser.parse_args()
    torch.set_num_threads(4)
    state, act = policy(args.model)
    result = run(addsim.Motions(parse_clips(args.clips)), act)
    print(f"iteration={state['iteration']} samples={state['samples']}")
    print(table(result))
    for name in ["no_fall_20s", "heading_settled_deg", "walk_ok", "stop_ok", "turn_ok", "passed", "heading_err_deg",
                 "speed_err", "no_fall_60s", "falls_per_body_minute"]:
        print(f"  {name:22s} {result[name]}")


if __name__ == "__main__":
    main()
