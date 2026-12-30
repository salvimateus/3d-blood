"""The limits of the planar creatures, fixed before their training.

Usage: CREATURE=robot python test2d.py <movement checkpoint> [skill=checkpoint ...]

Movement, on flat ground and on rough ground at its full level (slopes to 15 degrees, steps of 0.2 m up and down,
random friction, mass and motor strength): 512 bodies for 20 s, seed 17. A new command every 1 to 4 s: stand or one
of the gaits, by equal chance. A fall is a part that may not touch the ground touching it, or the body 0.6 m from its
reference. A body that falls starts again. A command succeeds when, 1.5 s after it, the mean speed of the last 0.5 s
is within 0.25 m/s of the command, or within 15% for speeds above 1.7 m/s. A fall before that instant fails it.
Feet, on rough ground, at every step of every body that stands: the angle between the sole of a foot that carries
weight and the ground, and how deep a sole point is in the ground.
Limits: no fall in 95% of the bodies on flat ground and in 90% on rough ground; 85% of the commands of each speed on
flat ground; the sole angle below 8 degrees in 90% of the samples; a sole deeper than 1 cm in less than 0.1% of them.
The jump also goes over a gap of a random width from 0.1 to 0.5 m, from a stand, and lands on its feet: 90%.

Skills: 200 takes each, half from a stand and half from a walk, the button at a random time between 1.5 and 3 s.
A take succeeds when a link leaves, by more than 5 cm, the place that it has without the button in less than 0.3 s,
nothing falls until 3 s after the clip, and the skill happens: jump, no foot on the ground for 0.15 s; crouch, the
button held for 6.5 s and the pelvis below 60% of its standing height for 5 s in one piece; punch, a hand 80% of the
arm length ahead of its shoulder within 15 cm of its height; kick, a foot above the hip. Limit: 90% for each skill.
The command for standing is given to the movement policy after each skill.
"""

import os
import sys

import numpy as np
import torch

import bodies
import sim2d

sys.path.insert(0, "/home/salvi/www/salvi/labs/3d-blood/paper-add/tools")
from train import Networks, Normalizer

COMMANDS, ROUGH, ENDLESS, VARIED = 2, 4, 8, 32
S_CLIP, S_TIME, S_SPEED, S_LEFT, S_HOLD = 64, 65, 67, 68, 70
STAND_Z = 0.885
ARM = 0.275 + 0.259
HOLD = 6.5


def policy(path):
    state = torch.load(path, map_location="cpu", weights_only=True)
    net = Networks(sim2d.OBS, sim2d.NU, sim2d.DISC)
    net.load_state_dict(state["net"])
    norm = Normalizer(sim2d.OBS, "cpu")
    norm.load(state["obs_norm"])
    mean = 0.5 * (sim2d.ACTION_HIGH + sim2d.ACTION_LOW)
    scale = 0.5 * (sim2d.ACTION_HIGH - sim2d.ACTION_LOW)

    def act(obs):
        with torch.no_grad():
            return (net.actor(norm(torch.from_numpy(obs))).numpy() * scale + mean).astype(np.float32)

    return act


def movement(act, options, bodies_count=512, seconds=20.0, seed=17, threads=3):
    motions = sim2d.Motions()
    rows = motions.clips.reshape(-1, 8)
    speeds = np.array(sorted(float(r[5]) for r in rows if int(r[6]) & 1))
    envs = sim2d.Envs(motions, bodies_count, threads=threads, seed=seed, augment=COMMANDS | ENDLESS | options)
    envs.reset()
    rng = np.random.default_rng(seed)
    want = np.zeros(bodies_count)
    left = np.zeros(bodies_count)
    since = np.zeros(bodies_count, int)
    past = np.zeros((16, bodies_count))
    fell_ever = np.zeros(bodies_count, bool)
    open_command = np.zeros(bodies_count, bool)
    results = {float(s): [] for s in speeds}
    if options & ROUGH:
        envs.state[:, sim2d.S_LEVEL] = 1.0
    angles, depths = [], []
    for _ in range(int(seconds * 30)):
        fresh = left <= 0
        for i in np.flatnonzero(fresh):
            want[i] = speeds[rng.integers(len(speeds))]
            left[i] = rng.uniform(1.0, 4.0)
            since[i], open_command[i] = 0, True
        envs.state[:, S_SPEED] = want
        envs.state[:, S_LEFT] = 1.0e6
        past = np.roll(past, -1, 0)
        past[-1] = envs.state[:, 0]
        done = envs.step(act(envs.obs))
        if options & ROUGH:
            feet_check(envs, done, angles, depths)
        since += 1
        left -= 1.0 / 30.0
        failed = done == 1
        fell_ever |= failed
        for i in np.flatnonzero(open_command & (failed | (since == 45))):
            speed = (envs.state[i, 0] - past[1, i]) / 0.5
            tolerance = 0.25 if want[i] <= 1.7 else 0.15 * want[i]
            results[float(want[i])].append(bool(not failed[i] and abs(speed - want[i]) <= tolerance))
            open_command[i] = False
        if failed.any():
            envs.reset(failed.astype(np.uint32))
            past[:, failed] = envs.state[failed, 0]
            if options & ROUGH:
                envs.state[failed, sim2d.S_LEVEL] = 1.0
    out = 1.0 - fell_ever.mean(), {s: float(np.mean(v)) for s, v in results.items()}
    if not options & ROUGH:
        return out
    angles, depths = np.concatenate(angles), np.concatenate(depths)
    return out + (float(np.mean(angles < np.radians(8))), float(np.mean(depths > 0.01)))


