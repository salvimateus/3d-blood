"""The WebAssembly build of the simulator must give the same states as the native library.

Usage: .venv/bin/python tests/wasm_parity.py  (needs build/libadd.so and build/add.wasm, and Node)
"""

import os
import subprocess
import sys
import tempfile

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tools"))

import addsim  # noqa: E402

STEPS, COUNT = 90, 8

motions = addsim.Motions([("humanoid_walk", 1.0, ""), ("humanoid_spinkick", 1.0, "")])
envs = addsim.Envs(motions, COUNT, threads=1, seed=3)
envs.reset()
rng = np.random.default_rng(0)
start = envs.state.copy()
seeds = envs.rng.copy()
actions = (rng.standard_normal((STEPS, COUNT, addsim.NU)) * 0.15).astype(np.float32)
for t in range(STEPS):
    envs.step(actions[t])

with tempfile.TemporaryDirectory() as folder:
    for name, value in [("table", motions.table), ("clips", motions.clips), ("start", start), ("rng", seeds),
                        ("actions", actions), ("native", envs.state), ("obs", envs.obs)]:
        value.tofile(os.path.join(folder, name))
    wasm = os.path.join(addsim.ROOT, "build/add.wasm")
    script = os.path.join(addsim.ROOT, "tests/wasm_parity.mjs")
    subprocess.run(["node", script, wasm, folder, str(COUNT), str(STEPS)], check=True, timeout=120)
