"""ctypes binding of the planar simulator, with the names that tools/train.py of paper-add uses.

CREATURE chooses the body: robot (default) or another function of tools/bodies.py with data in
2d/<folder>/data/clips.npz.
"""

import ctypes
import os
from concurrent.futures import ThreadPoolExecutor

import numpy as np

import bodies

ENGINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.dirname(ENGINE)
LIB = ctypes.CDLL(os.environ.get("CR_LIB", os.path.join(ENGINE, "build/libcreature.so")))
FOLDERS = {"robot": "boneco", "animal": "bicho"}
NAME = os.environ.get("CREATURE", "robot")
BODY = getattr(bodies, NAME)()
TABLE = BODY.table()
DATA = os.path.join(ROOT, FOLDERS[NAME], "data/clips.npz")
NQ = len(BODY.names) + 2
F_SKILL = 2
# Places in the state, as in sim/src/env.blood.
S_LEVEL, S_GAP, S_POWER, S_BAG_X, S_BAG_Z = 72, 73, 74, 79, 80
COMMANDS, ROUGH, ENDLESS, SKILL, VARIED = 2, 4, 8, 16, 32
# The level of the ground grows from flat over these samples of a training.
CURRICULUM = 30e6


def _args(*values):
    out = []
    for value in values:
        if isinstance(value, np.ndarray):
            assert value.flags.c_contiguous
            out.append(ctypes.c_void_p(value.ctypes.data))
            out.append(ctypes.c_size_t(value.size))
        elif isinstance(value, float):
            out.append(ctypes.c_float(value))
        else:
            out.append(ctypes.c_uint32(value))
    return out


def call(name, *values):
    getattr(LIB, name)(*_args(*values))


_sizes = np.zeros(4, np.uint32)
call("cr_sizes", TABLE, _sizes)
STATE, OBS, DISC, NU = (int(v) for v in _sizes)
_rows = np.asarray(BODY.rows)
ACTION_LOW = _rows[1:, 7].astype(np.float32)
ACTION_HIGH = _rows[1:, 8].astype(np.float32)


class Motions:
    """The clips of the body. `weights` replaces the sampling weight of the named clips and zeroes the others."""

    def __init__(self, clips=None, weights=None):
        data = np.load(DATA)
        self.names = [str(n) for n in data["names"]]
        self.frames = np.ascontiguousarray(data["frames"], np.float32).reshape(-1)
        rows = data["clips"].copy()
        if weights:
            rows[:, 4] = [weights.get(n, 0.0) for n in self.names]
        self.clips = np.ascontiguousarray(rows, np.float32).reshape(-1)


class Envs:
    """A batch of environments, stepped by `threads` CPU threads."""

    def __init__(self, motions, count, threads=12, seed=1, push=0.0, augment=0):
        self.motions, self.count, self.push, self.augment = motions, count, float(push), int(augment)
        self.state = np.zeros((count, STATE), np.float32)
        self.rng = np.random.default_rng(seed).integers(1, 2**32 - 1, count).astype(np.uint32)
        self.obs = np.zeros((count, OBS), np.float32)
        self.disc = np.zeros((count, DISC), np.float32)
        self.demo = np.zeros((count, DISC), np.float32)
        self.done = np.zeros(count, np.uint32)
        self.task = np.zeros(count, np.float32)
        chunks = min(count, threads * 4)
        edges = np.linspace(0, count, chunks + 1).astype(int)
        self.slices = [slice(a, b) for a, b in zip(edges[:-1], edges[1:]) if b > a]
        self.pool = ThreadPoolExecutor(threads)

    def _run(self, work):
        list(self.pool.map(work, self.slices))

    def reset(self, mask=None):
        mask = np.ones(self.count, np.uint32) if mask is None else np.ascontiguousarray(mask, np.uint32)
        m = self.motions
        self._run(lambda s: call("cr_reset", TABLE, m.clips, m.frames, self.state[s].reshape(-1), self.rng[s], mask[s], self.augment,
                                 self.obs[s].reshape(-1), self.disc[s].reshape(-1), self.demo[s].reshape(-1)))

    def step(self, actions):
        actions = np.ascontiguousarray(actions, np.float32)
        m = self.motions
        self._run(lambda s: call("cr_step", TABLE, m.clips, m.frames, self.state[s].reshape(-1), self.rng[s],
                                 actions[s].reshape(-1), self.push, self.augment, self.obs[s].reshape(-1),
                                 self.disc[s].reshape(-1), self.demo[s].reshape(-1), self.done[s], self.task[s]))
        return self.done

    def errors(self):
        """Mean difference of the joint angles to the reference, in radians."""
        n = len(BODY.names) - 1
        return np.abs(self.demo[:, 3:3 + 2 * n] - self.disc[:, 3:3 + 2 * n]).mean(1)


def physics(q, v, target, strength, steps):
    call("cr_physics", TABLE, q, v, target, float(strength), int(steps))
