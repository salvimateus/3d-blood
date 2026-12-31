"""The get-up of the 2D robot: its fallen starts and its limits, fixed before the training.

Usage: CREATURE=robot python getup2d.py <movement checkpoint> <get-up checkpoint>

Starts: a body that stands or walks under the movement policy, at times after a hard hit, goes limp and falls by the
physics alone until it rests. It lies on its front or on its back.
Test: 200 such bodies, not those of the training (seed 211). The get-up policy plays the clip that fits the lie, the
movement policy then stands for 3 s and walks for 3 s.
A take succeeds when, at most 6 s after the button, the pelvis is above 0.75 m and leans less than 0.4 rad, then no
part falls for 3 s of standing, then it walks 2 m or more in 3 s with no fall. Limit: 90%.
"""

import sys

import numpy as np

import sim2d
import test2d

S_V = 32
UP_Z, UP_LEAN, SECONDS, LIMIT = 0.75, 0.4, 6.0, 0.9
CLIPS = ("getup_front", "getup_back")


def lean(angle):
    return (angle + np.pi) % (2 * np.pi) - np.pi


def on_back(states):
    """A chest up is a pelvis turned back."""
    return lean(states[:, 2]) > 0


def fallen(move, count, seed):
    """`count` states of bodies at rest on the ground."""
    pool = test2d_collect(move, seed)
    rng = np.random.default_rng(seed + 1)
    out, target = [], np.zeros(sim2d.NU, np.float32)
    for n in rng.permutation(len(pool)):
        state = pool[n].copy()
        q = np.ascontiguousarray(state[: sim2d.NQ], np.float32)
        v = np.ascontiguousarray(state[S_V : S_V + sim2d.NQ], np.float32)
        # Most falls follow a blow, to either side; a few are a plain loss of the motors.
        if rng.random() < 0.8:
            side = 1.0 if rng.random() < 0.5 else -1.0
            v[0] += side * rng.uniform(1.0, 3.0)
            v[2] += side * rng.uniform(0.5, 3.0)
        for tenth in range(40):
            sim2d.physics(q, v, target, 0.0, 24)
            if tenth > 8 and np.abs(v[:2]).max() < 0.2:
                break
        if not (q[1] < 0.45 and np.abs(v[:3]).max() < 1.0 and np.isfinite(q).all()):
            continue
        state[: sim2d.NQ], state[S_V : S_V + sim2d.NQ] = q, v
        state[0] = 0.0
        out.append(state)
        if len(out) == count:
            break
    return np.stack(out)


def test2d_collect(move, seed):
    """Bodies that stand or walk under the movement policy, taken once a second."""
    act = test2d.policy(move)
    motions = sim2d.Motions()
    walk = motions.clips.reshape(-1, 8)[motions.names.index("walk"), 5]
    envs = sim2d.Envs(motions, 256, threads=4, seed=seed, augment=test2d.COMMANDS | test2d.ENDLESS)
    envs.reset()
    rng = np.random.default_rng(seed)
    pool = []
    for step in range(600):
        envs.state[:, test2d.S_SPEED] = np.where((step // 90) % 2 == 0, walk, 0.0)
        envs.state[:, test2d.S_LEFT] = 1.0e6
        fell = envs.step(act(envs.obs)) == 1
        if fell.any():
            envs.reset(fell.astype(np.uint32))
        if step > 60 and step % 20 == 0:
            pool.extend(envs.state[~fell].copy())
    return np.stack(pool)


def press(envs, motions, mask, clip):
    sim2d.call("cr_press", sim2d.TABLE, motions.clips, motions.frames, envs.state.reshape(-1), mask.astype(np.uint32), clip,
               envs.obs.reshape(-1), envs.disc.reshape(-1), envs.demo.reshape(-1))


def main():
    move, up = test2d.policy(sys.argv[1]), test2d.policy(sys.argv[2])
    motions = sim2d.Motions()
    walk = motions.clips.reshape(-1, 8)[motions.names.index("walk"), 5]
    takes = 200
    states = fallen(sys.argv[1], takes, 211)
    back = on_back(states)
    envs = sim2d.Envs(motions, takes, threads=3, seed=212, augment=test2d.COMMANDS | test2d.ENDLESS)
    envs.reset()
    envs.state[:] = states
    lengths = np.zeros(takes)
    for name, mask in zip(CLIPS, (~back, back)):
        clip = motions.names.index(name)
        lengths[mask] = (motions.clips.reshape(-1, 8)[clip, 1] - 1) / 30.0
        press(envs, motions, mask, clip)
    switch = np.ceil(lengths * 30).astype(int)
    total = int(switch.max() + 180)
    z, angle, x = (np.zeros((total, takes)) for _ in range(3))
    falls = np.zeros((total, takes), bool)
    for step in range(total):
        rising = step < switch
        envs.state[:, test2d.S_SPEED] = np.where(step >= switch + 90, walk, 0.0)
        envs.state[:, test2d.S_LEFT] = 1.0e6
        actions = np.where(rising[:, None], up(envs.obs), move(envs.obs))
        done = envs.step(actions.astype(np.float32))
        z[step], angle[step], x[step] = envs.state[:, 1], lean(envs.state[:, 2]), envs.state[:, 0]
        # Contacts count only once it is up; while it rises the ground is its own.
        falls[step] = (done == 1) & ~rising
    good = np.zeros(takes, bool)
    stood = np.zeros(takes, bool)
    for i in range(takes):
        up_at = np.flatnonzero((z[: int(SECONDS * 30), i] > UP_Z) & (np.abs(angle[: int(SECONDS * 30), i]) < UP_LEAN))
        stood[i] = len(up_at) > 0
        end = switch[i] + 180
        walked = abs(x[end - 1, i] - x[switch[i] + 89, i]) >= 2.0
        good[i] = stood[i] and not falls[:end, i].any() and walked
    for label, mask in (("on the front", ~back), ("on the back", back), ("all", np.ones(takes, bool))):
        if mask.any():
            print(f"{label}: {int(mask.sum())} takes, up within {SECONDS:.0f} s {100 * stood[mask].mean():.1f}%, "
                  f"then stands 3 s and walks {100 * good[mask].mean():.1f}%")
    print("get-up passed", bool(good.mean() >= LIMIT))


if __name__ == "__main__":
    main()
