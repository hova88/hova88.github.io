"""Cover artwork for Vis. See README for the export and shooting commands."""

import os
from math import radians, sin

import bpy
from mathutils import Vector

from studio import (
    assemble,
    box,
    bump,
    camera,
    coord,
    light,
    material,
    mix,
    node,
    noise,
    paint,
    put,
    remap,
    render,
    scale,
    sky,
    wire,
)


def basalt():
    m = material("floor", (0.05, 0.05, 0.053), 0.09, 0.391, 0.01)
    uv = coord(m)
    n1 = noise(m, scale(m, uv, (0.91, 2.0, 1)), 0.52, 5, 0.67)
    grain = noise(m, uv, 78.0, 3)
    lake = remap(m, n1, 0.0, 1.0, 0.38, 0.61)
    c = mix(m, lake, (0.008, 0.009, 0.012), (0.041, 0.034, 0.027))
    c = mix(m, 0.32, c, grain, "MULTIPLY")
    wire(m, c, paint(m).inputs["Base Color"])
    wire(m, remap(m, n1, 0.109, 0.48, 0.32, 0.673), paint(m).inputs["Roughness"])
    b = bump(m, grain, 0.33, 0.0023)
    bump(m, n1, 0.173, 0.014, b)
    return m


def stone(v=1.0):
    m = material("Precast", (0.3, 0.3, 0.27), 0.0, 0.811)
    uv = coord(m)
    n = noise(m, scale(m, uv, (1.0, 1.0, 0.29)), 0.74, 8, 0.63)
    grain = noise(m, uv, 39.0, 3, 0.79)
    c = mix(
        m,
        remap(m, n, 0.0, 1.0, 0.296, 0.71),
        (0.112 * v, 0.108 * v, 0.104 * v),
        (0.346 * v, 0.326 * v, 0.3 * v),
    )
    wire(m, mix(m, 0.216, c, grain, "MULTIPLY"), paint(m).inputs["Base Color"])
    bump(m, grain, 0.52, 0.0063)
    return m


def haze(density):
    m = material("air", (0.25, 0.23, 0.2))
    densityNode = node(m, "VolumeScatter")
    densityNode.inputs["Color"].default_value = (0.975, 0.801, 0.623, 1.0)
    densityNode.inputs["Density"].default_value = density
    densityNode.inputs["Anisotropy"].default_value = 0.357
    m.node_tree.nodes.remove(paint(m))
    wire(m, densityNode.outputs[0], m.node_tree.nodes["Material Output"].inputs["Volume"])
    box((0, 51.3, 11), (140, 96, 25), m)


def build():
    sky((0.682, 0.799, 0.97), 0.0401)
    masonry = stone()
    dark = stone(0.236)
    dusk = stone(0.073)
    floor = basalt()
    box((0, 16, -0.153), (192, 175, 0.301), floor)
    # Oblique wall: see through the wedge along the ray of the sunset.
    box((-9.776, 6.0, 7.229), (19.0, 4, 23), dark, 0.028, ry=radians(19.5))
    box((-11.0, 2.0, 8.0), (8, 19, 16), dusk, 0.021)
    box((-3.27, 0, 7.0), (21, 14, 2.0), dark, 0.012)
    box((8.12, 16.8, 10.69), (31, 12, 10.2), dusk, 0.022, ry=radians(-12.4))
    box((23, 19, 12), (13, 24, 24), dusk, 0.025)
    sunfall = material("Veil", (1.0, 0.41, 0.139), emit=3.66)
    xyz = node(sunfall, "SeparateXYZ")
    wire(sunfall, coord(sunfall), xyz.inputs[0])
    vertical = remap(sunfall, xyz.outputs["Z"], 0.0, 1.0, -3.0, 16.0)
    horizontal = remap(sunfall, xyz.outputs["X"], 0.0, 1.0, -15.0, 28.0)
    color = mix(sunfall, vertical, (1.0, 0.406, 0.146), (0.258, 0.044, 0.009))
    color = mix(
        sunfall,
        horizontal,
        color,
        mix(sunfall, vertical, (1.0, 0.675, 0.365), (0.89, 0.216, 0.042)),
    )
    wire(sunfall, color, paint(sunfall).inputs["Emission Color"])
    box((5, 97, 18), (128, 3, 64), sunfall).visible_shadow = False
    from mathutils import noise

    verts, faces = [], []
    for j in range(116):
        for i in range(460):
            x = (i - 193) * 0.2
            y = j * 0.449 + 35.47
            co = Vector((x * 0.114, y * 0.135, 0.052))
            d = noise.ridged_multi_fractal(co, 1.05, 2.61, 6, 1.02, 1.887)
            top = (
                0.83 + 0.61 * sin(0.34 * x + 0.7 * sin(0.147 * y)) + 0.33 * sin(0.2 * y) + d * 1.21
            )
            top *= min(0.89, (y - 35.47) * 0.073)
            top *= 1.0 - 0.739 * abs(sin(0.254 * y))
            verts.append((x, y, top - 0.15))
            if i and j:
                k = len(verts) - 1
                faces.append([k - 461, k - 460, k, k - 1])
    geo = bpy.data.meshes.new("Terrain")
    geo.from_pydata(verts, [], faces)
    ridge = put(bpy.data.objects.new("Terrain", geo))
    ridge.data.materials.append(masonry)
    # Studio reflection cards cut into the architecture.
    aim = (1.704, 0, 0.612)
    key = (1.0, 0.356, 0.121)
    light((10.96, 18, 4.171), (0, 0, 0), key, 18.0, 1.85, kind="SUN")
    light((8.7, 3.4, 1.99), aim, (1.0, 0.441, 0.127), 318, 5.114, 1.04)
    light((3.174, -4.5, 5.3), aim, (0.717, 0.83, 1.0), 66, 0.443, 5.61)
    light((1.73, 1.9, 5.745), aim, (0.96, 0.993, 1.0), 248, 8.9, 0.895)
    light((-4.87, -2.128, 2.44), aim, (0.672, 0.777, 1.0), 84, 0.728, 3.97)
    light((-1.13, -7.0, 2.734), aim, (0.65, 0.8, 0.99), 28.0, 10.3, 0.211)
    light((8.47, -1.68, 4.565), aim, (0.832, 0.866, 0.943), 101, 3.774, 0.493)
    light((8.1, -3.2, 0.47), aim, (0.8, 0.92, 1.0), 12.0, 1.148, 0.99)
    # Fill the gorge. The foreground remains clear.
    haze(0.02163)
    assemble((1.86, 0, 0), float(os.getenv("YAW", "-49")))
    if os.getenv("PORTRAIT"):
        camera(
            (1.574, -19.85, 1.28), (1.575, 0, 2.64), float(os.getenv("LENS", "53.6")), 5.6, 19.94
        )
    else:
        camera((0, -20.1, 1.323), (0, 0, 1.324), 71.5, 5.6, 20.18)


if __name__ == "__main__":
    build()
    render()
