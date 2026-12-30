"""Writes sim/src/model.blood from the MuJoCo model that Newton builds (build/ref/model.mjb)."""

import json
import os

import mujoco
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
m = mujoco.MjModel.from_binary_path(os.path.join(ROOT, "build/ref/model.mjb"))
info = json.load(open(os.path.join(ROOT, "build/ref/model.json")))

# MuJoCo bodies (1..15) in the MimicKit order. The hands are welded to the lower arms.
NBODY = 15
HANDS = {5: 4, 8: 7}
LINKS = [b for b in range(NBODY) if b not in HANDS]
BODY_LINK = [LINKS.index(HANDS.get(b, b)) for b in range(NBODY)]


def quat_mat(q):
    out = np.zeros(9)
    mujoco.mju_quat2Mat(out, np.asarray(q, dtype=np.float64))
    return out.reshape(3, 3)


body_offset = []
for b in range(NBODY):
    link_body = HANDS.get(b, b)
    body_offset.append(m.body_pos[b + 1] if b in HANDS else np.zeros(3))

parent, offset, mass, com, inertia, joint, dof_start, q_start = [], [], [], [], [], [], [], []
qpos, dof = 7, 6
for li, b in enumerate(LINKS):
    mb = b + 1
    parent.append(-1 if li == 0 else BODY_LINK[m.body_parentid[mb] - 1])
    offset.append(m.body_pos[mb])
    parts = [(m.body_mass[mb], m.body_ipos[mb], m.body_iquat[mb], m.body_inertia[mb])]
    for hand, host in HANDS.items():
        if host == b:
            hb = hand + 1
            parts.append((m.body_mass[hb], m.body_pos[hb] + m.body_ipos[hb], m.body_iquat[hb], m.body_inertia[hb]))
    total = sum(p[0] for p in parts)
    center = sum(p[0] * p[1] for p in parts) / total
    tensor = np.zeros((3, 3))
    for pm, pc, pq, pi in parts:
        rot = quat_mat(pq)
        d = pc - center
        tensor += rot @ np.diag(pi) @ rot.T + pm * (np.dot(d, d) * np.eye(3) - np.outer(d, d))
    mass.append(total)
    com.append(center)
    inertia.append([tensor[0, 0], tensor[0, 1], tensor[0, 2], tensor[1, 1], tensor[1, 2], tensor[2, 2]])
    joints = [j for j in range(m.njnt) if m.jnt_bodyid[j] == mb]
    if li == 0:
        joint.append(0)
        dof_start.append(0)
        q_start.append(0)
        continue
    (j,) = joints
    kind = {int(mujoco.mjtJoint.mjJNT_BALL): 1, int(mujoco.mjtJoint.mjJNT_HINGE): 2}[int(m.jnt_type[j])]
    assert m.jnt_dofadr[j] == dof and m.jnt_qposadr[j] == qpos
    joint.append(kind)
    dof_start.append(dof)
    q_start.append(qpos)
    dof += 3 if kind == 1 else 1
    qpos += 4 if kind == 1 else 1
NV, NQ = dof, qpos
assert (NV, NQ) == (m.nv, m.nq)

axis = [m.jnt_axis[j] if m.jnt_type[j] == mujoco.mjtJoint.mjJNT_HINGE else np.zeros(3)
        for j in [next(i for i in range(m.njnt) if m.jnt_bodyid[i] == b + 1) for b in LINKS]]

kp = np.zeros(NV)
kd = np.zeros(NV)
limit = np.zeros(NV)
for a in range(m.nu):
    j = m.actuator_trnid[a, 0]
    d = m.jnt_dofadr[j] + (int(np.argmax(np.abs(m.actuator_gear[a, :3]))) if m.jnt_type[j] == mujoco.mjtJoint.mjJNT_BALL else 0)
    if m.actuator_gainprm[a, 0] > 1.5:
        kp[d] = m.actuator_gainprm[a, 0]
        kd[d] = -m.actuator_biasprm[a, 2]
        if m.actuator_forcelimited[a]:
            limit[d] = m.actuator_forcerange[a, 1]
        else:
            limit[d] = m.jnt_actfrcrange[j, 1]
