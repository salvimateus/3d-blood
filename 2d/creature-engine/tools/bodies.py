"""The creatures as data, in the layout of sim/src/dyn.blood. x is forward, z is up, angles turn from x to z."""

import numpy as np

LINK = 20
FIELDS = ["parent", "jx", "jz", "cx", "cz", "mass", "inertia", "lower", "upper", "kp", "kd", "torque",
          "ax", "az", "bx", "bz", "radius", "ground_ok", "key", "rest"]


class Body:
    def __init__(self):
        self.names, self.rows = [], []

    def link(self, name, parent=None, joint=(0, 0), com=(0, 0), mass=1.0, inertia=None, limits=(-3.1, 3.1),
             kp=0.0, kd=None, torque=0.0, capsule=((0, 0), (0, 0)), radius=0.05, ground_ok=False, key=False):
        a, b = capsule
        if inertia is None:
            length = np.hypot(b[0] - a[0], b[1] - a[1])
            inertia = mass * (length ** 2 / 12 + radius ** 2 / 2)
        self.names.append(name)
        index = 0 if parent is None else self.names.index(parent)
        self.rows.append([index, *joint, *com, mass, inertia, *limits, kp, kp / 10 if kd is None else kd, torque,
                          *a, *b, radius, float(ground_ok), float(key), 0.0])
        return self

    def table(self):
        return np.ascontiguousarray(self.rows, np.float32).reshape(-1)


def robot():
    """A robot with the masses and lengths of the 3D humanoid, seen from its right side."""
    b = Body()
    b.link("pelvis", mass=10.0, inertia=0.068, com=(0, 0.02), capsule=((0, 0.0), (0, 0.11)), radius=0.09)
    b.link("torso", "pelvis", joint=(0, 0.236), com=(0, 0.148), mass=12.0, inertia=0.102, limits=(-0.9, 0.9), kp=1000,
           torque=220, capsule=((0, 0.0), (0, 0.2)), radius=0.1)
    b.link("head", "torso", joint=(0, 0.224), com=(0, 0.175), mass=3.9, inertia=0.014, limits=(-0.7, 0.7), kp=100,
           torque=60, capsule=((0, 0.175), (0, 0.176)), radius=0.095, key=True)
    for side in ("near", "far"):
        b.link(f"{side} upper arm", "torso", joint=(0, 0.243), com=(0, -0.13), mass=1.62, inertia=0.012,
               limits=(-2.0, 3.1), kp=400, torque=110, capsule=((0, -0.03), (0, -0.26)), radius=0.045)
        b.link(f"{side} forearm", f"{side} upper arm", joint=(0, -0.275), com=(0, -0.158), mass=1.59, inertia=0.012,
               limits=(-0.1, 2.6), kp=300, torque=80, capsule=((0, -0.03), (0, -0.259)), radius=0.04, key=True)
    for side in ("near", "far"):
        b.link(f"{side} thigh", "pelvis", joint=(0, 0), com=(0, -0.2), mass=4.74, inertia=0.065,
               limits=(-0.9, 2.4), kp=500, torque=240, capsule=((0, -0.06), (0, -0.36)), radius=0.055)
        b.link(f"{side} shin", f"{side} thigh", joint=(0, -0.422), com=(0, -0.19), mass=3.12, inertia=0.042,
               limits=(-2.7, 0.05), kp=500, torque=200, capsule=((0, -0.05), (0, -0.355)), radius=0.05)
        b.link(f"{side} foot", f"{side} shin", joint=(0, -0.41), com=(0.045, -0.022), mass=1.0, inertia=0.0029,
               limits=(-0.9, 0.9), kp=400, torque=110, capsule=((-0.022, -0.028), (0.115, -0.028)), radius=0.025,
               ground_ok=True, key=True)
    return b


def world(body, q):
    """Joint places and angles of every link for poses q of shape (frames, links + 2)."""
    rows = np.asarray(body.rows)
    n = len(rows)
    angle = np.zeros((len(q), n))
    origin = np.zeros((len(q), n, 2))
    angle[:, 0], origin[:, 0] = q[:, 2], q[:, :2]
    for i in range(1, n):
        p = int(rows[i, 0])
        origin[:, i] = origin[:, p] + turn(angle[:, p], rows[i, 1:3])
        angle[:, i] = angle[:, p] + q[:, i + 2]
    return origin, angle


def turn(angle, point):
    c, s = np.cos(angle), np.sin(angle)
    return np.stack([c * point[0] - s * point[1], s * point[0] + c * point[1]], -1)


def lowest(body, q):
    """The lowest point of the capsules of each link, for each pose."""
    rows = np.asarray(body.rows)
    origin, angle = world(body, q)
    out = np.zeros((len(q), len(rows)))
    for i in range(len(rows)):
        ends = [origin[:, i] + turn(angle[:, i], rows[i, at:at + 2]) for at in (12, 14)]
        out[:, i] = np.minimum(ends[0][:, 1], ends[1][:, 1]) - rows[i, 16]
    return out
