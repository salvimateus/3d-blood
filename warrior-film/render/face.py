"""Materials of the face: skin, eyes and the strands of brows, lashes and down. Used by scene.py."""
import math

import bpy
import numpy as np


def new_material(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.cycles.emission_sampling = "NONE"
    mat.node_tree.nodes.clear()
    return mat


def skin(Nodes, haze):
    mat = new_material("skin")
    n = Nodes(mat.node_tree)
    bsdf = n.new("ShaderNodeBsdfPrincipled")
    rest = n.attribute("rest", "Vector")
    bsdf.subsurface_method = "RANDOM_WALK_SKIN"
    bsdf.inputs["Subsurface Weight"].default_value = 1.0
    bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.42, 0.22)
    bsdf.inputs["Subsurface Scale"].default_value = 0.0026
    bsdf.inputs["Subsurface IOR"].default_value = 1.4
    bsdf.inputs["IOR"].default_value = 1.45
    colour = freckles(n, rest, n.attribute("colour"))
    # The roughness map of the mesh, broken up at the scale of the pores.
    rough = n.math("ADD", n.attribute("gloss", "Fac"), n.math("MULTIPLY", n.math("SUBTRACT", n.noise(rest, 900.0, 2.0), 0.5), 0.22))
    n.link(rough, bsdf.inputs["Roughness"])

    normal = None

    def bump(height, distance):
        nonlocal normal
        node = n.new("ShaderNodeBump")
        node.inputs["Strength"].default_value = 1.0
        node.inputs["Distance"].default_value = distance
        n.link(height, node.inputs["Height"])
        if normal:
            n.link(normal, node.inputs["Normal"])
        normal = node.outputs["Normal"]

    def pores(scale):
        cells = n.new("ShaderNodeTexVoronoi", feature="F1")
        n.link(rest, cells.inputs["Vector"])
        cells.inputs["Scale"].default_value = scale
        # A small pit in the middle of each cell.
        pit = n.new("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
        n.link(cells.outputs["Distance"], pit.inputs["Value"])
        pit.inputs["From Min"].default_value = 0.08
        pit.inputs["From Max"].default_value = 0.42
        return pit.outputs["Result"]

    wide = pores(1050.0)
    # The pores also hold a little shade, so that soft light still shows them.
    shade = n.new("ShaderNodeVectorMath", operation="SCALE")
    n.link(colour, shade.inputs[0])
    n.link(n.math("MULTIPLY_ADD", wide, 0.06), shade.inputs["Scale"])
    shade.inputs["Scale"].links[0].from_node.inputs[2].default_value = 0.955
    n.link(shade.outputs[0], bsdf.inputs["Base Color"])
    bump(wide, 0.00014)
    bump(pores(2400.0), 0.000040)
    # The net of fine lines between the pores, and soft unevenness.
    bump(n.noise(rest, 1500.0, 3.0, (1.0, 1.0, 2.2)), 0.00019)
    bump(n.noise(rest, 260.0, 3.0), 0.00022)
    n.link(normal, bsdf.inputs["Normal"])
    haze(n, bsdf.outputs[0])
    return mat


def surface(Nodes, haze, name, roughness, specular=0.5, sss=None):
    """A material that takes its colour from the vertices."""
    mat = new_material(name)
    n = Nodes(mat.node_tree)
    bsdf = n.new("ShaderNodeBsdfPrincipled")
    n.link(n.attribute("colour"), bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Specular IOR Level"].default_value = specular
    if sss:
        bsdf.subsurface_method = "RANDOM_WALK"
        bsdf.inputs["Subsurface Weight"].default_value = 1.0
        bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.45, 0.3)
        bsdf.inputs["Subsurface Scale"].default_value = sss
    haze(n, bsdf.outputs[0])
    return mat


def clear(Nodes, haze, name, ior, roughness):
    """Glass that lets light through for shadows, or the iris would sit in the dark."""
    mat = new_material(name)
    n = Nodes(mat.node_tree)
    glass = n.new("ShaderNodeBsdfGlass")
    glass.inputs["IOR"].default_value = ior
    glass.inputs["Roughness"].default_value = roughness
    through = n.new("ShaderNodeBsdfTransparent")
    path = n.new("ShaderNodeLightPath")
    mix = n.new("ShaderNodeMixShader")
    n.link(n.math("MAXIMUM", path.outputs["Is Shadow Ray"], path.outputs["Is Diffuse Ray"]), mix.inputs[0])
    n.link(glass.outputs[0], mix.inputs[1])
    n.link(through.outputs[0], mix.inputs[2])
    haze(n, mix.outputs[0])
    return mat


def materials(Nodes, haze):
    return {
        "skin": skin(Nodes, haze),
        "sclera": surface(Nodes, haze, "sclera", 0.22, 0.25, sss=0.0016),
        "iris": surface(Nodes, haze, "iris", 0.55, 0.15),
        "cornea": clear(Nodes, haze, "cornea", 1.376, 0.0),
        "wet": clear(Nodes, haze, "wet", 1.34, 0.03),
        # Open sheets: no subsurface scattering, which needs a closed volume.
        "caruncle": surface(Nodes, haze, "caruncle", 0.24, 0.35),
    }


def strand_material(Nodes, haze, name, melanin, redness, roughness):
    mat = new_material(name)
    n = Nodes(mat.node_tree)
    bsdf = n.new("ShaderNodeBsdfHairPrincipled")
    bsdf.model = "CHIANG"
    bsdf.parametrization = "MELANIN"
    bsdf.inputs["Melanin"].default_value = melanin
    bsdf.inputs["Melanin Redness"].default_value = redness
    bsdf.inputs["Random Color"].default_value = 0.3
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Radial Roughness"].default_value = 0.4
    bsdf.inputs["Coat"].default_value = 0.0
    haze(n, bsdf.outputs[0])
    return mat


def add_face_strands(folder, Nodes, haze, z_up):
    """Brows and lashes, the lighter tail of the brows, and the down; by their name in the pose."""
    groups = {"brows": ("face", 0.86, 0.35, 0.40), "tail": ("tail", 0.62, 0.45, 0.42), "down": ("down", 0.30, 0.5, 0.35)}
    return {name: add_strands(folder / f"{stem}.hairbin", strand_material(Nodes, haze, name, *look), z_up)
            for name, (stem, *look) in groups.items()}


def freckles(n, rest, base):
    """Round soft spots of random size, denser on the cheeks and the nose, in patches."""
    cells = n.new("ShaderNodeTexVoronoi", feature="F1")
    n.link(rest, cells.inputs["Vector"])
    cells.inputs["Scale"].default_value = 430.0
    pick = n.new("ShaderNodeSeparateColor")
    n.link(cells.outputs["Color"], pick.inputs[0])
    size = n.math("MULTIPLY_ADD", n.math("POWER", pick.outputs[0], 2.0), 0.34)
    size.node.inputs[2].default_value = 0.20
    spot = n.new("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
    n.link(cells.outputs["Distance"], spot.inputs["Value"])
    n.link(size, spot.inputs["From Min"])
    n.link(n.math("MULTIPLY", size, 0.35), spot.inputs["From Max"])
    # Where they grow: rest is the pose at second 0, z up, the eyes at 1.665.
    split = n.new("ShaderNodeSeparateXYZ")
    n.link(rest, split.inputs[0])
    across = n.math("ABSOLUTE", split.outputs[0])
    up = n.math("SUBTRACT", split.outputs[2], 1.665)

    def patch(x, y, cx, cy, rx, ry):
        u = n.math("POWER", n.math("DIVIDE", n.math("SUBTRACT", x, cx), rx), 2.0)
        v = n.math("POWER", n.math("DIVIDE", n.math("SUBTRACT", y, cy), ry), 2.0)
        return n.math("EXPONENT", n.math("MULTIPLY", n.math("ADD", u, v), -1.0))

    where = n.math("MAXIMUM", patch(across, up, 0.030, -0.022, 0.024, 0.017), patch(across, up, 0.0, -0.024, 0.014, 0.020))
    clumps = n.math("MULTIPLY", n.math("SUBTRACT", n.noise(rest, 120.0, 2.0), 0.38), 3.2, clamp=True)
    density = n.math("MULTIPLY", n.math("MULTIPLY", where, clumps), 0.80)
    present = n.math("LESS_THAN", pick.outputs[1], density)
    strength = n.math("MULTIPLY_ADD", pick.outputs[2], 0.28)
    strength.node.inputs[2].default_value = 0.42
    amount = n.math("MULTIPLY", n.math("MULTIPLY", spot.outputs["Result"], present), strength)
    # A warm brown close to the skin.
    brown = n.new("ShaderNodeVectorMath", operation="MULTIPLY")
    n.link(base, brown.inputs[0])
    brown.inputs[1].default_value = (0.72, 0.56, 0.45)
    return n.mix(amount, base, brown.outputs[0])


def add_strands(path, mat, z_up):
    """A one frame .hairbin in world space (+y up)."""
    data = path.read_bytes()
    if data[:8] != b"HAIRBIN1":
        raise ValueError("not a HAIRBIN1 file")
    _frames, strands, points = (int(v) for v in np.frombuffer(data, "<u4", 3, 8))
    radius = np.frombuffer(data, "<f4", strands * points, 32)
    pos = np.frombuffer(data, "<f4", strands * points * 3, 32 + strands * points * 4 + 48).reshape(-1, 3)
    curves = bpy.data.hair_curves.new(path.stem)
    curves.add_curves([points] * strands)
    curves.position_data.foreach_set("vector", z_up(pos).astype(np.float32).ravel())
    attr = curves.attributes.get("radius") or curves.attributes.new("radius", "FLOAT", "POINT")
    attr.data.foreach_set("value", np.asarray(radius, dtype=np.float32))
    curves.materials.append(mat)
    obj = bpy.data.objects.new(path.stem, curves)
    bpy.context.collection.objects.link(obj)
    return obj
