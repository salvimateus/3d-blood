"""Builds the shared scene in Cycles and renders a list of jobs.

blender -b --factory-startup --python cycles/scene.py -- jobs.json
jobs.json: [{"frame": 0, "samples": 64, "out": "x.exr", "denoise": false, "adaptive": 0.0, "seed": 0}]
Prints one "RESULT {...}" line for the load and one for each job.
"""
import json
import math
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

T0 = time.time()
ROOT = Path(__file__).resolve().parent.parent
SCENE = json.loads((ROOT / "scene/scene.json").read_text())
JOBS = json.loads(Path(sys.argv[sys.argv.index("--") + 1]).read_text())


def z_up(a):
    out = np.empty_like(a)
    out[..., 0] = a[..., 0]
    out[..., 1] = -a[..., 2]
    out[..., 2] = a[..., 1]
    return out


def read_mesh(buf, at):
    nv, nt = np.frombuffer(buf, "<u4", 2, at)
    at += 8
    pos = np.frombuffer(buf, "<f4", nv * 3, at).reshape(-1, 3)
    at += int(nv) * 12
    nrm = np.frombuffer(buf, "<f4", nv * 3, at).reshape(-1, 3)
    at += int(nv) * 12
    col = np.frombuffer(buf, "u1", nv * 3, at).reshape(-1, 3)
    at += (int(nv) * 3 + 3) // 4 * 4
    idx = np.frombuffer(buf, "<u4", nt * 3, at).reshape(-1, 3)
    at += int(nt) * 12
    return (pos, nrm, col, idx), at


def make_mesh(name, data, material, vertex_colour=False):
    pos, nrm, col, idx = data
    mesh = bpy.data.meshes.new(name)
    mesh.vertices.add(len(pos))
    mesh.vertices.foreach_set("co", z_up(pos).ravel())
    mesh.loops.add(idx.size)
    mesh.loops.foreach_set("vertex_index", idx.astype(np.int32).ravel())
    mesh.polygons.add(len(idx))
    mesh.polygons.foreach_set("loop_start", np.arange(0, idx.size, 3, dtype=np.int32))
    mesh.polygons.foreach_set("use_smooth", np.ones(len(idx), dtype=bool))
    mesh.update(calc_edges=True)
    mesh.normals_split_custom_set_from_vertices(z_up(nrm))
    if vertex_colour:
        attr = mesh.attributes.new("colour", "FLOAT_COLOR", "POINT")
        rgba = np.ones((len(pos), 4), dtype=np.float32)
        rgba[:, :3] = (col.astype(np.float32) / 255.0) ** 2
        attr.data.foreach_set("color", rgba.ravel())
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def haze(tree, surface):
    """The same camera-ray fog as Retina: it does not light or shadow anything."""
    nodes, link = tree.nodes, tree.links.new
    path = nodes.new("ShaderNodeLightPath")
    scale = nodes.new("ShaderNodeMath")
    scale.operation = "MULTIPLY"
    scale.inputs[1].default_value = -SCENE["haze"]["density"]
    link(path.outputs["Ray Length"], scale.inputs[0])
    exp = nodes.new("ShaderNodeMath")
    exp.operation = "EXPONENT"
    link(scale.outputs[0], exp.inputs[0])
    inv = nodes.new("ShaderNodeMath")
    inv.operation = "SUBTRACT"
    inv.inputs[0].default_value = 1.0
    link(exp.outputs[0], inv.inputs[1])
    fac = nodes.new("ShaderNodeMath")
    fac.operation = "MULTIPLY"
    link(inv.outputs[0], fac.inputs[0])
    link(path.outputs["Is Camera Ray"], fac.inputs[1])
    emit = nodes.new("ShaderNodeEmission")
    emit.inputs["Color"].default_value = (*SCENE["haze"]["colour"], 1)
    mix = nodes.new("ShaderNodeMixShader")
    link(fac.outputs[0], mix.inputs[0])
    link(surface, mix.inputs[1])
    link(emit.outputs[0], mix.inputs[2])
    out = nodes.new("ShaderNodeOutputMaterial")
    link(mix.outputs[0], out.inputs["Surface"])


