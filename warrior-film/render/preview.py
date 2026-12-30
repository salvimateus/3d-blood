"""Workbench preview of the movement only: flat colours, no light simulation.

blender -b -t 3 --factory-startup --python render/preview.py -- CAPE_DIR FRAMES_DIR [options]
  --frames A B     first and last frame (default 0 239)
  --step N         one frame in N (default 1)
  --side           a check camera from the side, in place of the shot camera
Reads out/preview/scene.bin (the scene at second 0) and out/preview/hair.hairbin when it exists.
"""
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
ARGS = sys.argv[sys.argv.index("--") + 1:]
CAPES = Path(ARGS[0])
TARGET = Path(ARGS[1])

source = (ROOT / "render/scene.py").read_text().rsplit("\nmain()", 1)[0]
source = source.replace('SHOT = json.loads((OUT / "shot.json").read_text())', 'SHOT = {"headY": 1.665}')
scope = {"__file__": str(ROOT / "render/scene.py"), "__name__": "scene"}
exec(compile(source, "scene.py", "exec"), scope)
read_scene, z_up, vec = scope["read_scene"], scope["z_up"], scope["vec"]
HEAD_Y = 1.665

COLOURS = {
    "skin": (0.55, 0.36, 0.27), "tunic": (0.13, 0.17, 0.20), "trousers": (0.09, 0.06, 0.045), "boots": (0.10, 0.055, 0.03),
    "belt": (0.14, 0.07, 0.03), "bracers": (0.17, 0.085, 0.04), "gloves": (0.07, 0.045, 0.03), "cape": (0.45, 0.035, 0.025),
    "metal": (0.65, 0.45, 0.2), "strap": (0.12, 0.06, 0.03), "steel": (0.7, 0.72, 0.75), "forged": (0.4, 0.36, 0.3),
    "grip": (0.08, 0.04, 0.02), "rock": (0.22, 0.2, 0.18), "range": (0.30, 0.24, 0.27), "hair": (0.20, 0.09, 0.035),
}
MOVES = {"tunic", "belt", "bracers", "metal", "strap", "skin"}


def step01(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def breath(t):
    return math.sin(t * 2 * math.pi / 3.9)


def head_yaw(t):
    return 0.02 + 0.50 * float(step01(1.0, 7.5, t))


def breathe(p, t):
    """The same as `breath_offset` in src/main.blood."""
    b = breath(t)
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    lift = step01(1.05, 1.32, y) * step01(0.36, 0.22, np.abs(x))
    chest = lift * step01(1.52, 1.40, y)
    return p + np.stack([x * 0.014 * b * chest, 0.0042 * b * lift, (z + 0.01) * 0.030 * b * chest], axis=1)


def turn_head(p, t):
    angle = head_yaw(t) * step01(1.492, 1.575, p[:, 1])
    c, s = np.cos(angle), np.sin(angle)
    z = p[:, 2] + 0.018
    return np.stack([p[:, 0] * c + z * s, p[:, 1], z * c - p[:, 0] * s - 0.018], axis=1)


def flat(name):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*COLOURS[name], 1)
    mat.roughness = 0.6
    return mat


def mesh_object(name, pos, idx, mat):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(z_up(pos).tolist(), [], idx.reshape(-1, 3).tolist())
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def load_cape(frame):
    data = (CAPES / f"{frame + 10000}.cape").read_bytes()
    nu, nv = (int(v) for v in np.frombuffer(data, "<u4", 2))
    pos = np.frombuffer(data, "<f4", (nu + 1) * (nv + 1) * 3, 8).reshape(-1, 3).astype(np.float64)
    return nu, nv, pos


def quads(nu, nv):
    j, i = np.mgrid[0:nv, 0:nu]
    a = (j * (nu + 1) + i).ravel()
    return np.stack([a, a + nu + 1, a + nu + 2, a, a + nu + 2, a + 1], axis=1).reshape(-1, 3)


def set_points(obj, pos):
    obj.data.vertices.foreach_set("co", z_up(pos).astype(np.float32).ravel())
    obj.data.update()


