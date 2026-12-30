"""Imports a .hairbin file of the film export into Blender (5.x).

In Blender: open this file in the Text editor, set PATH below, and run it. From a shell:
    blender -b --python tools/import_hairbin.py -- take.hairbin [--render image.png] [--save take.blend]

It makes a hair Curves object and the bust, and a frame handler that moves both. The handler lives
in the session: run the script again after you open a saved file, or keep it registered as a text
block. Blender is +z up, the export +y up: (x, y, z) becomes (x, -z, y).
"""
import struct
import sys

import bpy
import numpy as np
from mathutils import Vector

PATH = ""  # used when the script is run from the Text editor


class Take:
    def __init__(self, path):
        self.data = np.memmap(path, dtype=np.uint8, mode="r")
        if bytes(self.data[:8]) != b"HAIRBIN1":
            raise ValueError("not a HAIRBIN1 file")
        frames, strands, points, verts, indices, fps = struct.unpack_from("<5If", self.data, 8)
        self.frames, self.strands, self.points, self.fps = frames, strands, points, fps
        at = 32
        self.radius = self._floats(at, strands * points)
        at += strands * points * 4
        mesh = self._floats(at, verts * 4).reshape(verts, 4)
        self.mesh = mesh[:, :3].copy()
        self.weight = mesh[:, 3:4].copy()
        at += verts * 16
        self.triangles = np.frombuffer(self.data, dtype="<u4", count=indices, offset=at).reshape(-1, 3)
        self.start = at + indices * 4
        self.stride = (12 + strands * points * 3) * 4

    def _floats(self, at, count):
        return np.frombuffer(self.data, dtype="<f4", count=count, offset=at)

    def frame(self, index):
        index = min(max(index, 0), self.frames - 1)
        at = self.start + index * self.stride
        head = self._floats(at, 12).reshape(4, 3)
        points = self._floats(at + 48, self.strands * self.points * 3).reshape(-1, 3)
        return head, points


def to_blender(p):
    return np.stack([p[:, 0], -p[:, 2], p[:, 1]], axis=1)


def bust_points(take, head):
    turned = take.mesh @ head[:3] + head[3]
    return to_blender(take.mesh + (turned - take.mesh) * take.weight)


def pose(take, hair, bust, index):
    head, points = take.frame(index)
    hair.data.attributes["position"].data.foreach_set("vector", to_blender(points).astype(np.float32).ravel())
    hair.data.update_tag()
    bust.data.vertices.foreach_set("co", bust_points(take, head).astype(np.float32).ravel())
    bust.data.update()


def material(name, color, hair=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes = m.node_tree.nodes
    output = next(n for n in nodes if n.type == "OUTPUT_MATERIAL")
    if hair:
        shader = nodes.new("ShaderNodeBsdfHairPrincipled")
        shader.parametrization = "COLOR"
        shader.inputs["Color"].default_value = (*color, 1.0)
        shader.inputs["Roughness"].default_value = 0.28
    else:
        shader = nodes.new("ShaderNodeBsdfPrincipled")
        shader.inputs["Base Color"].default_value = (*color, 1.0)
        shader.inputs["Roughness"].default_value = 0.42
    m.node_tree.links.new(shader.outputs[0], output.inputs["Surface"])
    return m


def load(path):
    take = Take(path)
    curves = bpy.data.hair_curves.new("hair")
    curves.add_curves([take.points] * take.strands)
    radius = curves.attributes.get("radius") or curves.attributes.new("radius", "FLOAT", "POINT")
    radius.data.foreach_set("value", np.asarray(take.radius, dtype=np.float32))
    curves.materials.append(material("hair", (0.18, 0.075, 0.032), hair=True))
    hair = bpy.data.objects.new("hair", curves)

    mesh = bpy.data.meshes.new("bust")
    head, _ = take.frame(0)
    mesh.from_pydata(bust_points(take, head).tolist(), [], take.triangles.tolist())
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    mesh.materials.append(material("bust", (0.52, 0.385, 0.31)))
    bust = bpy.data.objects.new("bust", mesh)

    scene = bpy.context.scene
    scene.collection.objects.link(hair)
    scene.collection.objects.link(bust)
    scene.render.fps = int(round(take.fps))
    scene.frame_start, scene.frame_end = 1, take.frames

    def handler(changed, *_):
        pose(take, hair, bust, changed.frame_current - changed.frame_start)

    bpy.app.handlers.frame_change_pre.append(handler)
    scene.frame_set(1)
    pose(take, hair, bust, 0)
    return take, hair, bust


def look_at(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def studio():
    scene = bpy.context.scene
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.data.lens = 75
    camera.location = (0.42, -1.05, 0.02)
    look_at(camera, (0.0, 0.0, -0.09))
    scene.collection.objects.link(camera)
    scene.camera = camera
    for name, where, power, size, color in (
        ("key", (-0.8, -0.7, 0.8), 14.0, 0.5, (1.0, 0.93, 0.86)),
        ("fill", (0.9, -0.6, 0.1), 4.0, 0.9, (0.75, 0.83, 1.0)),
        ("rim", (0.6, 0.9, 0.5), 18.0, 0.35, (1.0, 0.86, 0.74)),
    ):
        light = bpy.data.lights.new(name, "AREA")
        light.energy, light.size, light.color = power, size, color
        obj = bpy.data.objects.new(name, light)
        obj.location = where
        look_at(obj, (0.0, 0.0, -0.05))
        scene.collection.objects.link(obj)
    world = bpy.data.worlds.new("world")
    world.use_nodes = True
    background = world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (0.045, 0.034, 0.032, 1.0)
    scene.world = world


def main(args):
    path = args[0] if args else PATH
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    take, hair, bust = load(path)
    scene = bpy.context.scene

    # The proof of the animation: every frame must give the positions of the file.
    for frame in range(1, take.frames + 1):
        scene.frame_set(frame)
        read = np.empty(take.strands * take.points * 3, dtype=np.float32)
        hair.data.attributes["position"].data.foreach_get("vector", read)
        want = to_blender(take.frame(frame - 1)[1]).astype(np.float32).ravel()
        error = float(np.abs(read - want).max())
        print(f"frame {frame}: {take.strands} curves, {take.points} points, error {error:.6f} m")
        if error > 1e-5:
            raise SystemExit("the import does not match the file")

    studio()
    if "--render" in args:
        out = args[args.index("--render") + 1]
        scene.render.engine = "CYCLES"
        preferences = bpy.context.preferences.addons["cycles"].preferences
        if "--cpu" not in args:
            preferences.compute_device_type = "CUDA"
            preferences.get_devices()
            for device in preferences.devices:
                device.use = device.type == "CUDA"
            print("cycles devices:", [(d.name, d.type, d.use) for d in preferences.devices])
            scene.cycles.device = "GPU"
        scene.cycles.samples = 24 if "--cpu" in args else 128
        scene.render.resolution_x, scene.render.resolution_y = (640, 640) if "--cpu" in args else (1280, 1280)
        scene.render.filepath = out
        scene.frame_set(take.frames)
        bpy.ops.render.render(write_still=True)
        print("rendered", out)
    if "--save" in args:
        bpy.ops.wm.save_as_mainfile(filepath=args[args.index("--save") + 1])


if __name__ == "__main__":
    main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
