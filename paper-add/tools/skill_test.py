"""The limits of the skills, fixed before their training. It drives the game of the page through the timeline.

Usage: ADD_LIB=build/libadd.so python tools/skill_test.py <export folder> [skill ...]

The export folder is one of tools/export_policy.py. 200 takes for each case, seeds 1000 to 1199, shoves of
0.2 m/s (the "variation" of a take), and the button at a random time between 1.5 and 3 s. Half of the takes
start from a stand and half from a walk. The jump also has a case from a run, which is reported apart and
is not part of the limit. The punch also has a case of two punches, the second 1.6 s after the first.

A take succeeds when the three things are true:
1. Start: a body leaves, by more than 5 cm, the place that it has in the same take without the button, less
   than 0.3 s after the button.
2. No fall from the button until 3 s after the end of the skill. A fall is the limp mode of the game.
3. The skill itself:
   jump    no foot touches the floor for 0.15 s or more, with both ankles more than 5 cm above their place.
           Reported: the rise of the pelvis above its standing height.
   crouch  the button held for 6.5 s: the pelvis stays below 60% of its standing height for 5 s in one piece,
           and is above 80% again 2.5 s after the release.
   punch   a fist gets 80% of the arm length or more in front of its shoulder, within 15 cm of the height
           of the shoulder. Reported: the top speed of that fist.
   kick    a foot goes above the hip of its leg. Reported: the top speed of that foot.
The limit is 90% of the takes, for each skill and for the two punches. Speeds and heights are medians over the takes
with the skill done and no fall.
"""

import os
import sys

import numpy as np

import addsim
import film

TAKES = 200
RATE = 240
STAND = 0.882
ANKLE = STAND - 0.085 - 0.4215 - 0.4099
ARM = 0.2748 + 0.2589
# Bodies of the model: pelvis, shoulders, fists, hips and feet of the two sides.
SHOULDERS, FISTS, HIPS, FEET = (3, 6), (5, 8), (9, 12), (11, 14)
# Seconds that each skill takes from the button, for the window in which a fall counts.
LENGTH = {"jump": 2.5, "crouch": 7.5, "punch": 1.5, "kick": 2.7}
HOLD = 6.5
SECOND = 1.6


def play(game, events, seed, seconds):
    """The last substep of each control step, all substeps, and the mode of each step."""
    addsim.call("add_game_restart", game.handle, seed, 0.2)
    addsim.call("add_game_timeline", game.handle, film.rows_of(events))
    out, status, used = np.zeros(6, np.float32), np.zeros(8, np.float32), np.zeros(film.CMD, np.float32)
    track = np.zeros(film.SUBSTEPS * film.TRACK, np.float32)
    frames, modes = [], []
    for _ in range(int(round(seconds * 30))):
        addsim.call("add_game_play", game.handle, out, status, used)
        addsim.call("add_game_track", game.handle, track)
        frames.append(track.reshape(film.SUBSTEPS, film.TRACK).copy())
        modes.append(int(status[0]))
    return np.stack(frames), np.array(modes)


def body(frames, b):
    return frames[..., b * 7:b * 7 + 3]


def longest(mask):
    best = run = 0
    for value in mask:
        run = run + 1 if value else 0
        best = max(best, run)
    return best


def judge(skill, frames, press):
    """Whether the skill was carried out after control step `press`, and the number that is reported."""
    last = frames[:, -1]
    if skill == "jump":
        window = last[press:press + 75]
        feet = np.stack([body(window, f)[:, 2] for f in FEET], 1)
        air = (window[:, 137] < 0.5) & (window[:, 138] < 0.5) & (feet.min(1) > ANKLE + 0.05)
        return longest(air) >= 5, float(body(window, 0)[:, 2].max() - STAND)
    if skill == "crouch":
        pelvis = body(last[press:], 0)[:, 2]
        low = longest(pelvis[:int(HOLD * 30)] < 0.6 * STAND) >= 150
        up = pelvis[int(HOLD * 30):int((HOLD + 2.5) * 30)]
        return low and bool((up > 0.8 * STAND).any()), float(pelvis.min())
    window = frames[press:press + (45 if skill == "punch" else 90)]
    flat = window.reshape(-1, film.TRACK)
    q = flat[:, 3:7]
    forward = np.stack([1 - 2 * (q[:, 1] ** 2 + q[:, 2] ** 2), 2 * (q[:, 0] * q[:, 1] + q[:, 2] * q[:, 3])], 1)
    forward /= np.linalg.norm(forward, axis=1, keepdims=True)
    reached, speed = False, 0.0
    for side in (0, 1):
        if skill == "punch":
            end = body(flat, FISTS[side])
            rel = end - body(flat, SHOULDERS[side])
            hit = ((rel[:, :2] * forward).sum(1) >= 0.8 * ARM) & (np.abs(rel[:, 2]) <= 0.15)
        else:
            end = body(flat, FEET[side])
            hit = end[:, 2] > body(flat, HIPS[side])[:, 2]
        if hit.any():
            reached = True
            speed = max(speed, float(np.linalg.norm(np.diff(end, axis=0), axis=1).max() * RATE))
    return bool(reached), speed


