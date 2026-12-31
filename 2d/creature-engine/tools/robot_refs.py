"""The reference clips of the 2D robot: the 3D clips seen from the right side.

Usage: ADD_LIB=<3D library> python tools/robot_refs.py
Writes 2d/boneco/data/clips.npz with the frames (q at 30 a second) and one row for each clip.

Each segment keeps the angle of its projection on the side plane. After the projection, the lowest foot goes back
to the floor in the frames in which the 3D body stood on it, and a foot on the floor lies flat.
"""

import os
import re
import sys

import numpy as np

import bodies

PAPER = "/home/salvi/www/salvi/labs/3d-blood/paper-add"
sys.path.insert(0, PAPER + "/tools")
import addsim

OUT = "/home/salvi/www/salvi/labs/3d-blood/2d/boneco/data"
MODEL = open(PAPER + "/sim/src/model.blood").read()
FPS = 30
F_GAIT, F_SKILL, F_HOLD, F_DOWN, F_LEAP = 1, 2, 4, 8, 16


def array(name):
    body = re.search(rf"pub const {name}: \[\w+; \d+\] = \[([^\]]*)\]", MODEL).group(1)
    return np.array([float(v) for v in body.split(",")])


PARENT, JOINT, AT = (array(n).astype(int) for n in ("LINK_PARENT", "LINK_JOINT", "LINK_Q"))
OFFSET, AXIS = array("LINK_OFFSET").reshape(13, 3), array("LINK_AXIS").reshape(13, 3)


def mul(a, b):
    ax, ay, az, aw = np.moveaxis(a, -1, 0)
    bx, by, bz, bw = np.moveaxis(b, -1, 0)
    return np.stack([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
                     aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz], -1)


def rotate(q, v):
    t = 2 * np.cross(q[..., :3], v)
    return v + q[..., 3:] * t + np.cross(q[..., :3], t)


def pose3(name):
    """Root place, link rotations and link places of a 3D clip, resampled to 30 a second."""
    frames, fps, _ = addsim.load_clip(name)
    clip = np.array([0, len(frames), fps, 0, 1, 0, 0, 0], np.float32)
    table = np.zeros(len(frames) * addsim.TABLE_FRAME, np.float32)
    addsim.call("add_motion_build", np.ascontiguousarray(frames).reshape(-1), clip, table)
    q = table.reshape(len(frames), -1)[:, :addsim.NQ].astype(float)
    at = np.arange(int(round((len(frames) - 1) / fps * FPS)) + 1) / FPS * fps
    k = np.minimum(at.astype(int), len(frames) - 2)
    blend = (at - k)[:, None]
    q = q[k] * (1 - blend) + q[k + 1] * blend
    q[:, 3:7] /= np.linalg.norm(q[:, 3:7], axis=1, keepdims=True)
    n = len(q)
    rot, pos = np.zeros((n, 13, 4)), np.zeros((n, 13, 3))
    rot[:, 0], pos[:, 0] = q[:, 3:7], q[:, :3]
    for i in range(1, 13):
        p = PARENT[i]
        if JOINT[i] == 1:
            local = q[:, AT[i]:AT[i] + 4]
            local = local / np.linalg.norm(local, axis=1, keepdims=True)
        else:
            half = q[:, AT[i]] / 2
            local = np.concatenate([AXIS[i] * np.sin(half)[:, None], np.cos(half)[:, None]], 1)
        pos[:, i] = pos[:, p] + rotate(rot[:, p], np.broadcast_to(OFFSET[i], (n, 3)))
        rot[:, i] = mul(rot[:, p], local)
    return pos, rot