def material(name):
    spec = SCENE["materials"][name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.cycles.emission_sampling = "NONE"
    tree = mat.node_tree
    tree.nodes.clear()
    bsdf = tree.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*spec["base"], 1)
    bsdf.inputs["Roughness"].default_value = spec["roughness"]
    bsdf.inputs["IOR"].default_value = spec["ior"]
    bsdf.inputs["Metallic"].default_value = spec.get("metallic", 0.0)
    if "sss" in spec:
        bsdf.subsurface_method = "RANDOM_WALK"
        bsdf.inputs["Subsurface Weight"].default_value = spec["sss"]
        bsdf.inputs["Subsurface Radius"].default_value = spec["sssRadius"]
        bsdf.inputs["Subsurface Scale"].default_value = 1.0
        bsdf.inputs["Subsurface Anisotropy"].default_value = 0.0
    if "sheen" in spec:
        bsdf.inputs["Sheen Weight"].default_value = 1.0
        bsdf.inputs["Sheen Tint"].default_value = (*spec["sheen"], 1)
        bsdf.inputs["Sheen Roughness"].default_value = spec["sheenRoughness"]
    if spec.get("vertexColour"):
        attr = tree.nodes.new("ShaderNodeAttribute")
        attr.attribute_name = "colour"
        tree.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    haze(tree, bsdf.outputs[0])
    return mat


def hair_material():
    spec = SCENE["hair"]
    mat = bpy.data.materials.new("hair")
    mat.use_nodes = True
    mat.cycles.emission_sampling = "NONE"
    tree = mat.node_tree
    tree.nodes.clear()
    bsdf = tree.nodes.new("ShaderNodeBsdfHairPrincipled")
    bsdf.model = "CHIANG"
    bsdf.parametrization = "ABSORPTION"
    # The same pigment mix that Retina computes from melanin and redness.
    qty = -math.log(1 - spec["melanin"])
    dark, red, k = (0.419, 0.697, 1.37), (0.187, 0.4, 1.05), spec["redness"]
    bsdf.inputs["Absorption Coefficient"].default_value = [(dark[i] + (red[i] - dark[i]) * k) * qty for i in range(3)]
    bsdf.inputs["Roughness"].default_value = spec["roughness"]
    bsdf.inputs["Radial Roughness"].default_value = spec["radial"]
    bsdf.inputs["IOR"].default_value = spec["ior"]
    bsdf.inputs["Offset"].default_value = math.radians(spec["tiltDeg"])
    bsdf.inputs["Coat"].default_value = 0.0
    bsdf.inputs["Random Roughness"].default_value = 0.0
    haze(tree, bsdf.outputs[0])
    return mat


def make_world():
    sky = SCENE["sky"]
    world = bpy.data.worlds.new("sky")
    bpy.context.scene.world = world
    world.use_nodes = True
    tree = world.node_tree
    tree.nodes.clear()
    nodes, link = tree.nodes, tree.links.new

    def math_node(op, a, b=None):
        n = nodes.new("ShaderNodeMath")
        n.operation = op
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, float):
                n.inputs[i].default_value = v
            else:
                link(v, n.inputs[i])
        return n.outputs[0]

    def mix(fac, a, b):
        n = nodes.new("ShaderNodeMix")
        n.data_type = "RGBA"
        link(fac, n.inputs["Factor"])
        for sock, v in ((n.inputs[6], a), (n.inputs[7], b)):
            if isinstance(v, list):
                sock.default_value = (*v, 1)
            else:
                link(v, sock)
        return n.outputs[2]

    coord = nodes.new("ShaderNodeTexCoord")
    sep = nodes.new("ShaderNodeSeparateXYZ")
    link(coord.outputs["Generated"], sep.inputs[0])
    h = sep.outputs["Z"]
    up = mix(math_node("POWER", math_node("MAXIMUM", h, 0.0), float(sky["curve"])), sky["horizon"], sky["zenith"])
    down_fac = math_node("MINIMUM", math_node("MULTIPLY", h, -6.0), 1.0)
    down = mix(math_node("MAXIMUM", down_fac, 0.0), sky["horizon"], sky["ground"])
    colour = mix(math_node("GREATER_THAN", h, 0.0), down, up)
    bg = nodes.new("ShaderNodeBackground")
    link(colour, bg.inputs["Color"])
    out = nodes.new("ShaderNodeOutputWorld")
    link(bg.outputs[0], out.inputs["Surface"])
    world.cycles.sampling_method = "AUTOMATIC"


