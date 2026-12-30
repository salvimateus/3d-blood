"""Counts strands that jump: a point that leaves its path for one frame, on every frame.

blender -b -t 1 --factory-startup --python tools/check_pops.py -- FILM_DIR
"""
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "render"))
from film_data import Film, Hair  # noqa: E402

# A film folder, or one .hairbin file.
target = Path(sys.argv[sys.argv.index("--") + 1])
hair = Hair(target) if target.is_file() else Film(target).hair()
worst = []
totals = {0.03: 0, 0.06: 0}
for frame in range(1, hair.frames - 1):
    before, here, after = (np.array(hair.points_of(frame + d), dtype=np.float32) for d in (-1, 0, 1))
    # Distance from the middle of the neighbour frames: large only for a jump and back, or a kink in time.
    jerk = np.linalg.norm(here - (before + after) * 0.5, axis=2).max(axis=1)
    for limit in totals:
        totals[limit] += int((jerk > limit).sum())
    worst.append((int((jerk > 0.06).sum()), frame, float(jerk.max())))
for limit, count in totals.items():
    print(f"POPS strands over {limit * 1000:.0f} mm: {count / (hair.frames - 2):.1f} per frame of {hair.strands}")
worst.sort(reverse=True)
print(f"POPS worst frame: {worst[0][1]} with {worst[0][0]} strands over 60 mm")
print(f"POPS largest: {max(w[2] for w in worst) * 1000:.0f} mm")
