"""One-control-step comparison of the Blood simulator against the Newton rollout of build/ref."""

import os
import sys

import numpy as np

import addsim

data = np.load(os.path.join(addsim.ROOT, "build/ref/rollout.npz"))
qpos, qvel, action, done = data["qpos"], data["qvel"], data["action"], data["done"]
BALL_Q, BALL_D, HINGE_Q = addsim.BALL_Q, addsim.BALL_D, addsim.HINGE_Q
PELVIS_COM = np.array([0.0, 0.0, 0.11319495])


def rotate(q, v):
    u, w = q[:3], q[3]
    t = 2.0 * np.cross(u, v)
    return v + w * t + np.cross(u, t)


def conj(q):
    return np.array([-q[0], -q[1], -q[2], q[3]])


def to_blood(q, v, ball_parent, root_com):
    q, v = q.astype(np.float32).copy(), v.astype(np.float32).copy()
    if ball_parent:
        for at, d in zip(BALL_Q, BALL_D):
            v[d:d + 3] = rotate(conj(q[at:at + 4]), v[d:d + 3])
    if root_com:
        v[:3] -= np.cross(v[3:6], rotate(q[3:7], PELVIS_COM))
    return q, v


def targets(a):
    out = np.clip(a, addsim.ACTION_LOW, addsim.ACTION_HIGH).astype(np.float32)
    for at, d in zip(BALL_Q, BALL_D):
        k = d - 6
        angle = np.linalg.norm(out[k:k + 3])
        if angle > np.pi:
            out[k:k + 3] *= (angle - 2.0 * np.pi) / angle
    return out


def quat_angle(a, b):
    return 2.0 * np.arccos(min(1.0, abs(float(np.dot(a, b) / np.linalg.norm(a) / np.linalg.norm(b)))))


def run(ball_parent, root_com, every=1):
    errors = {"root_pos": [], "root_rot": [], "joint": [], "root_vel": [], "dof_vel": [], "still_root_pos": []}
    for t in range(0, len(qpos) - 1, every):
        for e in range(qpos.shape[1]):
            if done[t, e] != 0:
                continue
            q, v = to_blood(qpos[t, e], qvel[t, e], ball_parent, root_com)
            want_q, want_v = to_blood(qpos[t + 1, e], qvel[t + 1, e], ball_parent, root_com)
            start = q.copy()
            warm = np.zeros(addsim.WARM, np.float32)
            addsim.physics(q, v, targets(action[t, e]), 1.0, 8, warm)
            errors["root_pos"].append(np.linalg.norm(q[:3] - want_q[:3]))
            errors["still_root_pos"].append(np.linalg.norm(start[:3] - want_q[:3]))
            errors["root_rot"].append(quat_angle(q[3:7], want_q[3:7]))
            joint = [quat_angle(q[at:at + 4], want_q[at:at + 4]) for at in BALL_Q] + [abs(q[at] - want_q[at]) for at in HINGE_Q]
            errors["joint"].append(np.mean(joint))
            errors["root_vel"].append(np.linalg.norm(v[:3] - want_v[:3]))
            errors["dof_vel"].append(np.mean(np.abs(v[6:] - want_v[6:])))
    return {k: (float(np.median(x)), float(np.mean(x))) for k, x in errors.items()}


if __name__ == "__main__":
    for ball_parent in (False, True):
        for root_com in (False, True):
            result = run(ball_parent, root_com, every=10)
            print(f"ball_parent={ball_parent} root_com={root_com} " +
                  " ".join(f"{k}={m:.4f}/{a:.4f}" for k, (m, a) in result.items()))
