"""Makes the reference of the get-up from the back a motion that the motors can make.

Usage: ADD_LIB=<3D library> CREATURE=robot CR_LIB=build/libcreature.so python tools/getup_search.py
Writes 2d/boneco/data/getup_back.npy, which tools/robot_refs.py uses; run that tool again after this one.

The keys of robot_refs.rise_from_back give a pose sequence that the motors alone do not follow: a motor gives force
only by its distance to its target. The search adds offsets to the targets (one value for each joint group every
0.4 s, both sides alike), runs them open loop, and keeps the set whose motion is nearest to the keys. The motion that
the body made with them, then a short way to the stand pose, is the reference.
"""

import os
from concurrent.futures import ProcessPoolExecutor

import numpy as np

import bodies
import robot_refs
import sim2d

body = sim2d.BODY
rows = np.asarray(body.rows)
at = body.names.index
GROUPS = [["torso"], ["near upper arm", "far upper arm"], ["near forearm", "far forearm"], ["near thigh", "far thigh"],
          ["near shin", "far shin"], ["near foot", "far foot"]]
KNOT = 12
FEET = at("near foot")


def centre(q):
    """x of the centre of mass in each pose."""
    origin, angle = bodies.world(body, q)
    out = sum(rows[i, 5] * (origin[:, i, 0] + bodies.turn(angle[:, i], rows[i, 3:5])[:, 0]) for i in range(len(rows)))
    return out / rows[:, 5].sum()


part = robot_refs.rise_from_back(body)
KNOTS = len(part) // KNOT + 2
want_com = centre(part)
want_origin, _ = bodies.world(body, part)


def run(offsets):
    table = offsets.reshape(KNOTS, len(GROUPS))
    goal = part[:, 3:].copy()
    time = np.arange(len(part)) / KNOT
    for g, names in enumerate(GROUPS):
        add = np.interp(time, np.arange(KNOTS), table[:, g])
        for name in names:
            i = at(name)
            goal[:, i - 1] = np.clip(goal[:, i - 1] + add, rows[i, 7], rows[i, 8])
    goal = np.ascontiguousarray(goal, np.float32)
    q = np.ascontiguousarray(part[0], np.float32).copy()
    v = np.zeros(sim2d.NQ, np.float32)
    trace = [q.copy()]
    for step in range(len(part) - 1):
        sim2d.physics(q, v, goal[step + 1], 1.0, 8)
        trace.append(q.copy())
    return np.stack(trace).astype(float)


def score(offsets):
    trace = run(offsets)
    origin, _ = bodies.world(body, trace)
    # Height and lean of the pelvis, and where the feet and the centre of mass are under it, as the keys have them.
    error = (np.abs(trace[:, 1] - part[:, 1]) * 4.0 + np.abs(trace[:, 2] - part[:, 2]) * 0.5
             + np.abs((origin[:, FEET, 0] - trace[:, 0]) - (want_origin[:, FEET, 0] - part[:, 0])) * 2.0
             + np.abs((centre(trace) - origin[:, FEET, 0]) - (want_com - want_origin[:, FEET, 0])) * 3.0)
    return float(error.mean() + 0.002 * np.abs(offsets).sum())


def main():
    rng = np.random.default_rng(1)
    size = KNOTS * len(GROUPS)
    mean, spread = np.zeros(size), np.full(size, 0.35)
    best = (score(mean), mean)
    with ProcessPoolExecutor(6) as pool:
        for _ in range(60):
            tries = mean + spread * rng.standard_normal((192, size))
            values = np.array(list(pool.map(score, tries, chunksize=8)))
            order = np.argsort(values)[:24]
            mean, spread = tries[order].mean(0), tries[order].std(0) + 0.02
            if values[order[0]] < best[0]:
                best = (values[order[0]], tries[order[0]])
    trace = run(best[1])
    # It ends on its feet: from there to the stand pose in 0.6 s, and a rest of 0.6 s.
    stand = part[-1].copy()
    stand[0] = trace[-1, 0]
    u = np.linspace(0, 1, 19)[1:]
    u = (u * u * (3 - 2 * u))[:, None]
    q = np.concatenate([trace, trace[-1] * (1 - u) + stand * u, np.repeat(stand[None], 18, 0)])
    np.save(os.path.join(robot_refs.OUT, "getup_back.npy"), q.astype(np.float32))
    up = trace[:, 1] > 0.75
    print(f"search error {best[0]:.3f}; {len(q)} frames, {(len(q) - 1) / 30:.2f} s; pelvis above 0.75 m from "
          f"{np.flatnonzero(up)[0] / 30 if up.any() else -1:.1f} s")


if __name__ == "__main__":
    main()
