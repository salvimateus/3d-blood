"""Error against each renderer's own reference, and side-by-side images. Runs inside Blender:

blender -b --factory-startup --python tools/measure.py

Error: PSNR of the AgX-like display values, on five 192 px windows of the 1920x1080 frame.
Writes work/metrics.json and images/*.png from whatever renders exist.
"""
import json
import re
from pathlib import Path

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / "work"
IMAGES = ROOT / "images"
CROPS = json.loads((WORK / "crops.json").read_text())
SIZE = CROPS["size"]


def load(path):
    path = Path(path)
    if path.suffix == ".pfm":
        with path.open("rb") as f:
            assert f.readline().strip() == b"PF"
            w, h = map(int, f.readline().split())
            f.readline()
            return np.frombuffer(f.read(), "<f4").reshape(h, w, 3)[::-1].copy()
    img = bpy.data.images.load(str(path), check_existing=False)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(h, w, 4)[::-1, :, :3].copy()


def display(rgb):
    """A fixed curve for the metric: Reinhard and gamma, equal for both renderers."""
    rgb = np.clip(np.nan_to_num(rgb), 0, None)
    return (rgb / (1 + rgb)) ** (1 / 2.2)


def agx(rgb):
    """Blender's own AgX, so that both renderers get the same film curve in the images."""
    h, w, _ = rgb.shape
    img = bpy.data.images.new("t", w, h, alpha=True, float_buffer=True)
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.nan_to_num(rgb[::-1])
    img.pixels.foreach_set(rgba.ravel())
    scene = bpy.context.scene
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    tmp = str(WORK / "agx-tmp.png")
    img.save_render(tmp, scene=scene)
    bpy.data.images.remove(img)
    out = bpy.data.images.load(tmp, check_existing=False)
    out.colorspace_settings.name = "Non-Color"
    px = np.empty(w * h * 4, dtype=np.float32)
    out.pixels.foreach_get(px)
    bpy.data.images.remove(out)
    return px.reshape(h, w, 4)[::-1, :, :3].copy()


def save(display_rgb, path):
    h, w, _ = display_rgb.shape
    img = bpy.data.images.new("s", w, h, alpha=True)
    img.colorspace_settings.name = "Non-Color"
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = display_rgb[::-1]
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = str(path)
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def window(img, name):
    """The crop `name` of a full frame, or the image itself if it already is that crop."""
    if img.shape[:2] == (SIZE, SIZE):
        return img
    x, y = CROPS["crops"][name]
    return img[y:y + SIZE, x:x + SIZE]


def psnr(a, b):
    mse = float(np.mean((display(a) - display(b)) ** 2))
    return 99.0 if mse == 0 else round(-10 * np.log10(mse), 2)


def renders(folder, pattern):
    """{(kind, spp): {crop: image}} from full frames or crops."""
    found = {}
    for path in sorted(folder.glob(pattern)):
        stem = path.stem
        m = re.fullmatch(r"(exact|adaptive|clean)_(\d+)", stem)
        c = re.fullmatch(r"(hair|skin|cloth|metal|haze)_(clean)?(\d+)", stem)
        if m:
            full = load(path)
            found[(m[1], int(m[2]))] = {n: window(full, n) for n in CROPS["crops"]}
        elif c:
            found.setdefault(("clean" if c[2] else "exact", int(c[3])), {})[c[1]] = load(path)
        elif stem == "reference":
            full = load(path)
            found[("reference", 0)] = {n: window(full, n) for n in CROPS["crops"]}
    return found


def main():
    IMAGES.mkdir(exist_ok=True)
    sets = {
        "cycles": renders(WORK / "cycles", "*.exr"),
        "retina_cpu": renders(WORK / "retina", "*.pfm"),
        "retina_gpu": renders(WORK / "windows", "*.pfm"),
    }
    metrics = {}
    references = {}
    for name, found in sets.items():
        reference = found.get(("reference", 0))
        if reference is None and name == "retina_cpu":
            # The CPU runs have no reference render: the crop set with most samples takes its place.
            complete = [spp for kind, spp in found if kind == "exact" and len(found[(kind, spp)]) == len(CROPS["crops"])]
            if complete:
                reference = found[("exact", max(complete))]
        if reference is None:
            continue
        references[name] = reference
        rows = []
        for (kind, spp), crops in sorted(found.items()):
            if crops is reference or kind == "reference":
                continue
            rows.append({"kind": kind, "spp": spp, "psnr": {n: psnr(v, reference[n]) for n, v in crops.items() if n in reference}})
        metrics[name] = rows
    if "cycles" in references:
        for name, reference in references.items():
            if name != "cycles":
                metrics[f"{name}_reference_vs_cycles"] = {n: psnr(v, references["cycles"][n]) for n, v in reference.items()}
                metrics[f"{name}_mean_ratio_vs_cycles"] = {n: round(float(v.mean() / references["cycles"][n].mean()), 3) for n, v in reference.items()}
    (WORK / "metrics.json").write_text(json.dumps(metrics, indent=1))
    print(json.dumps(metrics))

    # Side by side: Cycles on the left, Retina on the right, crops enlarged 3 times.
    retina = references.get("retina_gpu") or references.get("retina_cpu")
    retina_set = sets["retina_gpu"] if "retina_gpu" in references else sets["retina_cpu"]
    columns = [c for c in (references.get("cycles"), retina) if c]
    if not columns:
        return
    for crop in CROPS["crops"]:
        for label, sources in (("reference", columns), ("64spp", [s.get(("exact", 64)) for s in (sets["cycles"], retina_set)]), ("64spp_denoised", [s.get(("clean", 64)) for s in (sets["cycles"], retina_set)])):
            tiles = [agx(s[crop]).repeat(3, 0).repeat(3, 1) for s in sources if s and crop in s]
            if tiles:
                gap = np.ones((SIZE * 3, 12, 3), dtype=np.float32)
                row = [tiles[0]]
                for t in tiles[1:]:
                    row += [gap, t]
                save(np.concatenate(row, axis=1), IMAGES / f"{crop}_{label}.png")
    for name, folder, stem in (("cycles", "cycles", "reference.exr"), ("retina_cpu", "retina", "full_32.pfm"), ("retina_cpu_clean", "retina", "full_clean32.pfm"), ("cycles_clean", "cycles", "clean_128.exr"),("retina_gpu", "windows", "reference.pfm")):
        path = WORK / folder / stem
        if path.exists():
            save(agx(load(path)), IMAGES / f"full_{name}.png")
    # The hair window through the ten frames, five to a row.
    for name, pattern in (("cycles", "cycles/seq_{}.exr"), ("retina_cpu", "retina/seq_{:02d}.pfm"), ("retina_gpu", "windows/seq_{}.pfm")):
        paths = [WORK / pattern.format(f) for f in range(10)]
        if all(p.exists() for p in paths):
            tiles = [agx(window(load(p), "hair")).repeat(2, 0).repeat(2, 1) for p in paths]
            rows = [np.concatenate(tiles[i:i + 5], axis=1) for i in (0, 5)]
            save(np.concatenate(rows, axis=0), IMAGES / f"sequence_{name}.png")
    (WORK / "agx-tmp.png").unlink(missing_ok=True)


main()
