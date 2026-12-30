"""One view transform and one metric for the two renderers. Runs inside Blender:

blender -b --factory-startup --python tools/convert.py -- png IN... (writes IN.png with AgX)
blender -b --factory-startup --python tools/convert.py -- npy IN... (writes IN.npy, linear RGB, top row first)
IN is .exr (Cycles) or .pfm (Retina).
"""
import sys
from pathlib import Path

import bpy
import numpy as np


def load(path):
    path = Path(path)
    if path.suffix == ".pfm":
        with path.open("rb") as f:
            assert f.readline().strip() == b"PF"
            w, h = map(int, f.readline().split())
            f.readline()
            data = np.frombuffer(f.read(), "<f4").reshape(h, w, 3)
        return data[::-1].copy()
    img = bpy.data.images.load(str(path), check_existing=False)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(h, w, 4)[::-1, :, :3].copy()


def save_png(rgb, path):
    h, w, _ = rgb.shape
    img = bpy.data.images.new("out", w, h, alpha=True, float_buffer=True)
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.nan_to_num(rgb[::-1])
    img.pixels.foreach_set(rgba.ravel())
    scene = bpy.context.scene
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    img.save_render(str(path), scene=scene)
    bpy.data.images.remove(img)


def main():
    args = sys.argv[sys.argv.index("--") + 1:]
    mode, files = args[0], args[1:]
    for name in files:
        rgb = load(name)
        out = Path(name).with_suffix("." + mode)
        if mode == "npy":
            np.save(out, rgb)
        else:
            save_png(rgb, out)
        print("wrote", out)


main()
