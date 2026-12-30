"""Runs one episode of 10 s in many environments with the mean action of a checkpoint.

Usage: python tools/evaluate.py output/walk/model.pt humanoid_walk [--augment 1] [--envs 256]
"""

import argparse

import numpy as np
import torch

import addsim
from train import Networks, Normalizer, parse_clips


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("model")
    parser.add_argument("clips")
    parser.add_argument("--augment", type=int, default=0)
    parser.add_argument("--envs", type=int, default=256)
    args = parser.parse_args()

    torch.set_num_threads(4)
    state = torch.load(args.model, map_location="cpu", weights_only=True)
    net = Networks(addsim.OBS, addsim.NU, addsim.DISC)
    net.load_state_dict(state["net"])
    norm = Normalizer(addsim.OBS, "cpu")
    norm.load(state["obs_norm"])
    a_mean = 0.5 * (addsim.ACTION_HIGH + addsim.ACTION_LOW)
    a_std = 0.5 * (addsim.ACTION_HIGH - addsim.ACTION_LOW)

    motions = addsim.Motions(parse_clips(args.clips))
    envs = addsim.Envs(motions, args.envs, threads=4, seed=5, augment=args.augment)
    envs.reset()
    clip = envs.state[:, 79].astype(int).copy()
    alive = np.ones(args.envs, bool)
    length = np.zeros(args.envs)
    errors = np.zeros(args.envs)
    with torch.no_grad():
        for _ in range(300):
            action = net.actor(norm(torch.from_numpy(envs.obs))).numpy() * a_std + a_mean
            done = envs.step(action.astype(np.float32))
            errors[alive] += envs.errors()[alive]
            length[alive] += 1
            alive &= done != 1
            alive &= done == 0
            if not alive.any():
                break
    print(f"iteration={state['iteration']} samples={state['samples']} mean_seconds={length.mean() / 30:.2f} "
          f"body_pos_err={errors.sum() / length.sum():.4f}")
    for c, name in enumerate(motions.names):
        chosen = clip == c
        if chosen.any():
            print(f"  started on {name:26s} n={chosen.sum():4d} mean_seconds={length[chosen].mean() / 30:.2f}")


if __name__ == "__main__":
    main()
