"""Runs the pretrained ADD spinkick policy in Newton and records the reference for the Blood simulator.

Usage, from third_party/MimicKit: python ../../tools/newton_ref.py ../../build/ref
"""

import json
import os
import sys
import time

sys.path.insert(0, os.path.join(os.getcwd(), "mimickit"))

import numpy as np
import torch

import envs.env_builder as env_builder
import learning.agent_builder as agent_builder
import learning.base_agent as base_agent
import util.mp_util as mp_util

OUT = os.path.abspath(sys.argv[1])
DEVICE = "cuda:0"
ENVS = 16
STEPS = 300


def main():
    os.makedirs(OUT, exist_ok=True)
    mp_util.init(0, 1, DEVICE, 29600)
    torch.manual_seed(1)

    env = env_builder.build_env("data/envs/add_humanoid_env.yaml", "data/engines/newton_engine.yaml",
                                ENVS, DEVICE, visualize=False)
    agent = agent_builder.build_agent("data/agents/add_humanoid_agent.yaml", env, DEVICE)
    agent.load("data/models/add_humanoid_spinkick_model.pt")
    agent.eval()
    agent.set_mode(base_agent.AgentMode.TEST)

    engine = env._engine
    solver = engine._solver
    import mujoco
    mujoco.mj_saveModel(solver.mj_model, os.path.join(OUT, "model.mjb"), None)
    try:
        mujoco.mj_saveLastXML(os.path.join(OUT, "model.xml"), solver.mj_model)
    except Exception as error:
        print("no XML:", error)
    model = solver.mj_model
    info = {
        "timestep": engine.get_sim_timestep(),
        "integrator": int(model.opt.integrator),
        "cone": int(model.opt.cone),
        "impratio": float(model.opt.impratio),
        "iterations": int(model.opt.iterations),
        "nq": model.nq, "nv": model.nv, "nu": model.nu,
        "mass": [float(m) for m in model.body_mass],
        "ipos": model.body_ipos.tolist(),
        "inertia": model.body_inertia.tolist(),
        "iquat": model.body_iquat.tolist(),
        "body_names": [mujoco.mj_id2name(model, mujoco.mjtObj.mjOBJ_BODY, i) for i in range(model.nbody)],
        "dof_armature": model.dof_armature.tolist(),
        "dof_damping": model.dof_damping.tolist(),
        "jnt_stiffness": model.jnt_stiffness.tolist(),
        "jnt_type": model.jnt_type.tolist(),
        "jnt_range": model.jnt_range.tolist(),
        "jnt_limited": model.jnt_limited.tolist(),
        "jnt_solref": model.jnt_solref.tolist(),
        "jnt_solimp": model.jnt_solimp.tolist(),
        "geom_type": model.geom_type.tolist(),
        "geom_bodyid": model.geom_bodyid.tolist(),
        "geom_size": model.geom_size.tolist(),
        "geom_pos": model.geom_pos.tolist(),
        "geom_quat": model.geom_quat.tolist(),
        "geom_friction": model.geom_friction.tolist(),
        "geom_solref": model.geom_solref.tolist(),
        "geom_solimp": model.geom_solimp.tolist(),
        "geom_contype": model.geom_contype.tolist(),
        "geom_conaffinity": model.geom_conaffinity.tolist(),
        "nexclude": model.nexclude,
        "exclude_signature": model.exclude_signature.tolist(),
        "actuator_trnid": model.actuator_trnid.tolist(),
        "actuator_gear": model.actuator_gear.tolist(),
        "actuator_gainprm": model.actuator_gainprm[:, :3].tolist(),
        "actuator_biasprm": model.actuator_biasprm[:, :3].tolist(),
        "actuator_forcerange": model.actuator_forcerange.tolist(),
        "actuator_forcelimited": model.actuator_forcelimited.tolist(),
        "jnt_actfrcrange": model.jnt_actfrcrange.tolist(),
        "action_low": env.get_action_space().low.tolist(),
        "action_high": env.get_action_space().high.tolist(),
        "collision_pairs": engine._sim_model.shape_contact_pairs.numpy().tolist(),
    }
    with open(os.path.join(OUT, "model.json"), "w") as f:
        json.dump(info, f)

    record = {k: [] for k in ["qpos", "qvel", "obs", "action", "done", "disc_obs", "disc_obs_demo", "reward", "time"]}
    lengths = []
    errors = []
    obs, extra = env.reset()
    offsets = env._motion_time_offsets.cpu().numpy().copy()
    start = time.time()
    with torch.no_grad():
        for _ in range(STEPS):
            state = engine._sim_state.raw_state
            record["qpos"].append(state.joint_q.numpy().reshape(ENVS, -1).copy())
            record["qvel"].append(state.joint_qd.numpy().reshape(ENVS, -1).copy())
            record["obs"].append(obs.cpu().numpy().copy())
            record["time"].append(env._get_motion_times().cpu().numpy().copy())
            record["disc_obs"].append(extra["disc_obs"].cpu().numpy().copy())
            record["disc_obs_demo"].append(extra["disc_obs_demo"].cpu().numpy().copy())
            action, _ = agent._decide_action(obs, extra)
            record["action"].append(action.cpu().numpy().copy())
            obs, reward, done, extra = env.step(action)
            record["done"].append(done.cpu().numpy().copy())
            record["reward"].append(reward.cpu().numpy().copy())
            ids = torch.nonzero(done != 0).flatten()
            if len(ids) > 0:
                for i in ids.tolist():
                    lengths.append((int(done[i]), float(env._time_buf[i])))
                obs, extra = env.reset(ids)

    elapsed = time.time() - start
    diag = env.record_diagnostics()
    np.savez_compressed(os.path.join(OUT, "rollout.npz"), offsets=offsets,
                        **{k: np.stack(v) for k, v in record.items()})
    summary = {"episodes": len(lengths), "flags_and_lengths": lengths, "seconds": elapsed,
               "diagnostics": {k: float(v) for k, v in diag.items()}}
    with open(os.path.join(OUT, "summary.json"), "w") as f:
        json.dump(summary, f)
    fails = sum(1 for flag, _ in lengths if flag == 1)
    print(f"episodes={len(lengths)} fails={fails} seconds={elapsed:.1f} steps/s={ENVS * STEPS / elapsed:.0f}")
    print(summary["diagnostics"])


if __name__ == "__main__":
    main()
