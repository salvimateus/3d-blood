"""Compares the Blood simulator with MuJoCo C on the same model: smooth dynamics and motors, no contact."""

import os

import mujoco
import numpy as np

import addsim

model = mujoco.MjModel.from_binary_path(os.path.join(addsim.ROOT, "build/ref/model.mjb"))
model.opt.timestep = 1.0 / 240.0
data = mujoco.MjData(model)

QUATS = addsim.QUATS


def to_mj(q, v):
    qpos, qvel = q.astype(np.float64).copy(), v.astype(np.float64).copy()
    for at in QUATS:
        qpos[at:at + 4] = q[[at + 3, at, at + 1, at + 2]]
    # MuJoCo keeps the angular velocity of a free joint in the body frame.
    inverse = np.zeros(4)
    mujoco.mju_negQuat(inverse, qpos[3:7])
    mujoco.mju_rotVecQuat(qvel[3:6], v[3:6].astype(np.float64), inverse)
    return qpos, qvel


def step(q, v, target, substeps):
    mujoco.mj_resetData(model, data)
    data.qpos[:], data.qvel[:] = to_mj(q, v)
    for a in range(model.nu):
        if model.actuator_gainprm[a, 0] <= 1.5:
            continue
        joint = model.actuator_trnid[a, 0]
        d = model.jnt_dofadr[joint]
        if model.jnt_type[joint] == mujoco.mjtJoint.mjJNT_BALL:
            d += int(np.argmax(np.abs(model.actuator_gear[a, :3])))
        data.ctrl[a] = target[d - 6]
    for _ in range(substeps):
        mujoco.mj_step(model, data)
    return data.qpos.copy(), data.qvel.copy()


if __name__ == "__main__":
    rng = np.random.default_rng(1)
    for label, speed, motors, substeps in [("passive", 2.0, -1.0, 1), ("passive", 2.0, -1.0, 8),
                                           ("motors", 2.0, 1.0, 1), ("motors", 2.0, 1.0, 8)]:
        worst_q, worst_v, kept = 0.0, 0.0, 0
        while kept < 20:
            q = np.zeros(addsim.NQ, np.float32)
            q[2] = 50.0
            for at in QUATS:
                x = rng.normal(0.0, 0.08, 4)
                x[3] = 1.0
                q[at:at + 4] = x / np.linalg.norm(x)
            for at, sign in zip(addsim.HINGE_Q, [1.0, -1.0, 1.0, 1.0]):
                q[at] = sign * rng.uniform(0.2, 0.8)
            v = rng.uniform(-speed, speed, addsim.NV).astype(np.float32)
            target = rng.uniform(-0.3, 0.3, addsim.NU).astype(np.float32)
            # Contacts have their own test: keep only the states where no part touches another.
            data.qpos[:] = to_mj(q, v)[0]
            mujoco.mj_forward(model, data)
            if any(data.contact[i].dist < 0.01 for i in range(data.ncon)):
                continue
            kept += 1
            want_q, want_v = step(q, v, target if motors > 0 else target * 0.0, substeps) if motors > 0 else (None, None)
            if motors < 0:
                model.actuator_gainprm[:, 0] *= 1e-9
                model.actuator_biasprm[:, :] *= 1e-9
                want_q, want_v = step(q, v, target * 0.0, substeps)
                model.actuator_gainprm[:, 0] *= 1e9
                model.actuator_biasprm[:, :] *= 1e9
            mine_q, mine_v = q.copy(), v.copy()
            addsim.physics(mine_q, mine_v, target, motors, substeps, np.zeros(addsim.WARM, np.float32))
            got_q, got_v = to_mj(mine_q, mine_v)
            worst_q = max(worst_q, np.abs(got_q - want_q).max())
            error = np.abs(got_v - want_v)
            if error.max() > worst_v:
                worst_v, where = error.max(), int(error.argmax())
        print(f"{label} substeps={substeps} max_qpos_error={worst_q:.6f} max_qvel_error={worst_v:.5f} at dof {where}")
