"""Measures the grain of the hair in rendered frames.

blender -b --factory-startup --python tools/flicker.py -- FRAMES_DIR OTHER_SEED_DIR FRAME [x0 y0 x1 y1]

Noise: one frame rendered with two seeds; their difference holds no motion. A new seed in each
frame turns this noise into flicker. Change: the second difference over three frames, which drops
steady movement. Values are 8 bit levels, in the given box of the image (from its top left).
"""
import sys
from pathlib import Path

import bpy
import numpy as np

ARGS = sys.argv[sys.argv.index("--") + 1:]
FRAMES, OTHER, AT = Path(ARGS[0]), Path(ARGS[1]), int(ARGS[2])
BOX = [int(v) for v in ARGS[3:7]] if len(ARGS) > 6 else None


def load(path):
    image = bpy.data.images.load(str(path))
    image.colorspace_settings.name = "Non-Color"
    w, h = image.size
    data = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(data)
    bpy.data.images.remove(image)
    rgb = data.reshape(h, w, 4)[::-1, :, :3] * 255.0
    return rgb @ np.array((0.2126, 0.7152, 0.0722), np.float32)


def masks(luma):
    """Golden strands (lit hair), dark hair, the sky and the cape, by boxes of the crop."""
    out = {}
    for name, (x0, y0, x1, y1) in REGIONS.items():
        m = np.zeros(luma.shape, bool)
        m[y0:y1, x0:x1] = True
        out[name] = m
    out["hair gold"] &= luma > 70
    return out


REGIONS = {
    "hair gold": (250, 170, 450, 300),
    "hair dark (crown)": (160, 90, 235, 125),
    "sky": (560, 20, 760, 100),
    "cape": (380, 380, 450, 480),
}
if BOX:
    REGIONS["box"] = tuple(BOX)

first = load(FRAMES / f"{AT:05d}.png")
second = load(OTHER / f"{AT:05d}.png")
found = masks(first)
for name, m in found.items():
    noise = float(np.sqrt(np.mean((first - second)[m] ** 2) / 2))
    print(f"FLICKER noise {name}: {noise:.2f} levels RMS over {int(m.sum())} pixels")

frames = sorted(int(p.stem) for p in FRAMES.glob("[0-9]*.png") if "partial" not in p.name)
series = [load(FRAMES / f"{f:05d}.png") for f in frames]
for name, m in found.items():
    print(f"FLICKER brightness {name}: {float(first[m].mean()):.1f}")
    if len(series) < 3:
        continue
    change = [float(np.sqrt(np.mean((series[k - 1] - 2 * series[k] + series[k + 1])[m] ** 2) / 6)) for k in range(1, len(series) - 1)]
    mean = [float(s[m].mean()) for s in series]
    steps = np.abs(np.diff(mean))
    print(f"FLICKER change {name}: {np.mean(change):.2f} levels RMS; mean brightness moves {steps.mean():.2f} per frame, at most {steps.max():.2f}")
