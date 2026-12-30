"""ctypes binding of the Blood simulator (build/libadd.so) and the reference motions."""

import ctypes
import io
import os
import pickle
from concurrent.futures import ThreadPoolExecutor

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MOTIONS = os.path.join(ROOT, "downloads/extract/MimicKit_Data/motions/humanoid")
LIB = ctypes.CDLL(os.environ.get("ADD_LIB", os.path.join(ROOT, "build/libadd.so")))


def _args(*values):
    out = []
    for value in values:
        if isinstance(value, (ctypes.c_uint64, ctypes.c_size_t)):
            out.append(value)
        elif isinstance(value, np.ndarray):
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


_sizes = np.zeros(8, np.uint32)
call("add_sizes", _sizes)
STATE, OBS, DISC, NU, RAW_FRAME, TABLE_FRAME, CLIP, NQ = (int(v) for v in _sizes)
NV = 34
WARM = 288
ACTION_LOW = np.zeros(NU, np.float32)
ACTION_HIGH = np.zeros(NU, np.float32)
call("add_bounds", ACTION_LOW, ACTION_HIGH)
_layout = np.zeros(36, np.uint32)
call("add_layout", _layout)
BALL_Q = [int(q) for kind, d, q in _layout.reshape(12, 3) if kind == 1]
BALL_D = [int(d) for kind, d, q in _layout.reshape(12, 3) if kind == 1]
HINGE_Q = [int(q) for kind, d, q in _layout.reshape(12, 3) if kind == 2]
QUATS = [3] + BALL_Q


class _DataOnly(pickle.Unpickler):
    """A motion file holds numbers and lists. Refuse any object that runs code."""

    def find_class(self, module, name):
        raise pickle.UnpicklingError(f"unexpected object {module}.{name} in a motion file")


# The pose of MimicKit at rest: standing with the arms down. It serves as the clip "idle".
def idle_clip():
    frame = np.zeros(RAW_FRAME, np.float32)
    frame[2] = 0.882416
    frame[6 + 6], frame[6 + 10] = 1.5708, -1.5708
    return np.tile(frame, (31, 1)), 30.0, 1


def load_clip(name):
    if name == "idle":
        return idle_clip()
    # The clips of the skills are made by tools/gen_skills.py.
    folder = os.path.join(ROOT, "motions") if name.startswith("skill_") else MOTIONS
    with open(os.path.join(folder, "humanoid_" + name.removeprefix("humanoid_") + ".pkl"), "rb") as handle:
        data = _DataOnly(io.BytesIO(handle.read())).load()
    frames = np.asarray(data["frames"], np.float32)
    assert frames.ndim == 2 and frames.shape[1] == RAW_FRAME
    return frames, float(data["fps"]), int(data["loop_mode"])


class Motions:
    """Clips given as (name, weight, flags). Flags: c contact allowed, a left at any time, t turns, g get-up."""

    def __init__(self, clips):
        frames, meta, start = [], [], 0
        self.names = []
        for name, weight, flags in clips:
            data, fps, loop = load_clip(name)
            bits = sum(1 << "catg".index(f) for f in (flags or ""))
            frames.append(data)
            meta.append([start, len(data), fps, loop, weight, bits, 0.0, 0.0])
            start += len(data)
            self.names.append(name)
        self.raw = np.ascontiguousarray(np.concatenate(frames))
        self.clips = np.asarray(meta, np.float32).reshape(-1)
        self.table = np.zeros(len(self.raw) * TABLE_FRAME, np.float32)
        call("add_motion_build", self.raw.reshape(-1), self.clips, self.table)


class Envs:
    """A batch of environments, stepped by `threads` CPU threads."""

    def __init__(self, motions, count, threads=12, seed=1, push=0.0, augment=0):
        self.motions, self.count, self.push, self.augment = motions, count, float(push), int(augment)
        self.state = np.zeros((count, STATE), np.float32)
        self.rng = (np.random.default_rng(seed).integers(1, 2**32 - 1, count)).astype(np.uint32)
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
        self._run(lambda s: call("add_reset", m.table, m.clips, self.state[s].reshape(-1), self.rng[s], mask[s], self.augment,
                                 self.obs[s].reshape(-1), self.disc[s].reshape(-1), self.demo[s].reshape(-1)))

    def step(self, actions):
        actions = np.ascontiguousarray(actions, np.float32)
        m = self.motions
        self._run(lambda s: call("add_step", m.table, m.clips, self.state[s].reshape(-1), self.rng[s],
                                 actions[s].reshape(-1), self.push, self.augment, self.obs[s].reshape(-1),
                                 self.disc[s].reshape(-1), self.demo[s].reshape(-1), self.done[s], self.task[s]))
        return self.done

    def errors(self):
        out = np.zeros(self.count, np.float32)
        m = self.motions
        self._run(lambda s: call("add_error", m.table, m.clips, self.state[s].reshape(-1), out[s]))
        return out


def physics(q, v, target, strength, steps, warm):
    out = np.zeros(5, np.float32)
    call("add_physics", q, v, target, float(strength), int(steps), warm, out)
    return out