def ground_at(state, x):
    """The height and the angle of the ground of one state at the places `x`, from the simulator itself."""
    line = np.zeros(48, np.float32)
    sim2d.call("cr_ground", np.ascontiguousarray(state, np.float32), line)
    xs, zs = line[0::2], line[1::2]
    height = np.interp(x, xs, zs)
    rise = np.interp(x + 0.07, xs, zs) - np.interp(x - 0.07, xs, zs)
    return height, np.where(np.abs(rise) > 0.11, 0.0, np.arctan(rise / 0.14))


def feet_check(envs, done, angles, depths, sample=64):
    body = sim2d.BODY
    origin, angle = bodies.world(body, envs.state[:sample, : sim2d.NQ].astype(float))
    for i, name in enumerate(body.names):
        if body.rows[i][17] < 0.5 or body.rows[i][18] < 0.5:
            continue
        ends = [origin[:, i] + bodies.turn(angle[:, i], body.rows[i][at:at + 2]) for at in (12, 14)]
        for n in np.flatnonzero(done[:sample] != 1):
            xs = np.array([ends[0][n, 0], ends[1][n, 0]])
            height, slope = ground_at(envs.state[n], xs)
            clear = np.array([ends[0][n, 1], ends[1][n, 1]]) - body.rows[i][16] - height
            depths.append(np.maximum(-clear, 0.0))
            # A foot carries weight when both ends of its sole are at the ground.
            if clear.max() < 0.02:
                angles.append(np.array([abs((angle[n, i] - slope.mean() + np.pi) % (2 * np.pi) - np.pi)]))


def places(body, envs):
    origin, angle = bodies.world(body, envs.state[:, : sim2d.NQ].astype(float))
    return origin, angle


def tip(body, origin, angle, name):
    """The point B of the capsule of a link."""
    i = body.names.index(name)
    return origin[:, i] + bodies.turn(angle[:, i], body.rows[i][14:16])


def skill_takes(move, act, name, walking, press_it, takes=200, seed=1000, gap=False):
    """Runs the takes of one case. Returns for each step the link places, the foot contacts proxy and the falls."""
    body = sim2d.BODY
    motions = sim2d.Motions()
    clip = motions.names.index(name)
    length = (motions.clips.reshape(-1, 8)[clip, 1] - 1) / 30.0
    walk = motions.clips.reshape(-1, 8)[motions.names.index("walk"), 5]
    envs = sim2d.Envs(motions, takes, threads=3, seed=seed, augment=COMMANDS | ENDLESS)
    envs.reset()
    envs.state[:, S_CLIP] = motions.names.index("walk" if walking else "stand")
    if gap:
        envs.state[:, 0] = 0.0
        envs.state[:, sim2d.S_GAP] = np.random.default_rng(seed + 1).uniform(0.1, 0.5, takes)
        envs.state[:, sim2d.S_POWER] = 1.0
    speed = walk if walking else 0.0
    rng = np.random.default_rng(seed)
    press = rng.integers(45, 91, takes)
    total = int(90 + (HOLD if name == "crouch" else length) * 30 + 90)
    origins, angles, falls = [], [], []
    for step in range(total):
        pressed = press_it and (press == step).any()
        if pressed:
            mask = (press == step).astype(np.uint32)
            sim2d.call("cr_press", sim2d.TABLE, motions.clips, motions.frames, envs.state.reshape(-1), mask, clip,
                       envs.obs.reshape(-1), envs.disc.reshape(-1), envs.demo.reshape(-1))
            if name == "crouch":
                envs.state[mask == 1, S_HOLD] = HOLD
        running = envs.state[:, S_CLIP].astype(int) == clip
        envs.state[:, S_SPEED] = np.where(press_it & (step >= press), 0.0, speed)
        envs.state[:, S_LEFT] = 1.0e6
        actions = np.where(running[:, None], act(envs.obs), move(envs.obs))
        done = envs.step(actions.astype(np.float32))
        o, a = places(body, envs)
        origins.append(o)
        angles.append(a)
        falls.append(done == 1)
        if (done == 1).any():
            envs.reset((done == 1).astype(np.uint32))
    return press, np.stack(origins), np.stack(angles), np.stack(falls), length


