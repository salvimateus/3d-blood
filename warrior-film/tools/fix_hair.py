"""Moves the hair that crosses the character or the cape back to its own side, on every frame.

No strand is cut or hidden, so the same strands are drawn in all frames. A point that crosses is
put on the surface and slides along it; the rest of the strand follows with a decaying shift.

blender -b -t 1 --factory-startup --python tools/fix_hair.py -- FILM_DIR PART PARTS
blender -b -t 1 --factory-startup --python tools/fix_hair.py -- FILM_DIR report
"""
import json
import sys
from pathlib import Path

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parent.parent
ARGS = sys.argv[sys.argv.index("--") + 1:]
FILM = Path(ARGS[0])
sys.path.insert(0, str(ROOT / "render"))
from film_data import Film  # noqa: E402

# What the hair can reach. The two first segments leave the scalp, so they may touch the skin.
SOLIDS = ["skin", "sclera", "tunic", "cape", "hem", "strap", "metal"]
CLEAR = 0.0035
TRIES = 4


def trees(film, frame):
    out = []
    pose = film.pose(frame)
    for name in SOLIDS:
        positions = pose[2][name]
        out.append((name, BVHTree.FromPolygons(positions.tolist(), film.triangles[name])))
    return out


def first_hit(bvhs, a, b, segment):
    step = b - a
    length = step.length
    if length < 1e-6:
        return None
    step /= length
    best = None
    for name, bvh in bvhs:
        if segment < 2 and name == "skin":
            continue
        where, normal, _index, distance = bvh.ray_cast(a, step, length)
        if where is not None and (best is None or distance < best[2]):
            best = (where, normal if normal.dot(step) < 0 else -normal, distance)
    return best


def correct(bvhs, strand):
    """Returns the corrected points, the segments that crossed and the largest move."""
    out = [Vector(strand[0])]
    shift = Vector((0.0, 0.0, 0.0))
    crossed, largest = 0, 0.0
    for k in range(1, len(strand)):
        original = Vector(strand[k])
        before = out[-1]
        target = original + shift
        for attempt in range(TRIES + 1):
            hit = first_hit(bvhs, before, target, k - 1)
            if hit is None:
                break
            if attempt == 0:
                crossed += 1
            where, normal, _ = hit
            rest = target - where
            rest -= normal * rest.dot(normal)
            # On the last try the segment keeps only the way to the surface.
            target = where + normal * CLEAR + (rest if attempt < TRIES - 1 else rest * 0.0)
            if attempt == TRIES:
                target = before.copy()
        out.append(target)
        moved = target - original
        largest = max(largest, moved.length)
        shift = moved * 0.85
    return out, crossed, largest


def work(part, parts):
    film = Film(FILM)
    hair = film.hair("r+")
    for frame in range(part, film.frames, parts):
        bvhs = trees(film, frame)
        points = hair.points_of(frame)
        world = points.astype(np.float64)
        world[..., 1] += film.head_y
        rows = world.tolist()
        strands_hit, segments, largest = 0, 0, 0.0
        for s, row in enumerate(rows):
            fixed, crossed, moved = correct(bvhs, row)
            if crossed:
                strands_hit += 1
                segments += crossed
                largest = max(largest, moved)
                points[s] = np.array(fixed, dtype=np.float32) - np.array((0.0, film.head_y, 0.0), dtype=np.float32)
        # The proof, on the positions as they are stored.
        stored = points.astype(np.float64)
        stored[..., 1] += film.head_y
        left = 0
        for row in stored.tolist():
            for k in range(len(row) - 1):
                if first_hit(bvhs, Vector(row[k]), Vector(row[k + 1]), k) is not None:
                    left += 1
        record = {"frame": frame, "strands": strands_hit, "segments": segments, "largest_mm": round(largest * 1000, 1), "left": left}
        (FILM / "fix").mkdir(exist_ok=True)
        (FILM / "fix" / f"{frame + 10000}.json").write_text(json.dumps(record))
        print("FIX " + json.dumps(record), flush=True)
    hair.flush()


def report():
    records = [json.loads(p.read_text()) for p in sorted((FILM / "fix").glob("*.json"))]
    worst = max(records, key=lambda r: r["segments"])
    print(f"REPORT frames checked: {len(records)}")
    print(f"REPORT worst frame before the correction: {worst}")
    print(f"REPORT segments that crossed, mean per frame: {sum(r['segments'] for r in records) / len(records):.0f}")
    print(f"REPORT largest move of a point: {max(r['largest_mm'] for r in records)} mm")
    print(f"REPORT segments that still cross, all frames: {sum(r['left'] for r in records)}, worst frame {max(r['left'] for r in records)}")


if ARGS[1] == "report":
    report()
else:
    work(int(ARGS[1]), int(ARGS[2]))