def project(body, name):
    """q of the planar robot for each frame of a 3D clip."""
    pos, rot = pose3(name)
    n = len(pos)
    forward = rotate(rot[:, 0], np.broadcast_to([1.0, 0, 0], (n, 3)))[:, :2]
    # One heading for the clip: the side view does not turn with the hips.
    ahead = forward.mean(0) / np.linalg.norm(forward.mean(0))

    def direction(link, local):
        world = rotate(rot[:, link], np.broadcast_to(local, (n, 3)))
        return np.arctan2(world[:, 2], world[:, :2] @ ahead)

    # 3D link of each planar link, and the local axis that shows its angle.
    up, down, front = [0.0, 0, 1], [0.0, 0, -1], [1.0, 0, 0]
    source = [(0, up), (1, up), (2, up), (3, down), (4, down), (5, down), (6, down), (7, down), (8, down), (9, front),
              (10, down), (11, down), (12, front)]
    rest = {id(up): np.pi / 2, id(down): -np.pi / 2, id(front): 0.0}
    absolute = np.zeros((n, 13))
    for i, (link, local) in enumerate(source):
        if i in (3, 4, 5, 6):
            # The 3D arms rest to the sides: the axis of an arm is its side, not down.
            side = -1.0 if i < 5 else 1.0
            local = [0.0, side, 0]
            absolute[:, i] = direction(link, local) + np.pi / 2
        else:
            absolute[:, i] = direction(link, local) - rest[id(local)]
    absolute = np.unwrap((absolute + np.pi) % (2 * np.pi) - np.pi, axis=0)
    q = np.zeros((n, 15))
    q[:, 0] = (pos[:, 0, :2] - pos[0, 0, :2]) @ ahead
    q[:, 1] = pos[:, 0, 2]
    q[:, 2] = absolute[:, 0]
    rows = np.asarray(body.rows)
    for i in range(1, 13):
        p = int(rows[i, 0])
        angle = (absolute[:, i] - absolute[:, p] + np.pi) % (2 * np.pi) - np.pi
        q[:, i + 2] = np.clip(np.unwrap(angle), rows[i, 7], rows[i, 8])
    feet3 = np.minimum(pos[:, 9, 2], pos[:, 12, 2])
    return q, feet3 < feet3.min() + 0.05


def ground(body, q, standing):
    """Puts the lower foot on the floor in the standing frames, and lays a foot that is near the floor flat."""
    feet = [body.names.index("near foot"), body.names.index("far foot")]
    for _ in range(2):
        low = bodies.lowest(body, q)[:, feet].min(1)
        shift = np.where(standing, -low, np.nan)
        known = np.flatnonzero(standing)
        shift = np.interp(np.arange(len(q)), known, shift[known])
        kernel = np.ones(3) / 3
        shift = np.convolve(np.pad(shift, 1, mode="edge"), kernel, mode="valid")
        q[:, 1] += shift
        _, angle = bodies.world(body, q)
        lows = bodies.lowest(body, q)
        for foot in feet:
            # Fully flat on the floor, free from 6 cm up, with a ramp between, so that the ankle does not jump.
            weight = np.clip((0.06 - lows[:, foot]) / 0.045, 0.0, 1.0)
            q[:, foot + 2] = np.clip(q[:, foot + 2] - weight * angle[:, foot], -0.9, 0.9)
    below = np.minimum(bodies.lowest(body, q).min(1), 0.0)
    q[:, 1] -= below
    return q


def smooth_loop(q):
    """The last frame joins the first: the difference spreads over the clip."""
    gap = q[-1] - q[0]
    gap[0] = 0.0
    return q - gap * np.linspace(0, 1, len(q))[:, None]


def stand(body):
    q = np.zeros((31, 15))
    q[:, 1] = 0.882
    q[:, 2 + body.names.index("near forearm")] = 0.15
    q[:, 2 + body.names.index("far forearm")] = 0.15
    return ground(body, q, np.ones(31, bool))


def key_points(body, q):
    """The key points relative to the root, and the root height, as sim/src/env.blood compares them."""
    origin, angle = bodies.world(body, q)
    parts = [q[:, 1:2]]
    for i, row in enumerate(body.rows):
        if row[18] > 0.5:
            parts.append(origin[:, i] + bodies.turn(angle[:, i], row[14:16]) - q[:, :2])
    return np.concatenate(parts, 1)


def key_scales(body, frames, rows, names):
    """For each skill: a stand earns e^-4 = 0.02 where the clip is furthest from it, half of the way 0.37."""
    rest = key_points(body, frames[names.index("stand")][:1])[0]
    for name, part, row in zip(names, frames, rows):
        if row[6] & F_SKILL:
            error = ((key_points(body, part) - rest) ** 2).sum(1)
            row[7] = 4.0 / error.max()
            print(f"{name:7s} a stand misses the furthest pose by {np.sqrt(error.max()):.2f} m: key scale {row[7]:.1f}, "
                  f"a stand earns {np.exp(-4):.3f} there, half of the way {np.exp(-1):.2f}, the pose 1.00")


