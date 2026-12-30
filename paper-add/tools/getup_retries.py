"""What the player sees: of the 400 falls of the frozen test, how many stand after the first, second and third
get-up, and when. The game tries again by itself. The limit of the frozen test stays on the first try.

Usage: ADD_LIB=build/libadd.so python tools/getup_retries.py <export folder>
"""

import sys

import numpy as np

import addsim
import film
import getup_test


def take(game, cause, seed):
    """(number of the get-up that stood, or 4 for the old reset, or 0, and seconds from the fall)."""
    at = float(np.random.default_rng(seed).uniform(1.5, 3.0))
    addsim.call("add_game_restart", game.handle, seed, 0.2)
    addsim.call("add_game_timeline", game.handle, film.rows_of(getup_test.timeline(cause, at)[:-1]))
    out, status, used = np.zeros(6, np.float32), np.zeros(8, np.float32), np.zeros(film.CMD, np.float32)
    flags = game.clips.reshape(-1, addsim.CLIP)[:, 5].astype(int)
    fell, tries, previous, up = None, 0, 0, 0
    for step in range(int((at + 30) * 30)):
        addsim.call("add_game_play", game.handle, out, status, used)
        mode, clip = int(status[0]), int(status[1])
        if fell is None and mode == 1:
            fell = step
        if fell is None:
            continue
        if previous == 1 and mode == 0:
            tries += 1
            if not flags[clip] & getup_test.F_GETUP:
                return 4, (step - fell) / 30.0
        previous = mode
        up = up + 1 if tries and mode == 0 and status[2] > 0.8 else 0
        # Standing for a whole second counts.
        if up >= 30:
            return tries, (step - fell) / 30.0
    return 0, None


def main():
    game = film.Game(sys.argv[1])
    results = []
    for index, cause in enumerate(getup_test.CAUSES):
        results.extend(take(game, cause, 2000 + index * getup_test.TAKES + i) for i in range(getup_test.TAKES))
    tries = np.array([r[0] for r in results])
    times = np.array([r[1] if r[1] is not None else np.nan for r in results])
    for limit, label in ((1, "first get-up"), (2, "by the second"), (3, "by the third")):
        m = (tries >= 1) & (tries <= limit)
        print(f"{label:14s} stands {100 * m.mean():5.1f}%  time from the fall: median {np.median(times[m]):.1f} s, 90th percentile {np.percentile(times[m], 90):.1f} s")
    print(f"put on its feet by the old reset after three failures {100 * (tries == 4).mean():.1f}%, not up after 30 s {100 * (tries == 0).mean():.1f}%")


if __name__ == "__main__":
    main()
