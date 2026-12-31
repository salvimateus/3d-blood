"""The jump as a player uses it: over a 0.4 m box and a 0.45 m gap, from a walk and from a run, in the game.

Usage: CREATURE=robot CR_LIB=build/libcreature-game.so python tools/jump_course.py <movement checkpoint> <jump checkpoint>

The key to the right is held all the time. The button is pressed once, at a distance before the obstacle drawn for each
try, as players do not time it alike. A try succeeds when the body gets past the obstacle (on top of the box, or over
the gap) with no fall until 3 s after it landed. 50 tries for each case.
"""

import sys

import numpy as np

import game2d
import sim2d

AT = 7.0
BOX = [-20, 3, -19.9, 0, AT, 0, AT, 0.4, AT + 3, 0.4, AT + 3, 0, 19.9, 0, 20, 3]
GAP = [-20, 3, -19.9, 0, AT, 0, AT, -1.3, AT + 0.45, -1.3, AT + 0.45, 0, 19.9, 0, 20, 3]
DISTANCES = (0.2, 1.2)


def main():
    move = game2d.weights_of(sys.argv[1])
    jump = game2d.weights_of(sys.argv[2])
    for label, level, past in (("box 0.4 m", BOX, AT + 0.4), ("gap 0.45 m", GAP, AT + 0.45 + 0.2)):
        game2d.LEVEL = np.ascontiguousarray(level, np.float32)
        game = game2d.Game(move)
        clip = game.motions.names.index("jump")
        sim2d.LIB.cr_game_skill(game.handle, *sim2d._args(clip, jump))
        for run in (0.0, 1.0):
            rng = np.random.default_rng(31)
            tries = []
            for _ in range(50):
                distance = rng.uniform(*DISTANCES)
                game.step(restart=1.0)
                pressed, fell, over, after = False, False, False, 0
                for _ in range(30 * 16):
                    inputs = np.zeros(13, np.float32)
                    inputs[0], inputs[1] = 1.0, run
                    if not pressed and AT - game.out[13] <= distance:
                        inputs[2], pressed = clip, True
                    sim2d.LIB.cr_game_step(game.handle, *sim2d._args(inputs, game.out))
                    fell = game.out[3] > 0.5
                    over = over or game.out[13] > past
                    after += over
                    if fell or after >= 90:
                        break
                tries.append((distance, over and not fell and pressed))
            good = [d for d, ok in tries if ok]
            print(f"{label}, from a {'run' if run else 'walk'}: {len(good)}/50" +
                  (f", pressed {min(good):.2f} to {max(good):.2f} m before it" if good else ""))


if __name__ == "__main__":
    main()
