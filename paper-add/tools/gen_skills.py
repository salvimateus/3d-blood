"""Writes the reference clips of the skills to motions/humanoid_skill_<name>.pkl.

Usage: ADD_LIB=build/libadd.so python tools/gen_skills.py

Each clip starts and ends in the stand of the idle clip. Jump and kick are MimicKit clips between two blends.
Crouch and punch are keyframes made here, because the data has no crouch and no far punch with a free license.
The script prints what each clip reaches and how far the centre of mass leaves the feet.
"""

import os
import pickle
import re

import numpy as np

import addsim

FPS = 30
OUT = os.path.join(addsim.ROOT, "motions")
MODEL = open(os.path.join(addsim.ROOT, "sim/src/model.blood")).read()


def array(name):
    body = re.search(rf"pub const {name}: \[\w+; \d+\] = \[([^\]]*)\]", MODEL).group(1)
    return np.array([float(v) for v in body.split(",")])


PARENT, JOINT, DOF = (array(n).astype(int) for n in ("LINK_PARENT", "LINK_JOINT", "LINK_DOF"))
OFFSET, AXIS = array("LINK_OFFSET").reshape(13, 3), array("LINK_AXIS").reshape(13, 3)
MASS, COM = array("LINK_MASS"), array("LINK_COM").reshape(13, 3)
BODY = array("BODY_OFFSET").reshape(15, 3)
# Raw frame: root position, root rotation vector, then the dofs, at the same indices as the velocities.
ROOT_P, ROOT_R = slice(0, 3), slice(3, 6)
TORSO, HEAD, R_SHOULDER, R_ELBOW, L_SHOULDER, L_ELBOW = slice(6, 9), slice(9, 12), slice(12, 15), 15, slice(16, 19), 19
R_HIP, R_KNEE, R_ANKLE, L_HIP, L_KNEE, L_ANKLE = slice(20, 23), 23, slice(24, 27), slice(27, 30), 30, slice(31, 34)
BALLS = [3, 6, 9, 12, 16, 20, 24, 27, 31]


def quat(v):
    angle = np.linalg.norm(v)
    if angle < 1e-9:
        return np.array([0.0, 0, 0, 1])
    return np.r_[np.sin(angle / 2) * np.asarray(v) / angle, np.cos(angle / 2)]


def rotvec(q):
    q = q if q[3] >= 0 else -q
    s = np.linalg.norm(q[:3])
    return np.zeros(3) if s < 1e-9 else 2 * np.arctan2(s, q[3]) * q[:3] / s


def mul(a, b):
    return np.r_[a[3] * b[:3] + b[3] * a[:3] + np.cross(a[:3], b[:3]), a[3] * b[3] - a[:3] @ b[:3]]


def rotate(q, v):
    t = 2 * np.cross(q[:3], v)
    return v + q[3] * t + np.cross(q[:3], t)


def turns(*steps):
    """Rotation vector of rotations about world axes, applied in the order given."""
    q = np.array([0.0, 0, 0, 1])
    for axis, angle in steps:
        q = mul(quat(np.eye(3)["xyz".index(axis)] * angle), q)
    return rotvec(q)


def pose(frame):
    """World positions and rotations of the 13 links of a raw frame."""
    pos, rot = np.zeros((13, 3)), [None] * 13
    pos[0], rot[0] = frame[ROOT_P], quat(frame[ROOT_R])
    for i in range(1, 13):
        p = PARENT[i]
        local = quat(frame[DOF[i]:DOF[i] + 3]) if JOINT[i] == 1 else quat(AXIS[i] * frame[DOF[i]])
        pos[i] = pos[p] + rotate(rot[p], OFFSET[i])
        rot[i] = mul(rot[p], local)
    return pos, rot


def centre(frame):
    pos, rot = pose(frame)
    return sum(MASS[i] * (pos[i] + rotate(rot[i], COM[i])) for i in range(13)) / MASS.sum()


