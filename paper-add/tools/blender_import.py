"""Imports a take of tools/film.py in Blender 5.2: skeleton, balls and foot contacts, and checks the joints.

Usage: blender --background --python tools/blender_import.py -- media/takes/demo [demo.blend]
In the interface: run it from the Text Editor after setting TAKE below.
"""

import json
import sys

import bpy
from mathutils import Vector

arguments = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
TAKE = arguments[0] if arguments else "media/takes/demo"


def main():
    with open(TAKE + ".json") as handle:
        side = json.load(handle)
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    scene = bpy.context.scene
    scene.render.fps = side["fps"]
    bpy.ops.import_anim.bvh(filepath=TAKE + ".bvh", global_scale=1.0, frame_start=1, use_fps_scale=False,
                            update_scene_fps=False, update_scene_duration=True, rotate_mode="NATIVE",
                            axis_forward="-Z", axis_up="Y")
    rig = bpy.context.object

    # Foot contacts: properties of the armature, keyed where they change.
    for name, values in side["contacts"].items():
        previous = None
        for index, value in enumerate(values):
            if value != previous:
                rig[name] = value
                rig.keyframe_insert(data_path=f'["{name}"]', frame=index + 1)
                previous = value

    for ball in side["balls"]:
        mesh = bpy.data.meshes.new(f"Ball{ball['ball']}")
        import bmesh

        shape = bmesh.new()
        bmesh.ops.create_icosphere(shape, subdivisions=3, radius=ball["radius"])
        shape.to_mesh(mesh)
        shape.free()
        obj = bpy.data.objects.new(mesh.name, mesh)
        scene.collection.objects.link(obj)
        alive = {int(f[0]): Vector(f[1:]) for f in ball["frames"]}
        for index in range(side["frames"]):
            hidden = index not in alive
            obj.hide_viewport = obj.hide_render = hidden
            obj.keyframe_insert(data_path="hide_viewport", frame=index + 1)
            obj.keyframe_insert(data_path="hide_render", frame=index + 1)
            if not hidden:
                obj.location = alive[index]
                obj.keyframe_insert(data_path="location", frame=index + 1)

    worst, where = 0.0, None
    for index in range(side["frames"]):
        scene.frame_set(index + 1)
        for joint, expected in zip(side["joints"], side["positions"][index]):
            head = rig.matrix_world @ rig.pose.bones[joint].head
            error = (head - Vector(expected)).length
            if error > worst:
                worst, where = error, (index + 1, joint)
    print(f"ADD-IMPORT bones={len(rig.pose.bones)} frames={scene.frame_end} fps={scene.render.fps} "
          f"balls={len(side['balls'])} max_joint_error_m={worst:.6f} at {where}")
    if len(arguments) > 1:
        import os

        scene.frame_set(1)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(arguments[1]))


main()