assert np.all(kp[6:] > 0) and np.all(limit[6:] > 0)

limit_dof, limit_q, limit_lo, limit_hi, limit_inv = [], [], [], [], []
for j in range(m.njnt):
    if m.jnt_limited[j] and m.jnt_type[j] == mujoco.mjtJoint.mjJNT_HINGE:
        limit_dof.append(m.jnt_dofadr[j])
        limit_q.append(m.jnt_qposadr[j])
        limit_lo.append(m.jnt_range[j, 0])
        limit_hi.append(m.jnt_range[j, 1])
        limit_inv.append(m.dof_invweight0[m.jnt_dofadr[j]])
        limit_solref = m.jnt_solref[j]
        limit_solimp = m.jnt_solimp[j]

geom_link, geom_body, geom_kind, geom_a, geom_b, geom_radius, geom_inv, geom_q = [], [], [], [], [], [], [], []
pair_bits = []
geoms = [g for g in range(m.ngeom) if m.geom_bodyid[g] > 0]
for g in geoms:
    b = m.geom_bodyid[g] - 1
    off = body_offset[b]
    geom_link.append(BODY_LINK[b])
    geom_body.append(b)
    kind = {int(mujoco.mjtGeom.mjGEOM_SPHERE): 0, int(mujoco.mjtGeom.mjGEOM_CAPSULE): 1, int(mujoco.mjtGeom.mjGEOM_BOX): 2}[int(m.geom_type[g])]
    geom_kind.append(kind)
    pos = m.geom_pos[g] + off
    rot = quat_mat(m.geom_quat[g])
    if kind == 0:
        geom_a.append(pos)
        geom_b.append(pos)
        geom_radius.append(m.geom_size[g, 0])
    elif kind == 1:
        half = rot[:, 2] * m.geom_size[g, 1]
        geom_a.append(pos - half)
        geom_b.append(pos + half)
        geom_radius.append(m.geom_size[g, 0])
    else:
        assert np.allclose(rot, np.eye(3))
        geom_a.append(pos)
        geom_b.append(m.geom_size[g])
        geom_radius.append(0.0)
    geom_inv.append(m.body_invweight0[b + 1, 0])
    geom_q.append(m.geom_quat[g])

excluded = {(int(s) >> 16, int(s) & 0xFFFF) for s in m.exclude_signature}
pairs = []
for i, gi in enumerate(geoms):
    for j, gj in enumerate(geoms):
        if j <= i:
            continue
        bi, bj = m.geom_bodyid[gi], m.geom_bodyid[gj]
        if bi == bj or BODY_LINK[bi - 1] == BODY_LINK[bj - 1]:
            continue
        if (min(bi, bj), max(bi, bj)) in excluded:
            continue
        if (m.geom_contype[gi] & m.geom_conaffinity[gj]) or (m.geom_contype[gj] & m.geom_conaffinity[gi]):
            pairs.append((i, j))

ground = next(g for g in range(m.ngeom) if m.geom_bodyid[g] == 0)
body_geom = geoms[0]
ground_solref = 0.5 * (m.geom_solref[ground] + m.geom_solref[body_geom])
ground_solimp = 0.5 * (m.geom_solimp[ground] + m.geom_solimp[body_geom])
friction = max(m.geom_friction[ground, 0], m.geom_friction[body_geom, 0])


def f(x):
    s = f"{float(x):.10g}"
    return s if ("." in s or "e" in s) else s + ".0"


def floats(name, values):
    flat = np.asarray(values, dtype=np.float64).reshape(-1)
    return f"pub const {name}: [f32; {len(flat)}] = [{', '.join(f(v) for v in flat)}]"


