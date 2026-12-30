"""Can the planar body do each skill? The clip pose goes straight to the motors, from the first pose of the clip,
with no policy: once with the root carried along the clip, once free. CREATURE chooses the body.

Usage: python tools/motor_test.py
"""

import numpy as np

import bodies
import sim2d


def main():
    body = sim2d.BODY
    motions = sim2d.Motions()
    frames = motions.frames.reshape(-1, sim2d.NQ).astype(float)
    rows = motions.clips.reshape(-1, 8)
    feet = [i for i, n in enumerate(body.names) if "foot" in n or "paw" in n]
    for name, row in zip(motions.names, rows):
        if not int(row[6]) & sim2d.F_SKILL:
            continue
        part = frames[int(row[0]):int(row[0] + row[1])]
        clip_low = bodies.lowest(body, part)[:, feet].min(1)
        print(f"{name}: clip pelvis {part[:, 1].min():.2f} to {part[:, 1].max():.2f}, both feet up to {clip_low.max():.2f} m above the floor")
        for label, carried in (("root carried", True), ("free", False)):
            q = np.ascontiguousarray(part[0], np.float32).copy()
            v = np.zeros(sim2d.NQ, np.float32)
            trace = []
            for step in range(len(part)):
                target = np.ascontiguousarray(part[min(step + 1, len(part) - 1), 3:], np.float32)
                sim2d.physics(q, v, target, 1.0, 8)
                if carried:
                    q[:3] = part[min(step + 1, len(part) - 1), :3]
                    v[:3] = 0.0
                trace.append(q.copy())
            trace = np.stack(trace).astype(float)
            angle_error = np.abs(trace[:, 3:] - part[: len(trace), 3:]).mean()
            line = f"  {label:12s} pelvis {trace[:, 1].min():.2f} to {trace[:, 1].max():.2f}, mean joint error {angle_error:.2f} rad"
            if not carried:
                up = bodies.lowest(body, trace)[:, feet].min(1)
                line += f", feet up to {up.max():.2f} m" + (", fell" if trace[:, 1].min() < 0.35 or np.abs(trace[:, 2]).max() > 1.3 else "")
            print(line)


if __name__ == "__main__":
    main()
