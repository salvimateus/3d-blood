"""Writes what a page embeds for a creature: the body table, the clips and their frames. CREATURE chooses the body."""

import base64
import json
import os
import sys

import numpy as np

import sim2d

out = os.path.join(sim2d.ROOT, sim2d.FOLDERS[sim2d.NAME], "build")
os.makedirs(out, exist_ok=True)
motions = sim2d.Motions()
text = lambda a: base64.b64encode(np.ascontiguousarray(a, np.float32).tobytes()).decode()
def weights(path):
    """The weights of a checkpoint as sim/src/policy.blood reads them."""
    import torch

    state = torch.load(path, map_location="cpu", weights_only=True)
    parts = [state["obs_norm"]["mean"].numpy(), state["obs_norm"]["std"].numpy()]
    for name in ("actor.0", "actor.2", "actor.4"):
        parts += [state["net"][name + ".weight"].numpy().reshape(-1), state["net"][name + ".bias"].numpy()]
    parts += [0.5 * (sim2d.ACTION_HIGH + sim2d.ACTION_LOW), 0.5 * (sim2d.ACTION_HIGH - sim2d.ACTION_LOW)]
    print("policy of", state["samples"], "samples:", path)
    return text(np.concatenate([np.asarray(p, np.float32) for p in parts]))


# The movement policy, then clip=checkpoint for each skill.
policy = weights(sys.argv[1]) if len(sys.argv) > 1 else ""
skills = {motions.names.index(name): weights(path) for name, path in (a.split("=", 1) for a in sys.argv[2:])}
with open(os.path.join(out, "data.json"), "w") as handle:
    json.dump({"names": motions.names, "links": sim2d.BODY.names, "body": text(sim2d.TABLE), "clips": text(motions.clips),
               "frames": text(motions.frames), "policy": policy, "skills": skills}, handle)
print("wrote", os.path.join(out, "data.json"))