def front_kick(body):
    """The 3D kick turns the body to a side, which a side view cannot show: the planar kick is a front kick made here."""
    base = stand(body)[0]
    at = lambda name: 2 + body.names.index(name)

    def pose(pelvis=0.0, torso=0.0, hip=0.0, knee=0.0, ankle=0.0, support=0.0, arm=0.15, elbow=0.15):
        q = base.copy()
        q[2], q[at("torso")] = pelvis, torso
        q[at("near thigh")], q[at("near shin")], q[at("near foot")] = hip - pelvis, knee, ankle
        q[at("far thigh")], q[at("far shin")], q[at("far foot")] = -pelvis + support, -2 * support, support
        for side in ("near", "far"):
            q[at(f"{side} upper arm")], q[at(f"{side} forearm")] = arm, elbow
        return q

    chamber = pose(pelvis=0.08, hip=1.35, knee=-1.9, support=0.1, arm=0.5, elbow=1.6)
    extended = pose(pelvis=0.2, torso=0.08, hip=1.9, knee=-0.1, ankle=-0.3, support=0.08, arm=0.3, elbow=1.4)
    keys = [(0.0, pose()), (0.3, chamber), (0.5, extended), (0.65, extended), (0.9, chamber), (1.25, pose()), (1.6, pose())]
    times = np.array([t for t, _ in keys])
    out = []
    for n in range(int(round(times[-1] * FPS)) + 1):
        t = n / FPS
        k = max(min(np.searchsorted(times, t, side="right") - 1, len(keys) - 2), 0)
        u = np.clip((t - times[k]) / (times[k + 1] - times[k]), 0, 1)
        u = u * u * (3 - 2 * u)
        out.append(keys[k][1] * (1 - u) + keys[k + 1][1] * u)
    q = np.array(out)
    # The weight goes back over the standing foot while the other is up.
    lift = np.clip(q[:, at("near thigh")] / 1.9, 0, 1)
    q[:, 0] = -0.09 * lift
    return ground(body, q, np.ones(len(q), bool))


# Ankle height of a flat foot, and the keys of the get-up from the back. Each key: seconds after the one before,
# pelvis angle (positive leans back), pelvis z (None: it sits on the floor), pelvis x, ankle x, hand x (None: free),
# centre of mass ahead of the ankle (None: free), then torso, upper arm, forearm, thigh, shin as the pose to stay near.
ANKLE = 0.053
BACK_KEYS = [
    (0.0, 1.57, None, 0.0, 0.82, 0.08, None, 0.0, 0.0, 0.0, 0.0, -0.05),
    (0.56, 1.10, None, 0.0, 0.82, -0.12, None, -0.4, 0.3, 0.3, 0.5, -0.1),
    (0.56, 0.55, None, 0.0, 0.76, -0.25, None, -0.8, -0.3, 0.3, 1.0, -0.6),
    (0.56, 0.15, None, 0.0, 0.55, -0.32, None, -0.8, -0.8, 0.3, 1.6, -1.8),
    (0.56, -0.15, None, 0.0, 0.27, -0.30, None, -0.8, -1.0, 0.3, 2.2, -2.5),
    (0.56, -0.50, 0.22, 0.12, 0.27, -0.20, 0.00, -0.9, -1.3, 0.2, 2.2, -2.5),
    (0.28, -0.60, 0.30, 0.17, 0.27, None, 0.05, -0.9, 1.4, 0.3, 2.3, -2.5),
    (0.56, -0.40, 0.58, 0.19, 0.27, None, 0.05, -0.4, 0.9, 0.3, 1.6, -1.8),
    (0.56, 0.00, 0.882, 0.27, 0.27, None, None, 0.0, 0.0, 0.15, 0.0, -0.02),
    (0.56, 0.00, 0.882, 0.27, 0.27, None, None, 0.0, 0.0, 0.15, 0.0, -0.02),
]