def setup():
    scene = bpy.context.scene
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    make_world()

    sun = SCENE["sun"]
    light = bpy.data.lights.new("sun", "SUN")
    peak = max(sun["irradiance"])
    light.energy = peak
    light.color = [c / peak for c in sun["irradiance"]]
    light.angle = math.radians(sun["radiusDeg"] * 2)
    lamp = bpy.data.objects.new("sun", light)
    direction = Vector(z_up(np.array(sun["dir"], dtype=np.float32)).tolist())
    lamp.rotation_euler = direction.to_track_quat("Z", "Y").to_euler()
    scene.collection.objects.link(lamp)

    cam = SCENE["camera"]
    data = bpy.data.cameras.new("cam")
    data.sensor_fit = "VERTICAL"
    data.angle_y = math.radians(cam["fovY"])
    data.clip_start = 0.01
    camera = bpy.data.objects.new("cam", data)
    eye = Vector(z_up(np.array(cam["eye"], dtype=np.float32)).tolist())
    target = Vector(z_up(np.array(cam["target"], dtype=np.float32)).tolist())
    camera.location = eye
    camera.rotation_euler = (target - eye).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(camera)
    scene.camera = camera

    mats = {name: material(name) for name in SCENE["materials"]}
    buf = (ROOT / "scene/static.bin").read_bytes()
    at = 4
    for name in ("skin", "rock", "steel", "forged", "leather"):
        data, at = read_mesh(buf, at)
        make_mesh(name, data, mats[name], name == "rock")

    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "CUDA"
    prefs.get_devices()
    used = []
    for dev in prefs.devices:
        dev.use = dev.type == "CUDA"
        if dev.use:
            used.append(dev.name)
    if not used:
        raise RuntimeError("no CUDA device")

    scene.render.engine = "CYCLES"
    scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
    scene.render.use_persistent_data = True
    scene.render.use_motion_blur = False
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "32"
    c = scene.cycles
    c.device = "GPU"
    c.max_bounces = c.diffuse_bounces = c.glossy_bounces = c.transmission_bounces = c.transparent_max_bounces = 12
    c.sample_clamp_indirect = 0.0
    c.sample_clamp_direct = 0.0
    c.blur_glossy = 0.0
    c.pixel_filter_type = "BLACKMAN_HARRIS"
    c.filter_width = 1.5
    c.use_light_tree = True
    scene.cycles_curves.shape = "THICK"
    return mats, used


class Animated:
    """Cape and hair of one frame; rebuilt only when the frame changes."""

    def __init__(self, mats):
        self.mats = mats
        self.hair_mat = hair_material()
        self.frame = None
        self.objects = []

    def set(self, frame):
        if frame == self.frame:
            return
        for obj in self.objects:
            data = obj.data
            bpy.data.objects.remove(obj)
            (bpy.data.meshes if isinstance(data, bpy.types.Mesh) else bpy.data.hair_curves).remove(data)
        buf = (ROOT / f"scene/anim_{frame:02d}.bin").read_bytes()
        data, at = read_mesh(buf, 0)
        cape = make_mesh("cape", data, self.mats["cape"])
        ns, np_ = (int(v) for v in np.frombuffer(buf, "<u4", 2, at))
        pos = np.frombuffer(buf, "<f4", ns * np_ * 3, at + 8).reshape(-1, 3)
        curves = bpy.data.hair_curves.new("hair")
        curves.add_curves([np_] * ns)
        curves.position_data.foreach_set("vector", z_up(pos).ravel())
        spec = SCENE["hair"]
        t = np.linspace(0.0, 1.0, np_, dtype=np.float32)
        radius = spec["rootRadius"] * (1 - t) + spec["tipRadius"] * t
        attr = curves.attributes.get("radius") or curves.attributes.new("radius", "FLOAT", "POINT")
        attr.data.foreach_set("value", np.tile(radius, ns))
        curves.materials.append(self.hair_mat)
        hair = bpy.data.objects.new("hair", curves)
        bpy.context.collection.objects.link(hair)
        self.objects = [cape, hair]
        self.frame = frame


def main():
    mats, devices = setup()
    animated = Animated(mats)
    animated.set(JOBS[0]["frame"])
    print("RESULT " + json.dumps({"load_build_s": round(time.time() - T0, 3), "devices": devices}), flush=True)
    scene = bpy.context.scene
    for job in JOBS:
        t = time.time()
        animated.set(job["frame"])
        built = time.time() - t
        c = scene.cycles
        c.samples = job["samples"]
        c.seed = job.get("seed", 0)
        c.use_adaptive_sampling = job.get("adaptive", 0.0) > 0
        c.adaptive_threshold = job.get("adaptive", 0.0)
        c.use_denoising = job.get("denoise", False)
        if c.use_denoising:
            c.denoiser = "OPENIMAGEDENOISE"
            c.denoising_use_gpu = True
            c.denoising_input_passes = "RGB_ALBEDO_NORMAL"
        scene.render.filepath = job["out"]
        t = time.time()
        bpy.ops.render.render(write_still=True)
        print("RESULT " + json.dumps({**job, "update_s": round(built, 3), "render_s": round(time.time() - t, 3)}), flush=True)


main()
