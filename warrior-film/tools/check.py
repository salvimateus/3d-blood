"""Counts what goes through what in the current out/ scene. No render.

blender -b -t 3 --factory-startup --python tools/check.py [-- DATA_DIR]
Hair: segments that cross the skin, a garment or the cape. Cape: edges that cross the character.
"""
import sys
from pathlib import Path

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parent.parent
DATA = Path(sys.argv[sys.argv.index("--") + 1]) if "--" in sys.argv else ROOT / "out"
sys.argv = sys.argv[: sys.argv.index("--")] if "--" in sys.argv else sys.argv
sys.argv += ["--", "unused", "--data", str(DATA)]
source = (ROOT / "render/scene.py").read_text().rsplit("\nmain()", 1)[0]
scope = {"__file__": str(ROOT / "render/scene.py"), "__name__": "scene"}
exec(compile(source, "scene.py", "exec"), scope)

meshes = {name: (pos.copy(), idx.reshape(-1, 3).copy()) for name, pos, _n, _c, idx in scope["read_scene"](DATA / "scene.bin")}
CHARACTER = ["sclera", "skin", "tunic", "trousers", "boots", "belt", "bracers", "gloves", "metal", "strap"]


def tree(name):
    pos, tri = meshes[name]
    return BVHTree.FromPolygons(pos.tolist(), tri.tolist())


trees = {name: tree(name) for name in CHARACTER + ["cape", "steel", "forged", "grip"]}

data = (DATA / "hair.hairbin").read_bytes()
frames, strands, points, verts, indices = (int(v) for v in np.frombuffer(data, "<u4", 5, 8))
at = 32 + strands * points * 4 + verts * 16 + indices * 4 + (frames - 1) * (12 + strands * points * 3) * 4
hair = np.frombuffer(data, "<f4", strands * points * 3, at + 48).reshape(strands, points, 3).copy()
hair[..., 1] += scope["SHOT"]["headY"]

# Count what is rendered: the same last cut as the renderer makes.
solids = [(name, *meshes[name]) for name in ("skin", "tunic", "cape", "hem", "strap", "metal")]
radius = np.ones((strands, points), np.float32)
print(f"CHECK strands cut by the renderer: {scope['cut_at_surfaces'](hair, radius, solids)}")

# The first two segments leave the scalp, so they may touch the skin.
for name in ["skin", "tunic", "cape", "strap", "metal"]:
    hits = 0
    struck = set()
    bvh = trees[name]
    first = 2 if name == "skin" else 0
    for s in range(strands):
        strand = hair[s]
        for k in range(first, points - 1):
            a = Vector(strand[k].tolist())
            step = Vector(strand[k + 1].tolist()) - a
            length = step.length
            if length > 1e-6 and bvh.ray_cast(a, step / length, length)[0] is not None:
                hits += 1
                struck.add(s)
    print(f"CHECK hair through {name}: {hits} segments of {len(struck)} strands, of {strands}")

pos, tri = meshes["cape"]
edges = np.unique(np.sort(np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]), axis=1), axis=0)
for name in CHARACTER + ["steel", "forged", "grip"]:
    if name in ("metal", "strap"):
        continue  # they pin the cape
    hits = 0
    for a, b in edges:
        p = Vector(pos[a].tolist())
        step = Vector(pos[b].tolist()) - p
        if trees[name].ray_cast(p, step.normalized(), step.length)[0] is not None:
            hits += 1
    print(f"CHECK cape edges through {name}: {hits}")
for a, b in [("grip", "bracers"), ("forged", "bracers"), ("forged", "tunic"), ("steel", "tunic"), ("steel", "trousers"), ("forged", "gloves"), ("gloves", "trousers"), ("gloves", "tunic")]:
    print(f"CHECK {a} against {b}: {len(trees[a].overlap(trees[b]))} triangle pairs")