def rise_from_back(body):
    """A body in a plane cannot roll to its front: it sits up with the hands behind, pulls the feet below, brings its
    centre of mass over them, and only then lifts the hands and stands."""
    from scipy.optimize import least_squares

    rows = np.asarray(body.rows)
    at = body.names.index
    groups = [["torso"], ["near upper arm", "far upper arm"], ["near forearm", "far forearm"],
              ["near thigh", "far thigh"], ["near shin", "far shin"], ["near foot", "far foot"]]
    def pose(p):
        q = np.zeros(2 + len(body.names))
        q[0], q[1], q[2] = p[0], p[1], p[2]
        for value, names in zip(p[3:], groups):
            for name in names:
                q[2 + at(name)] = value
        return q

    lower = np.array([-1.0, 0.05, -1.6] + [rows[at(g[0]), 7] for g in groups])
    upper = np.array([1.5, 1.0, 1.8] + [rows[at(g[0]), 8] for g in groups])

    def solve(key, start):
        lean, height, x, ankle, hand, ahead, torso, arm, elbow, hip, knee = key
        near = np.array([torso, arm, elbow, hip, knee])

        def miss(p):
            q = pose(p)[None]
            origin, angle = bodies.world(body, q)
            lows = bodies.lowest(body, q)[0]
            foot = at("near foot")
            out = [(p[0] - x) * 4.0, (p[2] - lean) * 2.0, (origin[0, foot, 0] - ankle) * 8.0,
                   (origin[0, foot, 1] - ANKLE) * 10.0, angle[0, foot] * 2.0]
            out.append(lows[0] * 10.0 if height is None else (p[1] - height) * 6.0)
            elbow_at = at("near forearm")
            tip = origin[0, elbow_at] + bodies.turn(angle[0, elbow_at], rows[elbow_at, 14:16])
            out += [0.0, 0.0] if hand is None else [(tip[0] - hand) * 3.0, lows[elbow_at] * 8.0]
            mass = rows[:, 5]
            com = sum(mass[i] * (origin[0, i] + bodies.turn(angle[0, i], rows[i, 3:5])) for i in range(len(body.names)))
            out.append(0.0 if ahead is None else (com[0] / mass.sum() - ankle - ahead) * 12.0)
            out += list(np.minimum(lows, 0.0) * 20.0)
            out += list((p[3:8] - near) * 0.25)
            return np.array(out)

        return least_squares(miss, np.clip(start, lower, upper), bounds=(lower, upper), max_nfev=80).x

    p = np.array([0.0, 0.1, 1.57, 0.0, 0.0, 0.0, 0.05, -0.05, 0.0])
    p = solve(BACK_KEYS[0][1:], p)
    q = [pose(p)]
    for before, after in zip(BACK_KEYS[:-1], BACK_KEYS[1:]):
        steps = int(round(after[0] * FPS))
        for n in range(1, steps + 1):
            u = n / steps
            u = u * u * (3 - 2 * u)
            key = []
            for i, (a, b) in enumerate(zip(before[1:], after[1:])):
                if a is None or b is None:
                    # A constraint that begins or ends: it holds with the key that has it, for the nearer half.
                    one = a if u < 0.5 else b
                    key.append(one)
                else:
                    key.append(a * (1 - u) + b * u)
            p = solve(key, p)
            q.append(pose(p))
    return np.array(q)


def main():
    body = bodies.robot()
    frames, rows, names, start = [], [], [], 0
    # name, source, flags, loops, weight
    plan = [("stand", None, F_GAIT, 1, 1.5), ("walk", "walk", F_GAIT, 1, 3.0), ("run", "run", F_GAIT, 1, 2.0),
            ("jump", "skill_jump", F_SKILL | F_LEAP, 0, 0.0), ("crouch", "skill_crouch", F_SKILL | F_HOLD, 0, 0.0),
            ("punch", "skill_punch", F_SKILL, 0, 0.0), ("kick", "skill_kick", F_SKILL, 0, 0.0),
            # Getting up, from lying on the front and on the back: the body may touch the ground.
            ("getup_front", "skill_getup_facedown", F_SKILL | F_DOWN, 0, 0.0),
            ("getup_back", None, F_SKILL | F_DOWN, 0, 0.0)]
    for name, source, flags, loops, weight in plan:
        if name == "getup_back":
            # The keys alone ask for more than the motors give. The motion that the body made with targets searched
            # around them (open loop) is the reference, when that file exists.
            baked = OUT + "/getup_back.npy"
            q = np.load(baked).astype(float) if os.path.exists(baked) else rise_from_back(body)
        elif name == "kick":
            q = front_kick(body)
        elif source is None:
            q = stand(body)
        else:
            q, standing = project(body, source)
            if loops:
                q = smooth_loop(q)
            q = ground(body, q, standing)
        length = (len(q) - 1) / FPS
        speed = q[-1, 0] / length if loops else 0.0
        rows.append([start, len(q), FPS, loops, weight, speed, flags, 0])
        frames.append(q)
        names.append(name)
        start += len(q)
        low = bodies.lowest(body, q)
        feet = [body.names.index("near foot"), body.names.index("far foot")]
        others = [i for i in range(13) if i not in feet]
        print(f"{name:7s} {length:.2f} s  speed {speed:.2f} m/s  root z {q[:, 1].min():.2f} to {q[:, 1].max():.2f}  "
              f"lowest foot {low[:, feet].min():+.3f}  other links lowest {low[:, others].min():+.3f}")
    os.makedirs(OUT, exist_ok=True)
    key_scales(body, frames, rows, names)
    np.savez(OUT + "/clips.npz", frames=np.concatenate(frames).astype(np.float32), clips=np.asarray(rows, np.float32),
             names=np.array(names))


if __name__ == "__main__":
    main()
