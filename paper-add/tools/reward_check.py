"""What a body earns in the key phase of a skill, when it does the skill and when it stays safe.

Usage: ADD_LIB=build/libadd.so python tools/reward_check.py <crouch|punch|kick> [checkpoint of that skill]

Bodies start inside the clip. Three controllers with no learning: the motor targets are the pose of the reference,
a pose half way to it from the stand, or the stand. With a checkpoint, its own policy too, and the imitation reward
of its discriminator for each. The key phase is where the reference is at the target of the skill.
"""

import sys

import numpy as np

import addsim
from skill_envs import SkillEnvs, clips_of

# Clip times of the key phase, in seconds.
PHASE = {"crouch": (1.0, 1.2), "punch": (0.43, 0.57), "jump": (1.05, 1.2)}


def main():
    skill = sys.argv[1]
    motions = addsim.Motions(clips_of(skill))
    frames = addsim.load_clip("skill_" + skill)[0]
    if skill == "kick":
        import gen_skills

        peak = int(np.argmax([gen_skills.pose(f.astype(float))[0][[9, 12], 2].max() for f in frames]))
        low, high = (peak - 2) / 30.0, (peak + 2) / 30.0
    else:
        low, high = PHASE[skill]
    stand = addsim.idle_clip()[0][0]
    act, value = None, None
    if len(sys.argv) > 2:
        import torch

        import train
        from command_test import policy

        state, act = policy(sys.argv[2])
        net = train.Networks(addsim.OBS, addsim.NU, addsim.DISC)
        net.load_state_dict(state["net"])
        scale = state["diff_norm"]["scale"].float().cpu().clamp_min(1e-4)

        def value(diff):
            with torch.no_grad():
                p = torch.sigmoid(net.disc(torch.from_numpy(diff) / scale)).squeeze(-1)
                return (-torch.log((1 - p).clamp_min(1e-4)) * train.REWARD_SCALE).numpy()

    controllers = {"reference pose": 1.0, "half way": 0.5, "stand (safe)": 0.0}
    if act:
        controllers["trained policy"] = None
    for label, share in controllers.items():
        envs = SkillEnvs(motions, 256, skill, handover=0.0, seed=11, threads=3)
        envs.reset()
        # Start before the key phase, with the button held for a crouch.
        envs.state[:, 94] = 6.0 if skill == "crouch" else 0.0
        heights, tasks, discs = [], [], []
        alive = np.ones(256, bool)
        for _ in range(75):
            time = envs.state[:, 78] + envs.state[:, 77] / 30.0
            at = np.clip(np.rint((time + 1 / 30) * 30).astype(int), 0, len(frames) - 1)
            if share is None:
                action = act(envs.obs)
            else:
                action = np.clip(stand[6:34] + share * (frames[at, 6:34] - stand[6:34]), addsim.ACTION_LOW, addsim.ACTION_HIGH)
            done = envs.step(action.astype(np.float32))
            time = envs.state[:, 78] + envs.state[:, 77] / 30.0
            inside = alive & (done == 0) & (time >= low) & (time <= high)
            heights.extend(envs.state[inside, 2])
            tasks.extend(envs.task[inside])
            if value:
                discs.extend(value((envs.demo - envs.disc)[inside]))
            alive &= done == 0
        line = f"{label:16s} n={len(tasks):5d}  pelvis {np.median(heights) if heights else float('nan'):.2f} m  key reward {np.mean(tasks) if tasks else 0:.3f}"
        if value:
            line += f"  imitation reward {np.mean(discs):.3f}"
        print(line + f"  standing at the end {100 * alive.mean():.0f}%")


if __name__ == "__main__":
    main()
