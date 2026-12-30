"""Control steps per second of the environment (physics, observations, resets), without learning."""

import argparse
import time

import numpy as np

import addsim

parser = argparse.ArgumentParser()
parser.add_argument("--envs", type=int, default=4096)
parser.add_argument("--threads", type=int, default=12)
parser.add_argument("--seconds", type=float, default=20.0)
args = parser.parse_args()

motions = addsim.Motions([("humanoid_spinkick", 1.0, "")])
envs = addsim.Envs(motions, args.envs, threads=args.threads)
envs.reset()
rng = np.random.default_rng(0)
noise = (rng.standard_normal((args.envs, addsim.NU)) * 0.05 * 0.5 * (addsim.ACTION_HIGH - addsim.ACTION_LOW)).astype(np.float32)

# A policy that follows the reference keeps the bodies upright, which is the load of a trained run.
frames = motions.table.reshape(-1, addsim.TABLE_FRAME)


def reference_actions():
    times = envs.state[:, 78] + envs.state[:, 77] / 30.0
    count, fps = int(motions.clips[1]), motions.clips[2]
    index = ((times * fps).astype(int) + 1) % (count - 1)
    pose = motions.raw[index, 6:]
    return pose.astype(np.float32) + noise


steps, falls = 0, 0
start = time.time()
while time.time() - start < args.seconds:
    done = envs.step(reference_actions())
    falls += int(np.count_nonzero(done))
    envs.reset(done)
    steps += args.envs
rate = steps / (time.time() - start)
print(f"envs={args.envs} threads={args.threads} control_steps_per_second={rate:.0f} mean_episode_steps={steps / max(falls, 1):.1f}")