def blend(a, b, u):
    u = u * u * (3 - 2 * u)
    out = a * (1 - u) + b * u
    for at in BALLS:
        qa, qb = quat(a[at:at + 3]), quat(b[at:at + 3])
        if qa @ qb < 0:
            qb = -qb
        angle = np.arccos(min(1.0, qa @ qb))
        q = qa if angle < 1e-6 else (np.sin((1 - u) * angle) * qa + np.sin(u * angle) * qb) / np.sin(angle)
        out[at:at + 3] = rotvec(q / np.linalg.norm(q))
    return out


def timed(keys):
    """Frames at 30 a second from (seconds, frame) keys."""
    times = np.array([t for t, _ in keys])
    frames = []
    for n in range(int(round(times[-1] * FPS)) + 1):
        t = n / FPS
        k = min(np.searchsorted(times, t, side="right") - 1, len(keys) - 2)
        k = max(k, 0)
        frames.append(blend(keys[k][1], keys[k + 1][1], np.clip((t - times[k]) / (times[k + 1] - times[k]), 0, 1)))
    return np.array(frames)


def stand():
    return addsim.idle_clip()[0][0].astype(float)


ANKLE_Z = pose(stand())[0][9, 2]


def squat(pitch, hip, knee, arms):
    """Both legs bent alike, the feet flat, and the pelvis at the height that keeps the ankles on their place."""
    f = stand()
    f[ROOT_R] = [0, pitch, 0]
    f[R_HIP] = f[L_HIP] = [0, hip, 0]
    f[R_KNEE] = f[L_KNEE] = knee
    f[R_ANKLE] = f[L_ANKLE] = [0, -(pitch + hip + knee), 0]
    f[R_SHOULDER] = turns(("x", np.pi / 2), ("y", -arms))
    f[L_SHOULDER] = turns(("x", -np.pi / 2), ("y", -arms))
    pos = pose(f)[0]
    f[0] -= pos[9, 0]
    f[2] += ANKLE_Z - pos[9, 2]
    return f


def deepest_balanced(height):
    """The squat with the pelvis at `height` whose centre of mass is closest to the middle of the feet."""
    best = None
    for pitch in np.arange(0.2, 1.01, 0.05):
        for hip in np.arange(-2.4, -0.9, 0.05):
            for knee in np.arange(1.2, 2.51, 0.05):
                if abs(pitch + hip + knee) > 1.1:
                    continue
                f = squat(pitch, hip, knee, 1.3)
                if abs(f[2] - height) > 0.008:
                    continue
                cost = (centre(f)[0] - 0.045) ** 2 + 0.002 * (pitch - 0.5) ** 2
                if best is None or cost < best[0]:
                    best = (cost, f, (pitch, hip, knee))
    return best[1], best[2]


def punch_keys():
    s = stand()
    guard = stand()
    # Fists up in front of the chest.
    guard[R_SHOULDER] = turns(("x", np.pi / 2), ("y", -0.45))
    guard[L_SHOULDER] = turns(("x", -np.pi / 2), ("y", -0.45))
    guard[R_ELBOW], guard[L_ELBOW] = 2.1, -2.1
    hit = guard.copy()
    # The right arm straight ahead at shoulder height, with a small turn of the chest.
    hit[TORSO] = [0, 0.06, 0.3]
    hit[R_SHOULDER] = turns(("z", np.pi / 2 - 0.3))
    hit[R_ELBOW] = 0.02
    return [(0.0, s), (0.2, guard), (0.43, hit), (0.57, hit), (0.85, guard), (1.15, s), (1.5, s)]


def write(name, frames):
    with open(os.path.join(OUT, f"humanoid_skill_{name}.pkl"), "wb") as handle:
        pickle.dump({"fps": FPS, "loop_mode": 0, "frames": np.asarray(frames, float).tolist()}, handle)


def facing(frame, x, y):
    """The stand at a ground point."""
    f = stand()
    f[0], f[1] = x, y
    return f


