"""Cycles materials and geometry for the cover, in metres."""

import json
import math
import os
from math import radians

import bpy
import numpy as np
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
S.render.engine = "CYCLES"
S.cycles.samples = int(os.getenv("SAMPLES", "6"))
S.cycles.max_bounces = 5
S.cycles.diffuse_bounces = 2
S.cycles.glossy_bounces = 4
S.cycles.volume_bounces = 0
S.cycles.sample_clamp_indirect = 4.0
S.cycles.use_adaptive_sampling = False
S.cycles.use_denoising = False
try:
    S.cycles.denoiser = "OPENIMAGEDENOISE"
    S.cycles.use_denoising = True
    print("Using oidn")
except (TypeError, AttributeError, RuntimeError) as e:
    print("No denoiser", e)
S.render.resolution_percentage = 100
S.render.resolution_x = int(os.getenv("W", "964"))
S.render.resolution_y = int(os.getenv("H", "504"))
S.render.image_settings.file_format = "PNG"
S.render.image_settings.color_mode = "RGB"
S.render.image_settings.color_depth = "8"
S.render.filepath = os.getcwd() + "/" + os.getenv("NAME", "set") + ".png"
S.view_settings.view_transform = "AgX"
S.view_settings.look = "AgX - Medium High Contrast"
S.view_settings.exposure = float(os.getenv("EXPOSURE", "-.18"))
S.render.film_transparent = False
S.render.threads_mode = "FIXED"
S.render.threads = int(os.getenv("THREADS", "4"))


def sky(c=(0.62, 0.77, 1.0), intensity=0.32):
    world = bpy.data.worlds.new("Sky")
    S.world = world
    world.use_nodes = True
    b = world.node_tree.nodes["Background"]
    b.inputs[0].default_value = (*c, 1.0)
    b.inputs[1].default_value = intensity


def put(obj):
    S.collection.objects.link(obj)
    return obj


def look(o, t):
    o.rotation_euler = (Vector(t) - o.location).to_track_quat("-Z", "Y").to_euler()
    return o


def camera(at, focus, lens=55, fstop=None, distance=19.5):
    data = bpy.data.cameras.new("Lens")
    o = put(bpy.data.objects.new("Camera", data))
    o.location = at
    look(o, focus)
    data.lens = lens
    data.clip_start = 0.02
    data.clip_end = 1800
    if fstop:
        data.dof.use_dof = True
        data.dof.focus_distance = distance
        data.dof.aperture_fstop = fstop
        data.dof.aperture_blades = 9
    S.camera = o
    return o


def light(at, aim, color, power, w, h=None, kind="AREA", spread=180):
    data = bpy.data.lights.new("Source", kind)
    o = put(bpy.data.objects.new("Source", data))
    o.location = at
    look(o, aim)
    data.color = color
    data.energy = power
    if kind == "AREA":
        data.shape = "RECTANGLE"
        data.size = w
        data.size_y = h or w
        data.spread = math.radians(spread)
    elif kind == "SUN":
        data.angle = math.radians(w)
    return o


def box(p, dim, m, bevel=0, rz=0, rx=0, ry=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=p)
    o = bpy.context.object
    o.dimensions = dim
    o.data.materials.append(m)
    if bevel:
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        mod = o.modifiers.new("Milled edge", "BEVEL")
        mod.width = bevel
        mod.segments = 3
        mod.harden_normals = True
        o.modifiers.new("Face strength", "WEIGHTED_NORMAL")
    o.rotation_euler = (rx, ry, rz)
    return o


def material(name, c, metal=0.0, rough=0.5, coat=0.0, emit=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*c, 1.0)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    if coat:
        b.inputs["Coat Weight"].default_value = coat
        b.inputs["Coat Roughness"].default_value = 0.13
    if emit is not None:
        b.inputs["Emission Color"].default_value = (*c, 1.0)
        b.inputs["Emission Strength"].default_value = emit
    return m


def node(m, ty):
    return m.node_tree.nodes.new("ShaderNode" + ty)


def wire(m, a, b):
    m.node_tree.links.new(a, b)


def paint(m):
    p = m.node_tree.nodes["Principled BSDF"]
    return p


def noise(m, p, scale, detail=4, r=0.6, distortion=0.16):
    n = node(m, "TexNoise")
    if p is not None:
        wire(m, p, n.inputs["Vector"])
    n.inputs["Scale"].default_value = scale
    n.inputs["Detail"].default_value = detail
    n.inputs["Roughness"].default_value = r
    n.inputs["Distortion"].default_value = distortion
    return n.outputs["Fac"]