class Hair:
    def __init__(self):
        path = ROOT / "out/preview/hair.hairbin"
        self.obj = None
        if not path.exists():
            return
        self.data = np.memmap(path, dtype=np.uint8, mode="r")
        self.frames, self.strands, self.points = (int(v) for v in np.frombuffer(self.data, "<u4", 3, 8))
        radius = np.frombuffer(self.data, "<f4", self.strands * self.points, 32)
        self.start = 32 + self.strands * self.points * 4
        curves = bpy.data.hair_curves.new("hair")
        curves.add_curves([self.points] * self.strands)
        attr = curves.attributes.get("radius") or curves.attributes.new("radius", "FLOAT", "POINT")
        # Few strands stand for the whole head, so each one is thick.
        attr.data.foreach_set("value", np.asarray(radius, dtype=np.float32) * 16)
        curves.materials.append(flat("hair"))
        self.obj = bpy.data.objects.new("hair", curves)
        bpy.context.collection.objects.link(self.obj)

    def set(self, frame):
        if not self.obj:
            return
        at = self.start + min(frame, self.frames - 1) * (12 + self.strands * self.points * 3) * 4
        pos = np.frombuffer(self.data, "<f4", self.strands * self.points * 3, at + 48).reshape(-1, 3).copy()
        pos[:, 1] += HEAD_Y
        self.obj.data.attributes["position"].data.foreach_set("vector", z_up(pos).astype(np.float32).ravel())
        self.obj.data.update_tag()


def main():
    scene = bpy.context.scene
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    mats = {name: flat(name) for name in COLOURS}
    moving = []
    for name, pos, _nrm, _col, idx in read_scene(ROOT / "out/preview/scene.bin"):
        if name in ("cape", "hem"):
            continue
        key = "rock" if name in ("rock", "cliff", "stones") else "range" if name.startswith("range") else name
        obj = mesh_object(name, pos, idx, mats[key])
        if name in MOVES:
            # The scene file is posed at second 0, where the breath is zero and the head almost at rest.
            moving.append((obj, name, pos.astype(np.float64).copy()))
    nu, nv, pos = load_cape(0)
    cape = mesh_object("cape", pos, quads(nu, nv), mats["cape"])
    hair = Hair()

    camera = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    camera.data.sensor_fit = "VERTICAL"
    camera.data.angle_y = math.radians(30)
    camera.data.clip_end = 8000.0
    scene.collection.objects.link(camera)
    scene.camera = camera

    scene.render.engine = "BLENDER_WORKBENCH"
    shading = scene.display.shading
    shading.light = "STUDIO"
    shading.color_type = "MATERIAL"
    shading.show_shadows = False
    shading.show_cavity = True
    shading.background_type = "WORLD"
    world = bpy.data.worlds.new("w")
    world.color = (0.36, 0.30, 0.33)
    scene.world = world
    scene.display.render_aa = "8"
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x, scene.render.resolution_y = 640, 360
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 3
    scene.render.image_settings.file_format = "PNG"

    first, last = [int(v) for v in scope["option"]("--frames", 2, [0, 239])]
    stride = int(scope["option"]("--step", 1, [1])[0])
    for index, frame in enumerate(range(first, last + 1, stride)):
        t = frame / 24.0
        for obj, name, rest in moving:
            p = turn_head(rest, t) if name == "skin" else rest
            set_points(obj, breathe(p, t))
        set_points(cape, load_cape(frame)[2])
        hair.set(frame)
        u = float(step01(0.0, 10.0, t))
        eye = np.array((1.25, 1.32, 4.90)) * (1 - u) + np.array((0.42, 1.55, 2.30)) * u
        aim = np.array((0.06, 0.80, 0.0)) * (1 - u) + np.array((0.04, 1.40, 0.0)) * u
        if "--side" in ARGS:
            eye, aim = np.array((4.6, 1.5, -0.2)), np.array((0.0, 1.0, -0.3))
        camera.location = vec(eye.tolist())
        camera.rotation_euler = (vec(aim.tolist()) - camera.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(TARGET / f"{index:05d}.png")
        bpy.ops.render.render(write_still=True)
    print(f"PREVIEW {index + 1} frames")


main()
