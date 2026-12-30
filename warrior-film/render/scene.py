"""Imports the Blood scene, sets materials, lights and haze, and renders one still in Cycles.

blender -b -t 3 --factory-startup --python render/scene.py -- OUT_PNG [options]
  --size W H        default 960 540
  --samples N       default 64
  --cpu             render on the CPU
  --view ex ey ez tx ty tz fov    a check camera in place of the shot camera (+y up)
  --film DIR        render frames of the film from DIR (tools/prepare.sh) with motion blur;
                    OUT_PNG is then a folder that gets one NNNNN.png for each frame
  --frames A B      with --film: the first and the last frame (default 0 239)
  --sun-angle D     angular diameter of the sun in degrees
  --no-sun-shadow   a diagnosis: the sun casts no shadow
  --studio          neutral light and a gray wall in place of the sunset, to judge the face
  --no-hair         leave the long hair out, to judge the face
  --threads N       CPU threads (default 3)
"""
import json
import math
import os
import resource
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

T0 = time.time()
ROOT = Path(__file__).resolve().parent.parent
ARGS = sys.argv[sys.argv.index("--") + 1:]
OUT = Path(ARGS[ARGS.index("--film") + 1]) if "--film" in ARGS else Path(ARGS[ARGS.index("--data") + 1]) if "--data" in ARGS else ROOT / "out"
sys.path.insert(0, str(ROOT / "render"))
from film_data import Film  # noqa: E402
import face  # noqa: E402
SHOT = json.loads((OUT / "shot.json").read_text())

# Towards the sun, +y up: behind the warrior and to the right, low.
SUN_DIR = Vector((0.66, 0.23, -0.72)).normalized()
HAZE_DENSITY = 0.00125
SUN_ANGLE = 0.9
# The golden grain of backlit hair: bright specks are clamped, the highlight is a little wider,
# and more samples go to the noisy pixels only.
SAMPLES = 768
ADAPTIVE = 0.015
CLAMP = 1.2
CLAMP_DIRECT = 6.0
HAIR_ROUGHNESS = 0.30
HAIR_NOISE = 0.68
CAPE_BUMP = 1.0
CAPE_SHEEN = 1.0


def option(name, count, default):
    if name in ARGS:
        at = ARGS.index(name) + 1
        return [float(v) for v in ARGS[at:at + count]]
    return default


def z_up(a):
    return np.stack([a[..., 0], -a[..., 2], a[..., 1]], axis=-1)


def vec(v):
    return Vector((v[0], -v[2], v[1]))


def read_scene(path):
    buf = path.read_bytes()
    if buf[:4] != b"WSCN":
        raise ValueError("not a scene file")
    count = int(np.frombuffer(buf, "<u4", 1, 4)[0])
    at = 8
    for _ in range(count):
        n = int(np.frombuffer(buf, "<u4", 1, at)[0])
        name = buf[at + 4:at + 4 + n].decode()
        at += 4 + n
        nv, nt = (int(v) for v in np.frombuffer(buf, "<u4", 2, at))
        at += 8
        pos = np.frombuffer(buf, "<f4", nv * 3, at).reshape(-1, 3)
        at += nv * 12
        nrm = np.frombuffer(buf, "<f4", nv * 3, at).reshape(-1, 3)
        at += nv * 12
        col = np.frombuffer(buf, "<u4", nv, at)
        at += nv * 4
        idx = np.frombuffer(buf, "<u4", nt * 3, at)
        at += nt * 12
        yield name, pos, nrm, col, idx