def ints(name, values):
    flat = [int(v) for v in np.asarray(values).reshape(-1)]
    return f"pub const {name}: [i32; {len(flat)}] = [{', '.join(str(v) for v in flat)}]"


lines = [
    "// Generated by tools/gen_model.py from the MuJoCo model that Newton 1.6.1 builds from humanoid.xml.",
    "namespace add",
    "",
    f"pub const NLINK: u64 = {len(LINKS)}",
    f"pub const NBODY: u64 = {NBODY}",
    f"pub const NV: u64 = {NV}",
    f"pub const NQ: u64 = {NQ}",
    f"pub const NU: u64 = {NV - 6}",
    f"pub const NGEOM: u64 = {len(geoms)}",
    f"pub const NPAIR: u64 = {len(pairs)}",
    f"pub const NLIMIT: u64 = {len(limit_dof)}",
    f"pub const TIMESTEP: f32 = {f(1.0 / 240.0)}",
    f"pub const FRICTION: f32 = {f(friction)}",
    f"pub const IMPRATIO: f32 = {f(m.opt.impratio)}",
    f"pub const CONTACT_TIMECONST: f32 = {f(ground_solref[0])}",
    f"pub const CONTACT_D0: f32 = {f(ground_solimp[0])}",
    f"pub const CONTACT_D1: f32 = {f(ground_solimp[1])}",
    f"pub const CONTACT_WIDTH: f32 = {f(ground_solimp[2])}",
    f"pub const SELF_TIMECONST: f32 = {f(m.geom_solref[body_geom, 0])}",
    f"pub const SELF_D1: f32 = {f(m.geom_solimp[body_geom, 1])}",
    f"pub const SELF_WIDTH: f32 = {f(m.geom_solimp[body_geom, 2])}",
    f"pub const LIMIT_TIMECONST: f32 = {f(limit_solref[0])}",
    f"pub const LIMIT_D0: f32 = {f(limit_solimp[0])}",
    f"pub const LIMIT_D1: f32 = {f(limit_solimp[1])}",
    f"pub const LIMIT_WIDTH: f32 = {f(limit_solimp[2])}",
    "",
    ints("LINK_PARENT", parent),
    ints("LINK_JOINT", joint),
    ints("LINK_DOF", dof_start),
    ints("LINK_Q", q_start),
    floats("LINK_OFFSET", offset),
    floats("LINK_MASS", mass),
    floats("LINK_COM", com),
    floats("LINK_INERTIA", inertia),
    floats("LINK_AXIS", axis),
    ints("BODY_LINK", BODY_LINK),
    floats("BODY_OFFSET", body_offset),
    floats("DOF_KP", kp),
    floats("DOF_KD", kd),
    floats("DOF_LIMIT", limit),
    floats("DOF_ARMATURE", m.dof_armature),
    floats("ACTION_LOW", info["action_low"]),
    floats("ACTION_HIGH", info["action_high"]),
    ints("LIMIT_DOF", limit_dof),
    ints("LIMIT_Q", limit_q),
    floats("LIMIT_LO", limit_lo),
    floats("LIMIT_HI", limit_hi),
    floats("LIMIT_INVWEIGHT", limit_inv),
    ints("GEOM_LINK", geom_link),
    ints("GEOM_BODY", geom_body),
    ints("GEOM_KIND", geom_kind),
    floats("GEOM_A", geom_a),
    floats("GEOM_B", geom_b),
    floats("GEOM_RADIUS", geom_radius),
    floats("GEOM_INVWEIGHT", geom_inv),
    ints("PAIRS", pairs),
    "",
]
out = os.path.join(ROOT, "sim/src/model.blood")
with open(out, "w") as handle:
    handle.write("\n".join(lines))
print(out, "links", len(LINKS), "geoms", len(geoms), "pairs", len(pairs), "mass", sum(mass), "timestep", m.opt.timestep)
