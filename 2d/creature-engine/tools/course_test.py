"""The course of the page, walked from the start to the end and back.

Usage: CREATURE=robot CR_LIB=build/libcreature-game.so python tools/course_test.py <movement checkpoint>

100 takes, each with other moments of walking and stopping. A take succeeds when the body reaches the end (BOX_AT of
web/main.js) and comes back to the start with no fall.
"""

import sys

import numpy as np

import game2d


def main():
    game = game2d.Game(game2d.weights_of(sys.argv[1]))
    out_falls, back_falls, stuck, good = [], [], 0, 0
    takes = 100
    for take in range(takes):
        rng = np.random.default_rng(take)
        game.step(restart=1.0)
        way, walking, left, done = 1.0, False, int(rng.integers(5, 45)), False
        for _ in range(30 * 90):
            left -= 1
            if left <= 0:
                walking = not walking
                left = int(rng.integers(20, 120) if walking else rng.integers(5, 25))
            out = game.step(move=way if walking else 0.0)
            x = float(out[13])
            if out[3] > 0.5:
                (out_falls if way > 0 else back_falls).append(x)
                done = True
                break
            if way > 0 and x >= game2d.BOX:
                way = -1.0
            elif way < 0 and x <= 0.0:
                good += 1
                done = True
                break
        stuck += not done
    print(f"start to end and back: {good}/{takes} with no fall; falls on the way out {len(out_falls)}, on the way back "
          f"{len(back_falls)}, neither in 90 s {stuck}")
    for label, places in (("out", out_falls), ("back", back_falls)):
        if places:
            print(f"falls on the way {label} at x:", ", ".join(f"{p:.1f}" for p in sorted(places)))


if __name__ == "__main__":
    main()
