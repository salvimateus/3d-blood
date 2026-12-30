"""Writes the files that the page embeds: the policy weights and the clips, in the layout of sim/src/policy.blood.

Usage: python tools/export_policy.py --model output/walk/model.pt --clips humanoid_walk --roles walk=humanoid_walk
It also writes test observations with the PyTorch actions, for tests/policy_parity.mjs.
"""

import argparse
import json
import os

import numpy as np
import torch

import addsim
from train import Networks, Normalizer, parse_clips

ROLES = ["idle", "walk", "run", "jump", "crouch", "punch", "kick"]
SKILLS = ROLES[3:] + ["getup"]

parser = argparse.ArgumentParser()
parser.add_argument("--model", required=True)
parser.add_argument("--clips", required=True, help="name[:weight[:flags]],... in the order of the training")
parser.add_argument("--roles", required=True, help="role=clip,... with the roles " + ", ".join(ROLES))
parser.add_argument("--out", default=os.path.join(addsim.ROOT, "build/game"))
parser.add_argument("--notice", default="", help="pt-BR line for a test build; the page then names only what works")
parser.add_argument("--progress", default="", help="pt-BR line in a corner, for a work-in-progress page")
parser.add_argument("--run-model", default="", help="checkpoint of the policy that drives the run")
parser.add_argument("--gait", default="corre", help="pt-BR verb of the run control: corre or trota")
parser.add_argument("--skill", action="append", default=[], help="name=checkpoint of a skill policy: " + ", ".join(SKILLS))
args = parser.parse_args()
os.makedirs(args.out, exist_ok=True)

torch.set_num_threads(4)
a_mean = 0.5 * (addsim.ACTION_HIGH + addsim.ACTION_LOW)
a_std = 0.5 * (addsim.ACTION_HIGH - addsim.ACTION_LOW)


def export(model, name):
    """Writes the weights of one policy and returns its checkpoint and how to run it in PyTorch."""
    state = torch.load(model, map_location="cpu", weights_only=True)
    net = Networks(addsim.OBS, addsim.NU, addsim.DISC)
    net.load_state_dict(state["net"])
    norm = Normalizer(addsim.OBS, "cpu")
    norm.load({k: (v.cpu() if torch.is_tensor(v) else v) for k, v in state["obs_norm"].items()})
    parts = [norm.mean.numpy(), norm.std.numpy()]
    for layer in [m for m in net.actor if isinstance(m, torch.nn.Linear)]:
        parts += [layer.weight.detach().numpy().reshape(-1), layer.bias.detach().numpy()]
    parts += [a_mean, a_std]
    np.concatenate(parts).astype(np.float32).tofile(os.path.join(args.out, name))

    def act(obs):
        with torch.no_grad():
            return (net.actor(norm(torch.from_numpy(obs))).numpy() * a_std + a_mean).astype(np.float32)

    return state, act


state, act = export(args.model, "policy.bin")
run_path = os.path.join(args.out, "policy_run.bin")
run_state, run_act = export(args.run_model, "policy_run.bin") if args.run_model else (None, None)
if not args.run_model and os.path.exists(run_path):
    os.remove(run_path)

skills = dict(pair.split("=", 1) for pair in args.skill)
for name in SKILLS:
    path = os.path.join(args.out, f"policy_{name}.bin")
    if name not in skills and os.path.exists(path):
        os.remove(path)
acts = {name: export(model, f"policy_{name}.bin")[1] for name, model in skills.items()}

clips = parse_clips(args.clips)
motions = addsim.Motions(clips)
motions.raw.astype(np.float32).tofile(os.path.join(args.out, "frames.bin"))
motions.clips.astype(np.float32).tofile(os.path.join(args.out, "clips.bin"))
names = [name for name, _, _ in clips]
chosen = dict(pair.split("=") for pair in args.roles.split(","))
roles = [names.index(chosen[r]) if r in chosen else 255 for r in ROLES]

# Test vectors: observations that the policy meets, and its actions in PyTorch.
envs = addsim.Envs(motions, 64, threads=4, seed=11)
envs.reset()
samples, actions, run_actions = [], [], []
for step in range(40):
    obs = envs.obs.copy()
    action = act(obs)
    if step % 5 == 0:
        samples.append(obs)
        actions.append(action)
        if run_act:
            run_actions.append(run_act(obs))
    done = envs.step(action)
    envs.reset(done)
for name, skill_act in acts.items():
    np.concatenate([skill_act(obs) for obs in samples]).astype(np.float32).tofile(os.path.join(args.out, f"test_actions_{name}.bin"))
if run_act:
    np.concatenate(run_actions).astype(np.float32).tofile(os.path.join(args.out, "test_actions_run.bin"))
np.concatenate(samples).astype(np.float32).tofile(os.path.join(args.out, "test_obs.bin"))
np.concatenate(actions).astype(np.float32).tofile(os.path.join(args.out, "test_actions.bin"))

meta = {"notice": args.notice, "progress": args.progress, "roles": roles, "clips": names, "iteration": state["iteration"], "samples": state["samples"],
        "model": os.path.relpath(args.model, addsim.ROOT),
        "gait": args.gait, "skills": sorted(skills), "runner": os.path.relpath(args.run_model, addsim.ROOT) if args.run_model else ""}
with open(os.path.join(args.out, "meta.json"), "w") as handle:
    json.dump(meta, handle)
print(meta)