def make_mesh(name, pos, col, idx, material):
    mesh = bpy.data.meshes.new(name)
    mesh.vertices.add(len(pos))
    mesh.vertices.foreach_set("co", z_up(pos).astype(np.float32).ravel())
    mesh.loops.add(idx.size)
    mesh.loops.foreach_set("vertex_index", idx.astype(np.int32))
    mesh.polygons.add(idx.size // 3)
    mesh.polygons.foreach_set("loop_start", np.arange(0, idx.size, 3, dtype=np.int32))
    mesh.polygons.foreach_set("use_smooth", np.ones(idx.size // 3, dtype=bool))
    mesh.update(calc_edges=True)
    rgba = np.ones((len(pos), 4), dtype=np.float32)
    for c in range(3):
        rgba[:, c] = (((col >> (8 * c)) & 255).astype(np.float32) / 255.0) ** 2
    mesh.attributes.new("colour", "FLOAT_COLOR", "POINT").data.foreach_set("color", rgba.ravel())
    # The fourth byte: the roughness map of the skin.
    mesh.attributes.new("gloss", "FLOAT", "POINT").data.foreach_set("value", ((col >> 24).astype(np.float32) / 255.0))
    # Procedural detail follows the surface when it moves: it is read at the rest position.
    mesh.attributes.new("rest", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", z_up(pos).astype(np.float32).ravel())
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


class Nodes:
    def __init__(self, tree):
        self.tree = tree

    def new(self, kind, **props):
        node = self.tree.nodes.new(kind)
        for key, value in props.items():
            setattr(node, key, value)
        return node

    def link(self, a, b):
        self.tree.links.new(a, b)

    def set(self, socket, value):
        if isinstance(value, (bpy.types.NodeSocket,)):
            self.link(value, socket)
        else:
            socket.default_value = value

    def math(self, op, a, b=None, clamp=False):
        node = self.new("ShaderNodeMath", operation=op, use_clamp=clamp)
        self.set(node.inputs[0], a)
        if b is not None:
            self.set(node.inputs[1], b)
        return node.outputs[0]

    def mix(self, fac, a, b):
        node = self.new("ShaderNodeMix", data_type="RGBA")
        self.set(node.inputs["Factor"], fac)
        for socket, value in ((node.inputs[6], a), (node.inputs[7], b)):
            self.set(socket, value if isinstance(value, bpy.types.NodeSocket) else (*value, 1.0))
        return node.outputs[2]

    def noise(self, coord, scale, detail=4.0, stretch=None):
        if stretch:
            mapping = self.new("ShaderNodeVectorMath", operation="MULTIPLY")
            self.link(coord, mapping.inputs[0])
            mapping.inputs[1].default_value = stretch
            coord = mapping.outputs[0]
        node = self.new("ShaderNodeTexNoise")
        self.link(coord, node.inputs["Vector"])
        node.inputs["Scale"].default_value = scale
        node.inputs["Detail"].default_value = detail
        node.inputs["Roughness"].default_value = 0.6
        return node.outputs["Fac"]

    def attribute(self, name, output="Color"):
        return self.new("ShaderNodeAttribute", attribute_name=name).outputs[output]


def haze_colour(n, direction):
    """Warm towards the sun, cool and pale away from it. `direction` points away from the eye."""
    sun = n.new("ShaderNodeVectorMath", operation="DOT_PRODUCT")
    n.link(direction, sun.inputs[0])
    sun.inputs[1].default_value = vec(SUN_DIR)
    towards = n.math("POWER", n.math("MAXIMUM", sun.outputs["Value"], 0.0), 3.0)
    return n.mix(towards, (0.30, 0.245, 0.29), (1.25, 0.56, 0.21))


def haze(n, surface):
    if "--studio" in ARGS:
        out = n.new("ShaderNodeOutputMaterial")
        n.link(surface, out.inputs["Surface"])
        return
    """Camera ray fog, thicker in the valley. It lights nothing."""
    path = n.new("ShaderNodeLightPath")
    geometry = n.new("ShaderNodeNewGeometry")
    height = n.new("ShaderNodeSeparateXYZ")
    n.link(geometry.outputs["Position"], height.inputs[0])
    low = n.math("MULTIPLY_ADD", height.outputs["Z"], -0.02)
    low.node.inputs[2].default_value = 0.35
    low = n.math("MINIMUM", n.math("MAXIMUM", low, 0.35), 2.6)
    amount = n.math("MULTIPLY", n.math("MULTIPLY", path.outputs["Ray Length"], -HAZE_DENSITY), low)
    fac = n.math("MULTIPLY", n.math("SUBTRACT", 1.0, n.math("EXPONENT", amount)), path.outputs["Is Camera Ray"])
    view = n.new("ShaderNodeVectorMath", operation="SCALE")
    n.link(geometry.outputs["Incoming"], view.inputs[0])
    view.inputs["Scale"].default_value = -1.0
    emit = n.new("ShaderNodeEmission")
    n.link(haze_colour(n, view.outputs[0]), emit.inputs["Color"])
    mix = n.new("ShaderNodeMixShader")
    n.link(fac, mix.inputs[0])
    n.link(surface, mix.inputs[1])
    n.link(emit.outputs[0], mix.inputs[2])
    out = n.new("ShaderNodeOutputMaterial")
    n.link(mix.outputs[0], out.inputs["Surface"])


def material(name, base, rough, metallic=0.0, sheen=None, sss=None, bumps=(), rough_noise=None, mottle=None, specular=0.5, coat=0.0, fade_bump=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.cycles.emission_sampling = "NONE"
    if "--bump-raw" in ARGS:
        mat.cycles.use_bump_map_correction = False
    tree = mat.node_tree
    tree.nodes.clear()
    n = Nodes(tree)
    bsdf = n.new("ShaderNodeBsdfPrincipled")
    rest = n.attribute("rest", "Vector")
    tone = n.attribute("colour")
    colour = n.new("ShaderNodeVectorMath", operation="MULTIPLY")
    n.link(tone, colour.inputs[0])
    colour.inputs[1].default_value = base
    colour = colour.outputs[0]
    if mottle:
        scale, dark, stretch = mottle
        patch = n.math("MULTIPLY_ADD", n.noise(rest, scale, 6.0, stretch), 2.2)
        patch.node.inputs[2].default_value = -0.6
        shade = n.new("ShaderNodeVectorMath", operation="SCALE")
        n.link(colour, shade.inputs[0])
        n.link(n.math("ADD", n.math("MULTIPLY", patch, dark), 1.0 - dark * 0.5), shade.inputs["Scale"])
        colour = shade.outputs[0]
    n.link(colour, bsdf.inputs["Base Color"])
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Specular IOR Level"].default_value = specular
    bsdf.inputs["Roughness"].default_value = rough
    if coat:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.25
    if rough_noise:
        scale, spread, stretch = rough_noise
        value = n.math("MULTIPLY_ADD", n.noise(rest, scale, 5.0, stretch), spread * 2.0)
        value.node.inputs[2].default_value = rough - spread
        n.link(value, bsdf.inputs["Roughness"])
    if sheen:
        bsdf.inputs["Sheen Weight"].default_value = 1.0
        bsdf.inputs["Sheen Tint"].default_value = (*sheen, 1)
        bsdf.inputs["Sheen Roughness"].default_value = 0.45
    if sss:
        bsdf.subsurface_method = "RANDOM_WALK"
        bsdf.inputs["Subsurface Weight"].default_value = 1.0
        bsdf.inputs["Subsurface Radius"].default_value = sss
        bsdf.inputs["Subsurface Scale"].default_value = 1.0
    normal = None
    strength = 1.0
    if fade_bump and "--bump-hard" not in ARGS:
        # At a grazing sun a bump map lights points of a surface that faces away, and Cycles cuts
        # them off along a hard line. The relief goes to zero before the surface gets there.
        facing = n.new("ShaderNodeVectorMath", operation="DOT_PRODUCT")
        n.link(n.new("ShaderNodeNewGeometry").outputs["Normal"], facing.inputs[0])
        facing.inputs[1].default_value = vec(SUN_DIR)
        ramp = n.new("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
        n.link(facing.outputs["Value"], ramp.inputs["Value"])
        ramp.inputs["From Min"].default_value = 0.02
        ramp.inputs["From Max"].default_value = 0.55
        ramp.inputs["To Min"].default_value = 0.08
        ramp.inputs["To Max"].default_value = 1.0
        strength = ramp.outputs["Result"]
    for scale, height, stretch in bumps:
        bump = n.new("ShaderNodeBump")
        n.set(bump.inputs["Strength"], strength)
        bump.inputs["Distance"].default_value = height
        n.link(n.noise(rest, scale, 3.0, stretch), bump.inputs["Height"])
        if normal:
            n.link(normal, bump.inputs["Normal"])
        normal = bump.outputs["Normal"]
    if normal:
        n.link(normal, bsdf.inputs["Normal"])
    haze(n, bsdf.outputs[0])
    return mat


def materials():
    cloth = [(420.0, 0.0007, None), (55.0, 0.0016, (1.0, 1.0, 0.6))]
    leather = [(260.0, 0.0009, None), (34.0, 0.0022, None)]
    scuffs = (45.0, 0.45, None)
    return {
        "skin": material("skin", (1.0, 1.0, 1.0), 0.50, sss=(0.0048, 0.0022, 0.0012), bumps=[(520.0, 0.00035, None), (90.0, 0.0006, None)], mottle=(70.0, 0.14, None), specular=0.4),
        "tunic": material("tunic", (0.070, 0.082, 0.085), 0.88, sheen=(0.10, 0.11, 0.12), bumps=cloth, mottle=(9.0, 0.35, None), specular=0.25),
        "trousers": material("trousers", (0.050, 0.032, 0.022), 0.86, sheen=(0.07, 0.05, 0.035), bumps=cloth, mottle=(11.0, 0.35, None), specular=0.25),
        "boots": material("boots", (0.060, 0.030, 0.015), 0.46, bumps=leather, mottle=(22.0, 0.55, None), rough_noise=(30.0, 0.16, None)),
        "belt": material("belt", (0.085, 0.040, 0.016), 0.44, bumps=leather, mottle=scuffs, rough_noise=(40.0, 0.14, None)),
        "bracers": material("bracers", (0.110, 0.052, 0.022), 0.45, bumps=leather, mottle=scuffs, rough_noise=(40.0, 0.14, None)),
        "gloves": material("gloves", (0.045, 0.026, 0.015), 0.50, bumps=[(340.0, 0.0006, None), (70.0, 0.0012, None)], mottle=scuffs, rough_noise=(60.0, 0.14, None)),
        "cape": material("cape", (0.165, 0.014, 0.009), 0.82, sheen=tuple(v * option("--cape-sheen", 1, [CAPE_SHEEN])[0] for v in (0.30, 0.05, 0.03)), bumps=[(300.0, 0.0011 * option("--cape-bump", 1, [CAPE_BUMP])[0], None), (38.0, 0.0022 * option("--cape-bump", 1, [CAPE_BUMP])[0], (1.0, 1.0, 0.5))], mottle=(7.0, 0.40, (1.0, 1.0, 0.45)), specular=0.2, fade_bump=True),
        "metal": material("metal", (0.55, 0.37, 0.17), 0.34, metallic=1.0, bumps=[(180.0, 0.0004, None)], rough_noise=(90.0, 0.16, None), mottle=(60.0, 0.4, None)),
        "strap": material("strap", (0.075, 0.035, 0.015), 0.45, bumps=leather),
        "steel": material("steel", (0.60, 0.61, 0.62), 0.17, metallic=1.0, rough_noise=(60.0, 0.10, (4.0, 4.0, 0.12)), bumps=[(90.0, 0.00012, (6.0, 6.0, 0.15))], mottle=(16.0, 0.16, None)),
        "forged": material("forged", (0.34, 0.30, 0.25), 0.36, metallic=1.0, rough_noise=(80.0, 0.15, None), bumps=[(220.0, 0.0004, None)], mottle=(45.0, 0.4, None)),
        "grip": material("grip", (0.050, 0.023, 0.011), 0.46, bumps=leather, mottle=scuffs),
        "rock": material("rock", (1.0, 1.0, 1.0), 0.85, bumps=[(9.0, 0.035, None), (38.0, 0.010, None), (170.0, 0.0022, None)], mottle=(4.0, 0.6, (1.0, 1.0, 2.4)), specular=0.3),
        "range": material("range", (1.0, 1.0, 1.0), 0.95, bumps=[(0.09, 2.2, None), (0.45, 0.5, None)], specular=0.05),
    }


def hair_material():
    mat = bpy.data.materials.new("hair")
    mat.use_nodes = True
    mat.cycles.emission_sampling = "NONE"
    tree = mat.node_tree
    tree.nodes.clear()
    n = Nodes(tree)
    bsdf = n.new("ShaderNodeBsdfHairPrincipled")
    bsdf.model = "CHIANG"
    bsdf.parametrization = "MELANIN"
    bsdf.inputs["Melanin"].default_value = 0.62
    bsdf.inputs["Melanin Redness"].default_value = 0.46
    bsdf.inputs["Random Color"].default_value = 0.45
    bsdf.inputs["Roughness"].default_value = option("--hair-rough", 1, [HAIR_ROUGHNESS])[0]
    bsdf.inputs["Radial Roughness"].default_value = 0.30
    bsdf.inputs["Random Roughness"].default_value = 0.2
    bsdf.inputs["Coat"].default_value = 0.0
    haze(n, bsdf.outputs[0])
    return mat


def cut_at_surfaces(pos, radius, solids):
    """Ends a strand where a segment would enter a mesh. The simulation keeps hair out; this removes
    the few segments that still cross a fold between two of its samples. Returns the count."""
    bvhs = [(name, BVHTree.FromPolygons(p.tolist(), t.tolist())) for name, p, t in solids]
    strands, points = pos.shape[:2]
    cut = 0
    for s in range(strands):
        row = pos[s].tolist()
        for k in range(points - 1):
            a = Vector(row[k])
            step = Vector(row[k + 1]) - a
            length = step.length
            if length < 1e-6:
                continue
            step /= length
            # The first two segments leave the scalp, so they may touch the skin.
            if any(bvh.ray_cast(a, step, length)[0] is not None for name, bvh in bvhs if k >= 2 or name != "skin"):
                pos[s, k + 1:] = pos[s, k]
                radius[s, k:] = 0.0
                cut += 1
                break
    return cut


def add_hair(path, mat, solids):
    data = path.read_bytes()
    if data[:8] != b"HAIRBIN1":
        raise ValueError("not a HAIRBIN1 file")
    frames, strands, points, verts, indices = (int(v) for v in np.frombuffer(data, "<u4", 5, 8))
    at = 32
    radius = np.frombuffer(data, "<f4", strands * points, at)
    at += strands * points * 4 + verts * 16 + indices * 4
    at += (frames - 1) * (12 + strands * points * 3) * 4
    pos = np.frombuffer(data, "<f4", strands * points * 3, at + 48).reshape(-1, 3).copy()
    pos[:, 1] += SHOT["headY"]
    pos = pos.reshape(strands, points, 3)
    radius = radius.reshape(strands, points).copy()
    print(f"HAIR strands cut at a surface: {cut_at_surfaces(pos, radius, solids)} of {strands}")
    pos, radius = pos.reshape(-1, 3), radius.ravel()
    curves = bpy.data.hair_curves.new("hair")
    curves.add_curves([points] * strands)
    curves.position_data.foreach_set("vector", z_up(pos).astype(np.float32).ravel())
    attr = curves.attributes.get("radius") or curves.attributes.new("radius", "FLOAT", "POINT")
    attr.data.foreach_set("value", np.asarray(radius, dtype=np.float32))
    curves.materials.append(mat)
    obj = bpy.data.objects.new("hair", curves)
    bpy.context.collection.objects.link(obj)


def make_world():
    world = bpy.data.worlds.new("sky")
    bpy.context.scene.world = world
    world.use_nodes = True
    tree = world.node_tree
    tree.nodes.clear()
    n = Nodes(tree)
    direction = n.new("ShaderNodeTexCoord").outputs["Generated"]
    sep = n.new("ShaderNodeSeparateXYZ")
    n.link(direction, sep.inputs[0])
    height = sep.outputs["Z"]
    up = n.math("MAXIMUM", height, 0.0)
    base = n.mix(n.math("POWER", n.math("MINIMUM", n.math("MULTIPLY", up, 2.6), 1.0), 0.7), (0.66, 0.40, 0.33), (0.20, 0.23, 0.40))
    base = n.mix(n.math("POWER", n.math("MINIMUM", n.math("MULTIPLY", n.math("MAXIMUM", n.math("SUBTRACT", height, 0.3), 0.0), 1.8), 1.0), 0.8), base, (0.07, 0.11, 0.27))
    sun = n.new("ShaderNodeVectorMath", operation="DOT_PRODUCT")
    n.link(direction, sun.inputs[0])
    sun.inputs[1].default_value = vec(SUN_DIR)
    facing = n.math("MAXIMUM", sun.outputs["Value"], 0.0)
    near_horizon = n.math("SUBTRACT", 1.0, n.math("MINIMUM", n.math("MULTIPLY", up, 2.2), 1.0))
    glow = n.math("MULTIPLY", n.math("POWER", facing, 4.0), near_horizon)
    base = n.mix(glow, base, (1.55, 0.62, 0.18))
    # Long thin clouds lit from below.
    cloud = n.noise(direction, 2.6, 9.0, (1.0, 1.0, 7.5))
    cloud = n.math("MULTIPLY", n.math("SUBTRACT", cloud, 0.50), 5.0, clamp=True)
    band = n.math("MULTIPLY", n.math("MULTIPLY", n.math("SUBTRACT", height, 0.015), 14.0, clamp=True), n.math("MULTIPLY", n.math("SUBTRACT", 0.55, height), 3.0, clamp=True))
    lit = n.mix(n.math("POWER", facing, 2.0), (0.30, 0.20, 0.27), (1.55, 0.68, 0.30))
    base = n.mix(n.math("MULTIPLY", n.math("MULTIPLY", cloud, band), 0.85), base, lit)
    # The halo around the sun; the disc itself is the sun lamp.
    halo = n.math("ADD", n.math("MULTIPLY", n.math("POWER", facing, 220.0), 2.2), n.math("MULTIPLY", n.math("POWER", facing, 22.0), 0.5))
    add = n.new("ShaderNodeVectorMath", operation="SCALE")
    add.inputs[0].default_value = (1.0, 0.55, 0.22)
    n.link(halo, add.inputs["Scale"])
    total = n.new("ShaderNodeVectorMath", operation="ADD")
    n.link(base, total.inputs[0])
    n.link(add.outputs[0], total.inputs[1])
    # The horizon dissolves into the haze of the far ranges, and so does all below it.
    below = n.math("SUBTRACT", 1.0, n.math("MULTIPLY", n.math("ADD", height, 0.02), 22.0, clamp=True))
    colour = n.mix(below, total.outputs[0], haze_colour(n, direction))
    bg = n.new("ShaderNodeBackground")
    n.link(colour, bg.inputs["Color"])
    out = n.new("ShaderNodeOutputWorld")
    n.link(bg.outputs[0], out.inputs["Surface"])


def lamp(name, kind, direction, energy, colour, **props):
    light = bpy.data.lights.new(name, kind)
    light.energy = energy
    light.color = colour
    for key, value in props.items():
        setattr(light, key, value)
    obj = bpy.data.objects.new(name, light)
    bpy.context.collection.objects.link(obj)
    obj.rotation_euler = vec(direction).to_track_quat("Z", "Y").to_euler()
    return obj


def studio():
    """A gray wall and three soft lamps: no colour of the sunset on the skin."""
    world = bpy.data.worlds.new("studio")
    bpy.context.scene.world = world
    world.use_nodes = True
    background = world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (0.19, 0.19, 0.19, 1.0)
    for name, where, energy, size in (("key", (-1.3, 2.3, 1.5), 22.0, 0.8), ("fill", (1.6, 1.7, 1.3), 8.0, 1.4), ("rim", (0.9, 2.3, -1.4), 16.0, 0.5)):
        aim = Vector(where) - Vector((0.0, 1.66, 0.0))
        obj = lamp(name, "AREA", aim.normalized(), energy, (1.0, 1.0, 1.0), size=size)
        obj.location = vec(where)


def lights():
    sun = lamp("sun", "SUN", SUN_DIR, 7.5, (1.0, 0.56, 0.27), angle=math.radians(option("--sun-angle", 1, [SUN_ANGLE])[0]))
    if "--no-sun-shadow" in ARGS:
        sun.data.use_shadow = False
    # A big soft bounce from the front left, as a reflector on a set.
    for name, where, energy, size, colour in (
        ("bounce", (-2.3, 2.1, 2.6), 135.0, 2.2, (0.94, 0.92, 0.98)),
        ("kicker", (2.4, 0.5, 1.2), 12.0, 1.0, (1.0, 0.66, 0.42)),
    ):
        aim = Vector(where) - Vector((0.0, 1.2, 0.0))
        obj = lamp(name, "AREA", aim.normalized(), energy, colour, size=size)
        obj.location = vec(where)


def keep_hair_sharp(scene, share):
    """The denoiser removes single strands: where the hair covers a pixel, most of the result is the
    render before the denoiser."""
    view = scene.view_layers[0]
    view.use_pass_cryptomatte_object = True
    view.cycles.denoising_store_passes = True
    tree = bpy.data.node_groups.new("hair detail", "CompositorNodeTree")
    tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    scene.compositing_node_group = tree
    n = Nodes(tree)
    layers = n.new("CompositorNodeRLayers", scene=scene, layer=view.name)
    crypto = n.new("CompositorNodeCryptomatteV2", source="RENDER", scene=scene)
    crypto.layer_name = f"{view.name}.CryptoObject"
    crypto.matte_id = "hair"
    n.link(layers.outputs["Image"], crypto.inputs["Image"])
    mix = n.new("ShaderNodeMix", data_type="RGBA")
    n.link(n.math("MULTIPLY", n.math("MULTIPLY", crypto.outputs["Matte"], 2.5, clamp=True), share), mix.inputs["Factor"])
    n.link(layers.outputs["Image"], mix.inputs[6])
    n.link(layers.outputs["Noisy Image"], mix.inputs[7])
    out = n.new("NodeGroupOutput")
    n.link(mix.outputs[2], out.inputs["Image"])


def film_hair(film, mat):
    """The hair of the film: the same strands in every frame, none cut."""
    hair = film.hair()
    curves = bpy.data.hair_curves.new("hair")
    curves.add_curves([hair.points] * hair.strands)
    attr = curves.attributes.get("radius") or curves.attributes.new("radius", "FLOAT", "POINT")
    attr.data.foreach_set("value", np.asarray(hair.radius, dtype=np.float32))
    curves.attributes.new("velocity", "FLOAT_VECTOR", "POINT")
    curves.materials.append(mat)
    obj = bpy.data.objects.new("hair", curves)
    bpy.context.collection.objects.link(obj)
    return hair, obj


def speed(before, after, fps):
    """Metres per second from the frames on each side; Cycles makes the motion blur from it."""
    return ((after - before) * (fps / 2)).astype(np.float32)


def render_film(scene, camera, objects, mats, folder):
    film = Film(OUT)
    hair, hair_obj = film_hair(film, mats)
    strands = face.add_face_strands(OUT, Nodes, haze, z_up)
    fps = 24
    scene.render.fps = fps
    scene.render.use_motion_blur = True
    scene.render.motion_blur_shutter = 0.5
    scene.render.use_persistent_data = True
    first, last = (int(v) for v in option("--frames", 2, [0, film.frames - 1]))
    folder.mkdir(parents=True, exist_ok=True)
    offset = np.array((0.0, film.head_y, 0.0), dtype=np.float32)
    for frame in range(first, last + 1):
        final = folder / f"{frame:05d}.png"
        if final.exists():
            continue
        start = time.time()
        poses = [film.pose(frame + d) for d in (-1, 0, 1)]
        for name, obj in objects.items():
            if name not in poses[1][2]:
                continue
            before, here, after = (z_up(p[2][name]) for p in poses)
            obj.data.vertices.foreach_set("co", here.astype(np.float32).ravel())
            attr = obj.data.attributes.get("velocity") or obj.data.attributes.new("velocity", "FLOAT_VECTOR", "POINT")
            attr.data.foreach_set("vector", speed(before, after, fps).ravel())
            obj.data.update()
        for name, obj in strands.items():
            before, here, after = (z_up(p[2][name]) for p in poses)
            obj.data.position_data.foreach_set("vector", here.astype(np.float32).ravel())
            attr = obj.data.attributes.get("velocity") or obj.data.attributes.new("velocity", "FLOAT_VECTOR", "POINT")
            attr.data.foreach_set("vector", speed(before, after, fps).ravel())
            obj.data.update_tag()
        points = [z_up(hair.points_of(frame + d).reshape(-1, 3) + offset) for d in (-1, 0, 1)]
        hair_obj.data.position_data.foreach_set("vector", points[1].astype(np.float32).ravel())
        hair_obj.data.attributes["velocity"].data.foreach_set("vector", speed(points[0], points[2], fps).ravel())
        hair_obj.data.update_tag()
        fixed = option("--view", 7, None)
        for d, (eye, target, _parts) in zip((-1, 0, 1), poses):
            if fixed:
                eye, target = np.array(fixed[:3]), np.array(fixed[3:6])
            camera.location = vec(eye)
            camera.rotation_euler = (vec(target) - vec(eye)).to_track_quat("-Z", "Y").to_euler()
            camera.keyframe_insert("location", frame=frame + d)
            camera.keyframe_insert("rotation_euler", frame=frame + d)
        camera.data.dof.focus_distance = (vec(poses[1][0]) - vec((0.0, 1.35, 0.05))).length
        camera.data.dof.use_dof = not fixed
        scene.frame_set(frame)
        # A new noise pattern in each frame: a fixed one would stay on the lens.
        scene.cycles.seed = frame + int(option("--seed-offset", 1, [0])[0])
        partial = folder / f"{frame:05d}.partial.png"
        scene.render.filepath = str(partial)
        bpy.ops.render.render(write_still=True)
        os.replace(partial, final)
        memory = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024 / 1024
        print("RESULT " + json.dumps({"frame": frame, "seconds": round(time.time() - start, 1), "peak_ram_gb": round(memory, 2)}), flush=True)


def main():
    scene = bpy.context.scene
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    if "--studio" in ARGS:
        studio()
    else:
        make_world()
        lights()
    mats = materials()
    mats.update(face.materials(Nodes, haze))
    solids = []
    objects = {}
    for name, pos, nrm, col, idx in read_scene(OUT / "scene.bin"):
        if name in ("skin", "tunic", "cape", "hem", "strap", "metal"):
            solids.append((name, pos.copy(), idx.reshape(-1, 3).copy()))
        key = "rock" if name in ("rock", "cliff", "stones") else "range" if name.startswith("range") else "cape" if name == "hem" else name
        obj = make_mesh(name, pos, col, idx, mats[key])
        if name == "skin":
            obj.data.attributes["rest"].data.foreach_set("vector", z_up(nrm).astype(np.float32).ravel())
        # The far ranges and the rock are unlit in the studio: leave them out.
        if "--studio" in ARGS and key in ("range", "rock"):
            obj.hide_render = True
        if "--hide" in ARGS and name in ARGS[ARGS.index("--hide") + 1].split(","):
            obj.hide_render = True
        objects[name] = obj
        if name == "cape":
            # The weave follows the cloth: it is read at flat pattern coordinates, not in space.
            cols = SHOT["capeColumns"] + 1
            rows = len(pos) // cols
            j, i = np.mgrid[0:rows, 0:cols]
            flat = np.stack([i.ravel() * 2.5 / (cols - 1), j.ravel() * 1.22 / (rows - 1), np.zeros(len(pos))], axis=1)
            obj.data.attributes["rest"].data.foreach_set("vector", flat.astype(np.float32).ravel())
            # A heavy wool cape has thickness; it grows away from the body.
            mod = obj.modifiers.new("thickness", "SOLIDIFY")
            mod.thickness = 0.005
            mod.offset = 0.0
    filming = "--film" in ARGS
    if not filming:
        if "--no-hair" not in ARGS:
            add_hair(OUT / "hair.hairbin", hair_material(), solids)
        face.add_face_strands(OUT, Nodes, haze, z_up)

    view = option("--view", 7, None)
    eye, target, fov = (view[:3], view[3:6], view[6]) if view else (SHOT["eye"], SHOT["target"], SHOT["fovY"])
    data = bpy.data.cameras.new("cam")
    data.sensor_fit = "VERTICAL"
    data.angle_y = math.radians(fov)
    data.clip_start = 0.02
    data.clip_end = 8000.0
    camera = bpy.data.objects.new("cam", data)
    camera.location = vec(eye)
    camera.rotation_euler = (vec(target) - vec(eye)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(camera)
    scene.camera = camera
    if not view:
        data.dof.use_dof = True
        data.dof.focus_distance = (vec(eye) - vec((0.0, 1.35, 0.05))).length
        data.dof.aperture_fstop = 2.8

    scene.render.engine = "CYCLES"
    c = scene.cycles
    if "--cpu" not in ARGS:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "CUDA"
        prefs.get_devices()
        for dev in prefs.devices:
            dev.use = dev.type == "CUDA"
        if not any(d.use for d in prefs.devices):
            raise RuntimeError("no CUDA device")
        c.device = "GPU"
    size = option("--size", 2, [960, 540])
    scene.render.resolution_x, scene.render.resolution_y = int(size[0]), int(size[1])
    scene.render.threads_mode = "FIXED"
    scene.render.threads = int(option("--threads", 1, [3])[0])
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = option("--exposure", 1, [0.15])[0]
    # Hair needs samples, because its pixels skip most of the denoiser.
    c.samples = int(option("--samples", 1, [SAMPLES])[0])
    noise_goal = option("--adaptive", 1, [ADAPTIVE])[0]
    c.use_adaptive_sampling = noise_goal > 0
    if noise_goal > 0:
        # Samples go where the noise is: on the thin strands against the sun.
        c.adaptive_threshold = noise_goal
        c.adaptive_min_samples = 128
    c.max_bounces = 10
    c.diffuse_bounces = 4
    c.glossy_bounces = 6
    c.transparent_max_bounces = 24
    # Bright specks from long paths through hair are cut, not blurred.
    c.sample_clamp_indirect = option("--clamp", 1, [CLAMP])[0]
    c.sample_clamp_direct = option("--clamp-direct", 1, [CLAMP_DIRECT])[0]
    c.pixel_filter_type = "BLACKMAN_HARRIS"
    c.filter_width = 1.5
    c.use_denoising = True
    c.denoiser = "OPENIMAGEDENOISE"
    c.denoising_use_gpu = "--cpu" not in ARGS
    c.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    c.denoising_prefilter = "ACCURATE"
    if "--noisy" in ARGS:
        c.use_denoising = False
    crop = option("--crop", 4, None)
    if crop:
        # Pixels of the full frame, from its top left corner.
        width, height = scene.render.resolution_x, scene.render.resolution_y
        scene.render.use_border = scene.render.use_crop_to_border = True
        scene.render.border_min_x, scene.render.border_max_x = crop[0] / width, crop[2] / width
        scene.render.border_min_y, scene.render.border_max_y = 1 - crop[3] / height, 1 - crop[1] / height
    scene.cycles_curves.shape = "THICK"
    if c.use_denoising:
        keep_hair_sharp(scene, option("--hair-noise", 1, [HAIR_NOISE])[0])
    if filming:
        render_film(scene, camera, objects, hair_material(), Path(ARGS[0]))
        return
    scene.render.filepath = ARGS[0]
    built = time.time() - T0
    t = time.time()
    bpy.ops.render.render(write_still=True)
    print("RESULT " + json.dumps({"out": ARGS[0], "load_s": round(built, 1), "render_s": round(time.time() - t, 1), "size": [int(size[0]), int(size[1])], "samples": c.samples, "cpu": "--cpu" in ARGS}))


main()