def case(game, skill, start, double=False):
    results = []
    for take in range(TAKES):
        rng = np.random.default_rng(take)
        press = float(rng.uniform(1.5, 3.0))
        before = [{"do": "stop", "at": 0}]
        if start in ("walk", "run"):
            before = [{"do": "walk", "heading": 0, "at": 0}]
        if start == "run":
            before.append({"do": "run", "heading": 0, "at": press - 1.2})
        action = {"do": skill, "at": press}
        if skill == "crouch":
            action["hold"] = HOLD
        presses = [action] + ([dict(action, at=press + SECOND)] if double else [])
        length = LENGTH[skill] + (SECOND if double else 0.0)
        seconds = press + length + 3.0
        frames, modes = play(game, before + presses, 1000 + take, seconds)
        plain, _ = play(game, before, 1000 + take, press + 0.5)
        first = next(i for i in range(len(frames)) if (i + 1) / 30.0 >= press - 1e-6)
        steps = len(plain) - first
        away = np.stack([np.linalg.norm(body(frames[first:first + steps, -1], b) - body(plain[first:, -1], b), axis=1) for b in range(15)], 1)
        moved = np.where(away.max(1) > 0.05)[0]
        delay = (moved[0] + 1) / 30.0 if len(moved) else 9.0
        done, value = judge(skill, frames, first)
        if double:
            again = next(i for i in range(len(frames)) if (i + 1) / 30.0 >= press + SECOND - 1e-6)
            done = done and judge(skill, frames, again)[0]
        fell = bool((modes[first:] == 1).any())
        results.append((done, fell, delay, value))
    done, fell, delay, value = (np.array(v) for v in zip(*results))
    good = done & ~fell & (delay < 0.3)
    return {"success": float(good.mean()), "done": float(done.mean()), "fell": float(fell.mean()), "started": float((delay < 0.3).mean()),
            "delay": float(np.median(delay)), "value": float(np.median(value[done & ~fell])) if (done & ~fell).any() else float("nan")}


def main():
    game = film.Game(sys.argv[1])
    skills = sys.argv[2:] or ["crouch", "jump", "punch", "kick"]
    unit = {"jump": "m of rise", "crouch": "m lowest pelvis", "punch": "m/s of the fist", "kick": "m/s of the foot"}
    for skill in skills:
        cases = [("stand", False), ("walk", False)] + ([("run", False)] if skill == "jump" else []) + \
            ([("stand", True)] if skill == "punch" else [])
        counted = []
        for start, double in cases:
            r = case(game, skill, start, double)
            name = f"{skill} from a {start}" + (", two punches" if double else "")
            print(f"{name:30s} success {100 * r['success']:5.1f}%  (done {100 * r['done']:.0f}%, fell {100 * r['fell']:.0f}%, "
                  f"start in time {100 * r['started']:.0f}%, median {r['delay']:.2f} s)  {r['value']:.2f} {unit[skill]}", flush=True)
            if start != "run" and not double:
                counted.append(r["success"])
            if double:
                print(f"  two punches passed: {r['success'] >= 0.9}")
        print(f"{skill}: {100 * np.mean(counted):.1f}% of the takes from a stand and a walk; passed {bool(np.mean(counted) >= 0.9)}", flush=True)


if __name__ == "__main__":
    os.environ.setdefault("OMP_NUM_THREADS", "4")
    main()
