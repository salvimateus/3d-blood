"""The same fallen state in the game and in the training environment: where do they part?

Usage: ADD_LIB=build/libadd.so python tools/getup_compare.py <export folder> [falls]

For each fall of the frozen test the game is run until its get-up begins. The environment takes the state of the
last limp step, starts the get-up with the call of the training, and both go on with the same policy.
"""

import ctypes
import sys

import numpy as np
import torch

import addsim
import film
import getup_test
from command_test import policy
from skill_envs import SkillEnvs, clips_of

S_CLIP, S_START, S_STEPS = 79, 78, 77
ENDLESS = 4


class Game(film.Game):
    def peek(self):
        state, obs, action = np.zeros(addsim.STATE, np.float32), np.zeros(addsim.OBS, np.float32), np.zeros(addsim.NU, np.float32)
        addsim.call("add_game_peek", self.handle, state, obs, action)
        return state, obs, action


def falls(game, cause, seed):
    """Steps the game through one take; returns the state before the get-up and the game's data after each step of it."""
    at = float(np.random.default_rng(seed).uniform(1.5, 3.0))
    addsim.call("add_game_restart", game.handle, seed, 0.2)
    addsim.call("add_game_timeline", game.handle, film.rows_of(getup_test.timeline(cause, at)))
    out, status, used = np.zeros(6, np.float32), np.zeros(8, np.float32), np.zeros(film.CMD, np.float32)
    before, rows, limp = None, [], False
    for _ in range(int((at + 13) * 30)):
        previous = game.peek()[0]
        addsim.call("add_game_play", game.handle, out, status, used)
        mode = int(status[0])
        limp |= mode == 1
        if before is None and limp and mode == 0:
            before = previous
        if before is not None:
            state, obs, action = game.peek()
            rows.append((state, obs, action, mode))
            if len(rows) >= 180:
                break
    return before, rows


def main():
    torch.set_num_threads(1)
    game = Game(sys.argv[1])
    count = int(sys.argv[2]) if len(sys.argv) > 2 else 40
    _, act = policy("output/skill_getup/model.pt")
    motions = addsim.Motions(clips_of("getup"))
    envs = addsim.Envs(motions, 1, threads=1, seed=1, augment=16 | ENDLESS)
    envs.reset()
    first = {"observation": [], "action": [], "state": []}
    stood_game, stood_env, clip_same, gaps = [], [], [], []
    starts = {"speed": [], "pelvis": [], "spin": []}
    pool = np.load("output/fallen.npz")["states"]
    for i in range(count):
        cause = getup_test.CAUSES[i % 4]
        before, rows = falls(game, cause, 2000 + 100 * (i % 4) + i // 4)
        if before is None:
            continue
        starts["speed"].append(np.linalg.norm(before[43:46]))
        starts["spin"].append(np.abs(before[43:77]).max())
        starts["pelvis"].append(before[2])
        envs.state[0] = before
        mask = np.ones(1, np.uint32)
        addsim.call("add_rise", motions.table, motions.clips, envs.state.reshape(-1), mask, envs.obs.reshape(-1),
                    envs.disc.reshape(-1), envs.demo.reshape(-1))
        state, obs, action, _ = rows[0]
        clip_same.append(int(state[S_CLIP]) == int(envs.state[0, S_CLIP]) and abs(state[S_START] - envs.state[0, S_START]) < 1e-4)
        first["observation"].append(float(np.abs(envs.obs[0] - obs).max()))
        first["action"].append(float(np.abs(act(envs.obs)[0] - action).max()))
        high_game = high_env = None
        for step in range(len(rows)):
            envs.step(act(envs.obs))
            gap = float(np.abs(envs.state[0, :43] - rows[step][0][:43]).max())
            if step == 0:
                first["state"].append(gap)
            if step in (0, 4, 14, 29, 59):
                gaps.append((step, gap))
            if high_game is None and rows[step][0][2] > 0.8:
                high_game = step
            if high_env is None and envs.state[0, 2] > 0.8:
                high_env = step
        stood_game.append(high_game is not None)
        stood_env.append(high_env is not None)
    n = len(stood_game)
    print(f"{n} falls compared")
    print(f"same clip and phase as the game: {sum(clip_same)}/{n}")
    for name, values in first.items():
        print(f"largest difference in the first step, {name}: median {np.median(values):.4f}, worst {np.max(values):.4f}")
    for step in (0, 4, 14, 29, 59):
        values = [g for s, g in gaps if s == step]
        print(f"  pose difference after step {step + 1:2d}: median {np.median(values):.4f}")
    print(f"pelvis above 0.8 m within 6 s: game {100 * np.mean(stood_game):.0f}%, environment from the same states {100 * np.mean(stood_env):.0f}%")
    pool_speed = np.linalg.norm(pool[:, 43:46], axis=1)
    print(f"start of the game falls: root speed median {np.median(starts['speed']):.2f} (training pool {np.median(pool_speed):.2f}), "
          f"fastest joint {np.median(starts['spin']):.2f} (pool {np.median(np.abs(pool[:, 43:77]).max(1)):.2f}), "
          f"pelvis {np.median(starts['pelvis']):.2f} m (pool {np.median(pool[:, 2]):.2f})")


if __name__ == "__main__":
    main()
