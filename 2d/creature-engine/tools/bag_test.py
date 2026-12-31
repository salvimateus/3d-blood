"""The bag in the game: a punch and a kick move it, and walking into it makes no fall.

Usage: CR_LIB=build/libcreature-game.so python tools/bag_test.py <movement> punch=<checkpoint> kick=<checkpoint>
The character walks from the start to a distance of the first bag (hook at x 1.9), stops, and presses the button.
"""

import sys

import numpy as np

import game2d
import sim2d

BAG_X = 1.9


OVERLAP = {}
# The outlines of the drawing: link, two ends in its frame, radius. Its own copy, so that it checks the game.
SHAPES = [(2, -.03, .27, -.072, .385, .024), (0, 0, 0, 0, .1, .11), (1, 0, .06, 0, .17, .15), (1, -.155, .07, -.155, .17, .05), (2, -.015, .17, .025, .17, .118),
          (2, -.03, .04, .02, .04, .05), (3, 0, 0, 0, -.135, .064), (3, 0, -.135, 0, -.27, .053), (4, 0, 0, 0, -.18, .062),
          (4, .005, -.245, .005, -.262, .058), (7, 0, 0, 0, -.21, .082), (7, 0, -.21, 0, -.42, .067), (8, .04, 0, 0, -.14, .068),
          (8, 0, -.14, 0, -.38, .06), (9, -.025, -.012, .125, -.025, .042)]
FAR = {3: 5, 4: 6, 7: 10, 8: 11, 9: 12}


def outline_overlap(out, swing, bag):
    """How far the drawn robot reaches into the drawn bag (a rounded rectangle on its rope), in meters."""
    x, z = (1.9, -1.4)[bag], 2.45
    s, c = np.sin(swing), np.cos(swing)
    facing = out[1]
    worst = 0.0
    u = np.linspace(0, 1, 201)[:, None]
    for row in [(*r, 0) for r in SHAPES] + [(FAR[r[0]], *r[1:], 1) for r in SHAPES if r[0] in FAR]:
        link, ax, az, bx, bz, radius, far = row
        lx, lz, a = out[16 + link * 3 : 19 + link * 3]
        p = np.array([ax, az]) + u * np.array([bx - ax, bz - az])
        px = lx + facing * (np.cos(a) * p[:, 0] - np.sin(a) * p[:, 1]) + far * 0.035 * facing - x
        pz = lz + np.sin(a) * p[:, 0] + np.cos(a) * p[:, 1] + far * 0.012 - z
        t, w = px * s - pz * c, px * c + pz * s
        dt, dw = np.abs(t - 1.25) - (0.5 - 0.12), np.abs(w) - (0.17 - 0.12)
        d = np.hypot(np.maximum(dt, 0), np.maximum(dw, 0)) + np.minimum(np.maximum(dt, dw), 0) - 0.12
        worst = max(worst, float((radius - d).max()))
    return worst
SCENE = ["rest"]


def view(game):
    """x of the root, limp, and the angle and force of the first bag. Keeps the largest overlap of each scene."""
    base = 16 + (sim2d.NU + 1) * 3 + 14 * 4
    worst = max(outline_overlap(game.out, game.out[base + 3 * b], b) for b in (0, 1))
    OVERLAP[SCENE[0]] = max(OVERLAP.get(SCENE[0], 0.0), worst)
    return game.out[13], game.out[3] > 0.5, game.out[base], game.out[base + 1]


def stand_at(game, x):
    game.step(restart=1.0)
    for _ in range(30 * 20):
        game.step(move=1.0)
        if game.out[13] >= x:
            break
    # Long enough for a bag that the walk met to come to rest.
    for _ in range(150):
        game.step()


def main():
    game = game2d.Game(game2d.weights_of(sys.argv[1]))
    skills = dict(pair.split("=", 1) for pair in sys.argv[2:])
    for name, path in skills.items():
        weights = game2d.weights_of(path)
        sim2d.LIB.cr_game_skill(game.handle, *sim2d._args(game.motions.names.index(name), weights))
    for name in skills:
        hits = []
        for distance in np.arange(0.45, 1.25, 0.1):
            SCENE[0] = "approach"
            stand_at(game, BAG_X - distance - 0.25)
            start = view(game)
            inputs = np.zeros(13, np.float32)
            inputs[2] = game.motions.names.index(name)
            sim2d.LIB.cr_game_step(game.handle, *sim2d._args(inputs, game.out))
            swing, force, fell = 0.0, 0.0, False
            for step in range(150):
                SCENE[0] = name if step < 45 else f"swing back after {name}"
                game.step()
                x, limp, angle, blow = view(game)
                swing, force, fell = max(swing, abs(angle)), max(force, blow), fell or limp
            hits.append((BAG_X - start[0], np.degrees(abs(start[2])), np.degrees(swing), force, fell))
        print(f"{name}: distance to the hook (bag angle at the press), swing and force: " +
              "; ".join(f"{d:.2f} m ({a:.0f}) {s:.0f} deg {f:.0f} N{' FELL' if fell else ''}" for d, a, s, f, fell in hits))
    for run in (0.0, 1.0):
        game.step(restart=1.0)
        SCENE[0] = "run" if run else "walk"
        swing, force, fell, passed = 0.0, 0.0, False, False
        for _ in range(30 * 8):
            game.step(move=1.0, run=run)
            x, limp, angle, blow = view(game)
            swing, force, fell = max(swing, abs(angle)), max(force, blow), fell or limp
            if x > BAG_X + 0.9:
                passed = True
                break
        print(f"{'run' if run else 'walk'} into the bag: swing up to {np.degrees(swing):.0f} deg, force up to {force:.0f} N, "
              f"{'got past' if passed else 'stopped at x %.2f' % x}{', FELL' if fell else ', no fall'}")
    # Back and forth under it, so that it comes down on him from both sides.
    game.step(restart=1.0)
    SCENE[0] = "back and forth"
    fell = False
    for step in range(30 * 16):
        game.step(move=1.0 if (step // 75) % 2 == 0 else -1.0)
        if step == 0:
            continue
        fell = fell or view(game)[1]
    print("back and forth at the bag:" + (" FELL" if fell else " no fall"))
    print("largest overlap with a bag, cm: " + ", ".join(f"{k} {v * 100:.2f}" for k, v in OVERLAP.items()))


if __name__ == "__main__":
    main()
