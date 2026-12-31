"""The planar game in the native library, as the page runs it.

Usage: CR_LIB=build/libcreature-game.so python tools/game2d.py compare|runs <movement checkpoint>

compare: the game and the training step, from the states of the game, on the ground of the game: the observation,
the action of PyTorch and the pose after one step; and after a restart, the first difference.
runs: 100 walks over the course up to the box, each with other moments of walking and stopping. Share with no fall.
"""

import base64
import ctypes
import json
import os
import re
import sys

import numpy as np
import torch

import sim2d
import test2d

GAME = os.path.join(sim2d.ROOT, "boneco")
LEVEL = np.ascontiguousarray([float(v) for v in re.search(r"const LEVEL = \[([^\]]*)\]", open(GAME + "/web/main.js").read(), re.S)
                              .group(1).replace("\n", " ").split(",")], np.float32)
# The box of the course, where the jump is needed.
BOX = float(re.search(r"const BOX_AT = ([\d.]+)", open(GAME + "/web/main.js").read()).group(1))
S_V, S_CLIP, S_SPEED = 32, 64, 67


def weights_of(path):
    state = torch.load(path, map_location="cpu", weights_only=True)
    parts = [state["obs_norm"]["mean"].numpy(), state["obs_norm"]["std"].numpy()]
    for name in ("actor.0", "actor.2", "actor.4"):
        parts += [state["net"][name + ".weight"].numpy().reshape(-1), state["net"][name + ".bias"].numpy()]
    parts += [0.5 * (sim2d.ACTION_HIGH + sim2d.ACTION_LOW), 0.5 * (sim2d.ACTION_HIGH - sim2d.ACTION_LOW)]
    return np.ascontiguousarray(np.concatenate([np.asarray(p, np.float32) for p in parts]), np.float32)


class Game:
    def __init__(self, weights):
        self.motions = sim2d.Motions()
        make = sim2d.LIB.cr_game_new
        make.restype = ctypes.c_uint64
        self.handle = ctypes.c_uint64(make(*sim2d._args(sim2d.TABLE, self.motions.clips, self.motions.frames, LEVEL)))
        sim2d.LIB.cr_game_policy(self.handle, *sim2d._args(weights))
        self.out = np.zeros(16 + (sim2d.NU + 1) * 3 + 14 * 4 + 6, np.float32)

    def step(self, move=0.0, run=0.0, restart=0.0):
        inputs = np.zeros(13, np.float32)
        inputs[0], inputs[1], inputs[12] = move, run, restart
        sim2d.LIB.cr_game_step(self.handle, *sim2d._args(inputs, self.out))
        return self.out

    def peek(self):
        state, obs, action = np.zeros(sim2d.STATE, np.float32), np.zeros(sim2d.OBS, np.float32), np.zeros(sim2d.NU, np.float32)
        sim2d.LIB.cr_game_peek(self.handle, *sim2d._args(state, obs, action))
        return state, obs, action


def compare(game, act):
    """Walk right over the course; at each step, do the same step with the training code and see how far the two are."""
    game.step(restart=1.0)
    rows = []
    for step in range(int(12 * 30)):
        before, obs_before, _ = game.peek()
        game.step(move=1.0)
        state, obs, action = game.peek()
        limp = game.out[3] > 0.5
        rows.append((step, before, obs_before, state, action, limp))
        if limp:
            break
    worst_action, worst_pose, first = 0.0, 0.0, None
    for step, before, obs_before, after, action, limp in rows[1:]:
        torch_action = act(obs_before[None])[0]
        copy = before.copy()
        copy[S_SPEED] = after[S_SPEED]
        copy[68] = 1.0e6
        rng = np.ones(1, np.uint32)
        outs = [np.zeros(n, np.float32) for n in (sim2d.OBS, sim2d.DISC, sim2d.DISC)]
        sim2d.call("cr_step_line", sim2d.TABLE, game.motions.clips, game.motions.frames, copy, rng, action, LEVEL, *outs)
        a = float(np.abs(torch_action - action).max())
        pose = float(np.abs(copy[: sim2d.NQ] - after[: sim2d.NQ]).max())
        worst_action, worst_pose = max(worst_action, a), max(worst_pose, pose)
        if first is None and (a > 1e-3 or pose > 1e-3) and not limp:
            first = (step, a, pose, float(before[0]))
    print(f"walk right: {len(rows)} steps, {'fell' if rows[-1][5] else 'no fall'} at x {rows[-1][3][0]:.2f} m")
    print(f"game against PyTorch on the same observation: largest action difference {worst_action:.5f}")
    print(f"game against the training step on the same state and ground: largest pose difference after one step {worst_pose:.5f}")
    print("first difference: " + (f"step {first[0]}, x {first[3]:.2f}: action {first[1]:.4f}, pose {first[2]:.4f}" if first else "none above 0.001"))


def runs(game, count=100):
    good, places, restarts, again = 0, [], [], []
    for take in range(count):
        rng = np.random.default_rng(take)
        game.step(restart=1.0)
        fell, move, left = False, 0.0, int(rng.integers(5, 45))
        for _ in range(30 * 40):
            left -= 1
            if left <= 0:
                move = 0.0 if move else 1.0
                left = int(rng.integers(20, 120) if move else rng.integers(5, 25))
            out = game.step(move=move, run=0.0)
            x = out[13]
            if out[3] > 0.5:
                fell = True
                places.append(float(x))
                # The restart: wait for it, then walk on for 3 s with the key held, as a player does.
                for _ in range(150):
                    if game.step(move=1.0)[3] < 0.5:
                        break
                restarts.append(float(game.out[13]))
                again.append(any(game.step(move=1.0)[3] > 0.5 for _ in range(90)) and game.out[13] < restarts[-1] + 1.0)
                break
            if x >= BOX - 0.5:
                break
        good += not fell and game.out[13] >= BOX - 0.5
    print(f"walks over the course up to the box: {good}/{count} with no fall" +
          (f"; falls at x: " + ", ".join(f"{p:.1f}" for p in sorted(places)[:: max(len(places) // 10, 1)]) if places else ""))
    if restarts:
        print(f"restarts: {len(restarts)}, put back at x {min(restarts):.1f} to {max(restarts):.1f}; fell again within 1 m of it: {sum(again)}")
    if restarts and not places:
        return


def main():
    torch.set_num_threads(1)
    game = Game(weights_of(sys.argv[2]))
    if sys.argv[1] == "compare":
        compare(game, test2d.policy(sys.argv[2]))
    else:
        runs(game)


if __name__ == "__main__":
    main()
