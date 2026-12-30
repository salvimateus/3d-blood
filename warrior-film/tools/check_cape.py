"""Counts, on every saved frame of the cape, the edges that cross the character or the sword, and
the edges that cross the cape itself. Uses the rendered meshes, posed as at that frame.

blender -b -t 3 --factory-startup --python tools/check_cape.py -- CAPE_DIR [FRAMES]
"""
import sys
from pathlib import Path

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parent.parent
ARGS = sys.argv[sys.argv.index("--") + 1:]
source = (ROOT / "render/preview.py").read_text().rsplit("\nmain()", 1)[0]
scope = {"__file__": str(ROOT / "render/preview.py"), "__name__": "preview"}
exec(compile(source, "preview.py", "exec"), scope)

# The clasps and the strap hold the cape, so it touches them by design.
BODY = ["skin", "tunic", "trousers", "boots", "belt", "bracers", "gloves", "steel", "forged", "grip"]
meshes = {name: (pos.astype(np.float64).copy(), idx.reshape(-1, 3).copy()) for name, pos, _n, _c, idx in scope["read_scene"](ROOT / "out/preview/scene.bin")}
still = {name: BVHTree.FromPolygons(meshes[name][0].tolist(), meshes[name][1].tolist()) for name in BODY if name not in scope["MOVES"]}

frames = int(ARGS[1]) if len(ARGS) > 1 else 240
totals = {name: 0 for name in BODY + ["cape"]}
worst = []
for frame in range(frames):
    t = frame / 24.0
    nu, nv, pos = scope["load_cape"](frame)
    tri = scope["quads"](nu, nv)
    edges = np.unique(np.sort(np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]), axis=1), axis=0).tolist()
    trees = dict(still)
    for name in scope["MOVES"]:
        rest = meshes[name][0]
        p = scope["turn_head"](rest, t) if name == "skin" else rest
        if name in BODY:
            trees[name] = BVHTree.FromPolygons(scope["breathe"](p, t).tolist(), meshes[name][1].tolist())
    trees["cape"] = BVHTree.FromPolygons(pos.tolist(), tri.tolist())
    low, high = np.array((-0.7, -0.1, -0.45)), np.array((0.65, 1.8, 0.45))
    near = ((pos > low) & (pos < high)).all(axis=1)
    hits = 0
    for a, b in edges:
        p = Vector(pos[a].tolist())
        step = Vector(pos[b].tolist()) - p
        length = step.length
        if length < 1e-7:
            continue
        step /= length
        if near[a] or near[b]:
            for name in BODY:
                if trees[name].ray_cast(p, step, length)[0] is not None:
                    totals[name] += 1
                    hits += 1
        # Against itself: a hit on a triangle that holds neither end of the edge.
        start, left = p, length
        for _ in range(8):
            where, _normal, index, distance = trees["cape"].ray_cast(start, step, left)
            if where is None:
                break
            if a not in tri[index] and b not in tri[index]:
                totals["cape"] += 1
                hits += 1
                break
            start = where + step * 1e-5
            left -= distance + 1e-5
            if left <= 0:
                break
    if hits:
        worst.append((frame, hits))
    if frame % 24 == 0:
        print(f"CHECK frame {frame}: {hits}", flush=True)
print("CHECK cape edges through each mesh over", frames, "frames:", totals)
print("CHECK frames with a crossing:", len(worst), worst[:20])
