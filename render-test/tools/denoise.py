"""Denoises Retina CPU renders with Open Image Denoise, as Retina does on the GPU. Runs inside Blender:

blender -b --factory-startup --python tools/denoise.py
Retina cannot share memory between the CPU Vulkan driver and OIDN, so the planes go through files.
"""
import re
import subprocess
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / "work/retina"
OIDN = ROOT / "third_party/oidn/bin/oidnDenoise"


def write_pfm(path, rgb):
    h, w, _ = rgb.shape
    with path.open("wb") as f:
        f.write(f"PF\n{w} {h}\n-1.0\n".encode())
        f.write(rgb[::-1].astype("<f4").tobytes())


def run(*args):
    subprocess.run([str(OIDN), "--device", "cpu", *map(str, args)], check=True, stdout=subprocess.DEVNULL)


for aux in sorted(WORK.glob("*.aux")):
    m = re.fullmatch(r"(hair|skin|cloth|metal|haze|full)_(\d+)", aux.stem)
    if not m or int(m[2]) > 512:
        continue
    with aux.with_suffix(".pfm").open("rb") as f:
        f.readline()
        w, h = map(int, f.readline().split())
    colour, albedo, normal = np.fromfile(aux, "<f4").reshape(3, h, w, 3)
    c, a, n = (WORK / f"tmp_{k}.pfm" for k in ("colour", "albedo", "normal"))
    write_pfm(c, colour)
    write_pfm(a, albedo)
    write_pfm(n, normal)
    ca, cn = WORK / "tmp_clean_albedo.pfm", WORK / "tmp_clean_normal.pfm"
    run("--alb", a, "-o", ca)
    run("--nrm", n, "-o", cn)
    run("--hdr", c, "--alb", ca, "--nrm", cn, "--clean_aux", "-o", WORK / f"{m[1]}_clean{m[2]}.pfm")
    for tmp in (c, a, n, ca, cn):
        tmp.unlink()
    print("denoised", aux.stem)