def longest(mask):
    best = run = 0
    for value in mask:
        run = run + 1 if value else 0
        best = max(best, run)
    return best


def skill(move, act, name, walking):
    body = sim2d.BODY
    press, origins, angles, falls, length = skill_takes(move, act, name, walking, True)
    _, plain, plain_angles, _, _ = skill_takes(move, act, name, walking, False)
    steps = len(origins)
    flat_o, flat_a = origins.reshape(-1, origins.shape[2], 2), angles.reshape(-1, angles.shape[2])
    part = lambda link: tip(body, flat_o, flat_a, link).reshape(steps, -1, 2)
    good = []
    for i, at in enumerate(press):
        end = int(min(steps, at + (HOLD if name == "crouch" else length) * 30 + 90))
        away = np.linalg.norm(origins[at:at + 9, i] - plain[at:at + 9, i], axis=2).max(1)
        started = bool((away > 0.05).any())
        fell = bool(falls[at:end, i].any())
        if name == "jump":
            soles = []
            for side in ("near", "far"):
                k = body.names.index(f"{side} foot")
                heel = origins[at:at + 75, i, k] + bodies.turn(angles[at:at + 75, i, k], body.rows[k][12:14])
                soles.append(np.minimum(heel[:, 1], part(f"{side} foot")[at:at + 75, i, 1]) - body.rows[k][16])
            done = longest(np.minimum(*soles) > 0.02) >= 5
        elif name == "crouch":
            done = longest(origins[at:at + int(HOLD * 30), i, 0, 1] < 0.6 * STAND_Z) >= 150
        elif name == "punch":
            done = False
            for side in ("near", "far"):
                rel = part(f"{side} forearm")[at:at + 45, i] - origins[at:at + 45, i, body.names.index(f"{side} upper arm")]
                done |= bool(((rel[:, 0] >= 0.8 * ARM) & (np.abs(rel[:, 1]) <= 0.15)).any())
        else:
            done = False
            for side in ("near", "far"):
                foot = part(f"{side} foot")[at:at + 90, i, 1]
                done |= bool((foot > origins[at:at + 90, i, body.names.index(f"{side} thigh"), 1]).any())
        good.append(done and started and not fell)
    return float(np.mean(good))


def over_gap(move, act):
    """Share of the jumps from a stand that cross a gap and end on their feet, the pelvis above the floor."""
    press, origins, _, falls, length = skill_takes(move, act, "jump", False, True, gap=True)
    widths = np.random.default_rng(1001).uniform(0.1, 0.5, origins.shape[1])
    good = []
    for i, at in enumerate(press):
        end = int(min(len(origins), at + length * 30 + 45))
        x, z = origins[end - 1, i, 0]
        good.append(not falls[at:end, i].any() and x > 0.45 + widths[i] and z > 0.6)
    return float(np.mean(good))


def main():
    torch.set_num_threads(2)
    move = policy(sys.argv[1])
    no_fall, ok = movement(move, 0)
    print(f"flat: no fall in 20 s {100 * no_fall:.1f}%  commands " + "  ".join(f"{s:.2f} m/s {100 * v:.1f}%" for s, v in ok.items()), flush=True)
    rough, rough_ok, level, deep = movement(move, ROUGH | VARIED)
    print(f"rough: no fall in 20 s {100 * rough:.1f}%  commands " + "  ".join(f"{s:.2f} m/s {100 * v:.1f}%" for s, v in rough_ok.items()))
    print(f"feet on rough ground: sole within 8 degrees {100 * level:.1f}%, deeper than 1 cm {100 * deep:.2f}%")
    print("movement passed", bool(no_fall >= 0.95 and min(ok.values()) >= 0.85 and rough >= 0.9 and level >= 0.9 and deep < 0.001))
    for pair in sys.argv[2:]:
        name, path = pair.split("=", 1)
        act = policy(path)
        values = [skill(move, act, name, walking) for walking in (False, True)]
        print(f"{name}: from a stand {100 * values[0]:.1f}%, from a walk {100 * values[1]:.1f}%; "
              f"passed {bool(np.mean(values) >= 0.9)}", flush=True)
        if name == "jump":
            crossed = over_gap(move, act)
            print(f"jump over a gap of 0.1 to 0.5 m: {100 * crossed:.1f}%; passed {bool(crossed >= 0.9)}", flush=True)


if __name__ == "__main__":
    os.environ.setdefault("OMP_NUM_THREADS", "2")
    main()
