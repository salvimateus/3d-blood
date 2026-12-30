"""Writes what a page embeds for a creature: the body table, the clips and their frames. CREATURE chooses the body."""

import base64
import json
import os

import numpy as np

import sim2d

out = os.path.join(sim2d.ROOT, sim2d.FOLDERS[sim2d.NAME], "build")
os.makedirs(out, exist_ok=True)
motions = sim2d.Motions()
text = lambda a: base64.b64encode(np.ascontiguousarray(a, np.float32).tobytes()).decode()
with open(os.path.join(out, "data.json"), "w") as handle:
    json.dump({"names": motions.names, "links": sim2d.BODY.names, "body": text(sim2d.TABLE), "clips": text(motions.clips),
               "frames": text(motions.frames)}, handle)
print("wrote", os.path.join(out, "data.json"))