def remap(m, source, a, b, lo=0, hi=1):
    n = node(m, "MapRange")
    wire(m, source, n.inputs["Value"])
    for i, v in enumerate((lo, hi, a, b)):
        n.inputs[i + 1].default_value = v
    return n.outputs[0]


def mix(m, s, a, b, typ="MIX"):
    n = node(m, "MixRGB")
    n.blend_type = typ
    for i, x in enumerate((s, a, b)):
        if isinstance(x, (int, float)):
            n.inputs[i].default_value = x
        elif isinstance(x, tuple):
            n.inputs[i].default_value = (*x, 1.0)
        else:
            wire(m, x, n.inputs[i])
    return n.outputs[0]


def bump(m, p, strength, d, base=None):
    n = node(m, "Bump")
    wire(m, p, n.inputs["Height"])
    n.inputs["Strength"].default_value = strength
    n.inputs["Distance"].default_value = d
    if base:
        wire(m, base, n.inputs["Normal"])
    wire(m, n.outputs[0], paint(m).inputs["Normal"])
    return n.outputs[0]


def scale(m, p, vec):
    n = node(m, "VectorMath")
    n.operation = "MULTIPLY"
    wire(m, p, n.inputs[0])
    n.inputs[1].default_value = vec
    return n.outputs[0]


def coord(m):
    return node(m, "NewGeometry").outputs["Position"]


def carMaterials():
    table = {
        "body": ((0.284, 0.291, 0.303), 0.887, 0.253, 0.41),
        "glass": ((0.008, 0.012, 0.014), 0.39, 0.081, 0.29),
        "glassSide": ((0.006, 0.009, 0.011), 0.43, 0.117, 0.33),
        "seal": ((0.006, 0.006, 0.006), 0.28, 0.379),
        "lower": ((0.021, 0.022, 0.022), 0.63, 0.339),
        "well": ((0.004, 0.004, 0.004), 0.06, 0.902),
        "alloy": ((0.58, 0.57, 0.55), 0.965, 0.24),
        "rim": ((0.064, 0.063, 0.062), 0.87, 0.273),
        "rubber": ((0.015, 0.014, 0.013), 0.0, 0.731),
        "disc": ((0.134, 0.125, 0.1), 0.77, 0.584),
        "caliper": ((0.21, 0.061, 0.011), 0.49, 0.45),
        "lens": ((0.23, 0.27, 0.27), 0.865, 0.18, 0.84),
        "ruby": ((0.248, 0.002, 0.001), 0.24, 0.181, 0.75, 0.49),
        "diode": ((0.526, 0.774, 1.0), 0.0, 0.35, 0.0, 2.58),
        "day": ((0.685, 0.872, 1.0), 0.0, 0.2, 0.0, 15.1),
        "stop": ((1.0, 0.009, 0.0008), 0.03, 0.23, 0.25, 6.53),
        "redHot": ((1.0, 0.049, 0.015), 0.0, 0.301, 0.25, 14.42),
    }
    mats = {n: material(n, *values) for n, values in table.items()}
    for key in ["body", "rim", "rubber", "alloy"]:
        m = mats[key]
        noiseLayer = noise(
            m, node(m, "TexCoord").outputs["Object"], 1300 if key != "rubber" else 499, 1
        )
        bump(m, noiseLayer, 0.18 if key == "rubber" else 0.041, 0.00023)
    return mats


def assemble(position=(0, 0, 0), yaw=0):
    mats = carMaterials()
    root = put(bpy.data.objects.new("Exterior", None))
    data = np.fromfile("body.bin", np.float32)
    with open("body.json") as f:
        registry = json.load(f)
    for ast in registry:
        i, n = ast["offset"], ast["length"]
        name = ast["name"]
        geo = bpy.data.meshes.new(name)
        geo.vertices.add(n)
        geo.vertices.foreach_set("co", data[i : i + n * 3])
        geo.loops.add(n)
        geo.loops.foreach_set("vertex_index", np.arange(n, dtype=np.int32))
        geo.polygons.add(n // 3)
        geo.polygons.foreach_set("loop_start", np.arange(0, n, 3, dtype=np.int32))
        geo.polygons.foreach_set("use_smooth", np.ones(n // 3, dtype=np.bool_))
        geo.update(calc_edges=True)
        geo.normals_split_custom_set_from_vertices(
            data[i + n * 3 : i + n * 6].reshape((-1, 3)).tolist()
        )
        o = put(bpy.data.objects.new(name, geo))
        o.data.materials.append(mats[name])
        o.parent = root
    root.location = position
    root.rotation_euler = (0, 0, radians(yaw))
    return root


def render():
    bpy.ops.render.render(write_still=True)