def around(name, lead, tail, cut=None):
    """A MimicKit clip between a blend from the stand and a blend back to it."""
    source, fps, _ = addsim.load_clip(name)
    source = source.astype(float)[:cut]
    data = timed([(n / fps, frame) for n, frame in enumerate(source)])
    print(f"{name}: source {len(source)} frames at {fps:.0f} a second")
    first, last = data[0], data[-1]
    before = timed([(0.0, facing(first, first[0], first[1])), (lead, first)])[:-1]
    end = facing(last, last[0], last[1])
    after = timed([(0.0, last), (tail, end), (tail + 0.4, end)])[1:]
    return np.concatenate([before, data, after])


def report(name, frames):
    hands, feet, heights, off = [], [], [], []
    for f in frames:
        pos, rot = pose(f)
        feet.append(pos[[9, 12]])
        heights.append(f[2])
        fist = pos[4] + rotate(rot[4], BODY[5])
        hands.append(fist - pos[3])
        low = pos[[9, 12], 2] < ANKLE_Z + 0.03
        if low.any():
            x = pos[[9, 12], 0][low]
            c = centre(f)[0]
            off.append(max(x.min() - 0.06 - c, c - (x.max() + 0.17), 0.0))
    hands, feet = np.array(hands), np.array(feet)
    arm = np.linalg.norm(OFFSET[4]) + np.linalg.norm(BODY[5])
    print(f"{name:7s} {(len(frames) - 1) / FPS:.2f} s  pelvis {min(heights):.2f} to {max(heights):.2f} m  foot up to {feet[..., 2].max():.2f} m  "
          f"fist ahead up to {100 * (hands[:, 0] * (np.abs(hands[:, 2]) < 0.15)).max() / arm:.0f}% of the arm  "
          f"centre of mass outside the feet at most {100 * max(off, default=0):.0f} cm")


def getups():
    """The two MimicKit get-ups with a stand at their end, and two made from the face-down one: from each side the
    body first rolls to its front."""
    out = {}
    for name in ("faceup", "facedown"):
        source, fps, _ = addsim.load_clip("getup_" + name)
        source = source.astype(float)
        data = timed([(n / fps, frame) for n, frame in enumerate(source)])
        end = facing(data[-1], data[-1][0], data[-1][1])
        out["getup_" + name] = np.concatenate([data, timed([(0.0, data[-1]), (0.4, end), (1.2, end)])[1:]])
    down = out["getup_facedown"]
    for side, sign in (("left", 1.0), ("right", -1.0)):
        lying = down[0].copy()
        # A quarter turn about the spine, and the pelvis as high as a body on its side.
        lying[ROOT_R] = rotvec(mul(quat(down[0][ROOT_R]), quat(np.array([0.0, 0.0, sign * np.pi / 2]))))
        lying[2] = 0.17
        out["getup_" + side] = np.concatenate([timed([(0.0, lying), (0.2, lying), (0.8, down[0])])[:-1], down])
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, frames in getups().items():
        write(name, frames)
        print(f"{name:15s} {(len(frames) - 1) / FPS:.2f} s  pelvis {frames[0, 2]:.2f} to {frames[-1, 2]:.2f} m")
    s = stand()
    deep, angles = deepest_balanced(0.46)
    mid = squat(angles[0] * 0.6, angles[1] * 0.55, angles[2] * 0.55, 0.9)
    crouch = timed([(0.0, s), (0.35, mid), (0.7, deep), (1.3, deep), (1.65, mid), (2.0, s), (2.4, s)])
    clips = {"crouch": crouch, "punch": timed(punch_keys()), "jump": around("jump", 0.1, 0.2), "kick": around("kick", 0.3, 0.45)}
    for name, frames in clips.items():
        write(name, frames)
        report(name, frames)
    print("crouch angles (pelvis pitch, hip, knee):", np.round(angles, 2))


if __name__ == "__main__":
    main()
