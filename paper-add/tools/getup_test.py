"""The limit of the get-up, fixed before its training. It drives the game of the page through the timeline.

Usage: ADD_LIB=build/libadd.so python tools/getup_test.py <export folder with the get-up policy>

400 falls, 100 of each cause, none from the training pool: the character goes limp from a stand, from a walk, from a
run, and at the moment in which a thrown ball reaches it (balls alone rarely bring it down). Shoves of 0.2 m/s,
seeds 2000 to 2399, the fall at a random time between 1.5 and 3 s. The game then gets up by itself.

A fall succeeds when: the game starts a get-up (not the old reset); within 6 s of that start the pelvis is above
0.8 m and the neck above 1.2 m, with no new limp state before; nothing falls in the 3 s after that; and then, with a
walk command given 10 s after the fall began, the character walks at 0.8 m/s or more in the last second of 3 s,
without falling. Limit: 90% of the 400. Reported: the time from the start of the get-up to the stand, and the
success by how the body lay (face up, face down, on a side).
"""

import sys

import numpy as np

import addsim
import film

CAUSES = ["stand", "walk", "run", "hit"]
TAKES = 100
F_GETUP = 8


def timeline(cause, at):
    events = [{"do": "stop" if cause in ("stand", "hit") else "walk", "heading": 0, "at": 0}]
    if cause == "run":
        events.append({"do": "run", "heading": 0, "at": at - 1.2})
    if cause == "hit":
        events.append({"do": "ball", "at": at - 0.45})
    events.append({"do": "limp", "at": at})
    events.append({"do": "stop", "at": at + 0.1})
    events.append({"do": "walk", "heading": 0, "at": at + 10.0})
    return events


def take(game, cause, seed):
    """(success, seconds to stand or None, how it lay or None)."""
    at = float(np.random.default_rng(seed).uniform(1.5, 3.0))
    addsim.call("add_game_restart", game.handle, seed, 0.2)
    addsim.call("add_game_timeline", game.handle, film.rows_of(timeline(cause, at)))
    out, status, used = np.zeros(6, np.float32), np.zeros(8, np.float32), np.zeros(film.CMD, np.float32)
    track = np.zeros(film.SUBSTEPS * film.TRACK, np.float32)
    modes, clips, pelvis, neck, places = [], [], [], [], []
    for _ in range(int((at + 13.0) * 30)):
        addsim.call("add_game_play", game.handle, out, status, used)
        addsim.call("add_game_track", game.handle, track)
        last = track[-film.TRACK:]
        modes.append(int(status[0]))
        clips.append(int(status[1]))
        pelvis.append(last[2])
        neck.append(last[2 * 7 + 2])
        places.append(last[:2].copy())
    modes = np.array(modes)
    pressed = int(at * 30) - 1
    limp = np.flatnonzero(modes[pressed:] == 1)
    if not len(limp):
        return False, None, None
    begun = pressed + limp[0]
    active = np.flatnonzero(modes[begun:] == 0)
    if not len(active):
        return False, None, None
    start = begun + active[0]
    flags = game.clips.reshape(-1, addsim.CLIP)[:, 5].astype(int)
    if not flags[clips[start]] & F_GETUP:
        return False, None, None
    name = game.meta["clips"][clips[start]].rsplit("_", 1)[-1]
    lay = "side" if name in ("left", "right") else {"faceup": "face up", "facedown": "face down"}[name]
    stood = next((i for i in range(start, min(start + 180, len(modes))) if pelvis[i] > 0.8 and neck[i] > 1.2), None)
    if stood is None or modes[start:stood + 1].any():
        return False, None, lay
    walk = int((at + 10.0) * 30)
    end = walk + 90
    speed = float(np.hypot(*(places[end - 1] - places[end - 31])))
    ok = not modes[stood:stood + 90].any() and not modes[walk:end].any() and speed >= 0.8
    return bool(ok), (stood - start) / 30.0, lay


def main():
    game = film.Game(sys.argv[1])
    results = []
    for index, cause in enumerate(CAUSES):
        part = [take(game, cause, 2000 + index * TAKES + i) for i in range(TAKES)]
        results.extend(part)
        times = [r[1] for r in part if r[1] is not None]
        print(f"fall from {cause:6s} success {100 * np.mean([r[0] for r in part]):5.1f}%  stood {len(times)}/{len(part)}, "
              f"median {np.median(times) if times else float('nan'):.1f} s", flush=True)
    for lay in ("face up", "face down", "side"):
        part = [r for r in results if r[2] == lay]
        if part:
            print(f"lay {lay:10s} n={len(part):3d} success {100 * np.mean([r[0] for r in part]):5.1f}%")
    times = [r[1] for r in results if r[1] is not None]
    total = float(np.mean([r[0] for r in results]))
    print(f"all: success {100 * total:.1f}%, time to stand median {np.median(times) if times else float('nan'):.1f} s; passed {total >= 0.9}")


if __name__ == "__main__":
    main()
