"""The data of the film that Blood wrote: the scene at rest, one pose per frame and the hair."""
from pathlib import Path

import numpy as np

HAIR_HEADER = 32


def read_scene(path):
    buf = Path(path).read_bytes()
    if buf[:4] != b"WSCN":
        raise ValueError("not a scene file")
    count = int(np.frombuffer(buf, "<u4", 1, 4)[0])
    at = 8
    for _ in range(count):
        n = int(np.frombuffer(buf, "<u4", 1, at)[0])
        name = buf[at + 4:at + 4 + n].decode()
        at += 4 + n
        nv, nt = (int(v) for v in np.frombuffer(buf, "<u4", 2, at))
        at += 8
        pos = np.frombuffer(buf, "<f4", nv * 3, at).reshape(-1, 3)
        at += nv * 12
        nrm = np.frombuffer(buf, "<f4", nv * 3, at).reshape(-1, 3)
        at += nv * 12
        col = np.frombuffer(buf, "<u4", nv, at)
        at += nv * 4
        idx = np.frombuffer(buf, "<u4", nt * 3, at)
        at += nt * 12
        yield name, pos, nrm, col, idx


class Hair:
    """A .hairbin file, mapped: `points_of` is a view of one frame."""

    def __init__(self, path, mode="r"):
        self.data = np.memmap(path, dtype=np.uint8, mode=mode)
        if bytes(self.data[:8]) != b"HAIRBIN1":
            raise ValueError("not a HAIRBIN1 file")
        self.frames, self.strands, self.points = (int(v) for v in np.frombuffer(self.data, "<u4", 3, 8))
        self.radius = np.frombuffer(self.data, "<f4", self.strands * self.points, HAIR_HEADER)
        self.start = HAIR_HEADER + self.strands * self.points * 4
        self.stride = (12 + self.strands * self.points * 3) * 4

    def points_of(self, frame):
        at = self.start + min(max(frame, 0), self.frames - 1) * self.stride + 48
        count = self.strands * self.points * 3
        return self.data[at:at + count * 4].view("<f4").reshape(self.strands, self.points, 3)

    def flush(self):
        self.data.flush()


class Film:
    def __init__(self, path):
        self.path = Path(path)
        self.head_y = 1.665
        self.scene = {name: (pos, idx.reshape(-1, 3)) for name, pos, _n, _c, idx in read_scene(self.path / "scene.bin")}
        self.triangles = {name: mesh[1].tolist() for name, mesh in self.scene.items()}
        self.frames = len(list((self.path / "pose").glob("*.pose")))
        self._poses = {}

    def hair(self, mode="r"):
        return Hair(self.path / "hair.hairbin", mode)

    def pose(self, frame):
        """(camera eye, camera target, positions of each part that moves), +y up."""
        frame = min(max(frame, 0), self.frames - 1)
        if frame not in self._poses:
            buf = (self.path / "pose" / f"{frame + 10000}.pose").read_bytes()
            if buf[:4] != b"POSE":
                raise ValueError("not a pose file")
            eye = np.frombuffer(buf, "<f4", 3, 4).astype(np.float64)
            target = np.frombuffer(buf, "<f4", 3, 16).astype(np.float64)
            count = int(np.frombuffer(buf, "<u4", 1, 28)[0])
            at = 32
            parts = {}
            for _ in range(count):
                n = int(np.frombuffer(buf, "<u4", 1, at)[0])
                name = buf[at + 4:at + 4 + n].decode()
                at += 4 + n
                nv = int(np.frombuffer(buf, "<u4", 1, at)[0])
                at += 4
                parts[name] = np.frombuffer(buf, "<f4", nv * 3, at).reshape(-1, 3)
                at += nv * 12
            # Motion blur asks for neighbour frames: keep only a few.
            if len(self._poses) > 3:
                self._poses.pop(next(iter(self._poses)))
            self._poses[frame] = (eye, target, parts)
        return self._poses[frame]
