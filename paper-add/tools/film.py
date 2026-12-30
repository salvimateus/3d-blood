"""Plays a timeline file in the native Blood simulator, with no browser, and writes the motion for Blender.

Usage: python tools/film.py timelines/demo.json --out media/takes/demo [--fps 30] [--takes 3] [--variation 0.2]

Each take gives <out>.bvh (skeleton and motion) and <out>.json (foot contacts and balls).
The same timeline, seed, variation and policy give the same motion.

Timeline: {"seed": 1, "variation": 0, "duration": 20, "events": [...]}
An event has "do" and "at" (seconds from the start) or "after" (seconds after the event before it ended).
  {"do": "walk", "heading": 90}     degrees, 0 looks along +x, 90 along +y      "run" is the same, faster
  {"do": "walk", "to": [3, -1]}     ends when the character arrives              "run" too
  {"do": "stop"}                     {"do": "turn", "heading": 180}  turns in place
  {"do": "jump"}  {"do": "punch"}  {"do": "kick"}                    end when the character stands again
  {"do": "crouch", "hold": 5}                                         goes down, holds 5 s, comes up
  {"do": "limp"}                     falls, and ends after it got up
  {"do": "ball"}                     from a random side, or aimed: "origin": [x, y, z], "direction": [x, y, z]
"""

import argparse
import ctypes
import json
import math
import os

import numpy as np

import addsim

sizes = np.zeros(5, np.uint32)
addsim.call("add_film_sizes", sizes)
CMD, ROW, TRACK, SUBSTEPS, CHANNELS = (int(v) for v in sizes)
RATE = 240
NAMES = ["Hips", "Chest", "Head", "RightUpperArm", "RightLowerArm", "RightHand", "LeftUpperArm", "LeftLowerArm",
         "LeftHand", "RightUpperLeg", "RightLowerLeg", "RightFoot", "LeftUpperLeg", "LeftLowerLeg", "LeftFoot"]
PARENT = [-1, 0, 1, 1, 3, 4, 1, 6, 7, 0, 9, 10, 0, 12, 13]
ENDS = [2, 5, 8, 11, 14]
ONE_SHOTS = {"jump": 4, "crouch": 5, "punch": 6, "limp": 7, "kick": 15}
SKILLS = ["jump", "crouch", "punch", "kick", "getup"]


def rows_of(events):
    """The events as the rows that the director of Blood reads."""
    rows = np.zeros((len(events), ROW), np.float32)
    for row, event in zip(rows, events):
        actions = event["do"] if isinstance(event["do"], list) else [event["do"]]
        row[0], row[1] = (0, event["at"]) if "at" in event else (1, event.get("after", 0.0))
        command = row[2:]
        command[0] = -1.0
        for action in actions:
            if action in ("walk", "run"):
                command[3] = 1.0 if action == "run" else 0.0
                if "to" in event:
                    command[0], command[1], command[2] = 2.0, event["to"][0], event["to"][1]
                else:
                    command[0], command[1] = 1.0, math.radians(event["heading"])
            elif action == "stop":
                command[0] = 0.0
            elif action == "turn":
                command[0], command[1] = 3.0, math.radians(event["heading"])
            elif action == "ball":
                command[8] = 2.0 if "origin" in event else 1.0
                if "origin" in event:
                    command[9:12], command[12:15] = event["origin"], event["direction"]
            elif action in ONE_SHOTS:
                command[ONE_SHOTS[action]] = event.get("hold", 1.0) if action == "crouch" else 1.0
            else:
                raise ValueError(f"unknown action {action!r}")
    return rows.reshape(-1)


class Game:
    """The game of the browser, in the native library."""

    def __init__(self, folder):
        load = lambda name: np.fromfile(os.path.join(folder, name), np.float32)
        with open(os.path.join(folder, "meta.json")) as handle:
            self.meta = json.load(handle)
        frames, self.clips, self.weights = load("frames.bin"), load("clips.bin"), load("policy.bin")
        self.table = np.zeros(len(frames) // addsim.RAW_FRAME * addsim.TABLE_FRAME, np.float32)
        addsim.call("add_motion_build", frames, self.clips, self.table)
        roles = np.asarray(self.meta["roles"], np.uint32)
        make = addsim.LIB.add_game_new
        make.restype = ctypes.c_uint64
        self.handle = ctypes.c_uint64(make(*addsim._args(self.table, self.clips, self.weights, roles, 1)))
        if self.meta.get("runner"):
            addsim.call("add_game_runner", self.handle, load("policy_run.bin"))
        for name in self.meta.get("skills", []):
            addsim.call("add_game_skill", self.handle, SKILLS.index(name), load(f"policy_{name}.bin"))

    def take(self, timeline, seed, variation, tail=2.0, limit=300.0):
        """Plays the timeline. Returns the substeps (N, TRACK) at 240 a second."""
        addsim.call("add_game_restart", self.handle, seed, float(variation))
        addsim.call("add_game_timeline", self.handle, rows_of(timeline["events"]))
        events, status, used = np.zeros(6, np.float32), np.zeros(8, np.float32), np.zeros(CMD, np.float32)
        track = np.zeros(SUBSTEPS * TRACK, np.float32)
        frames, ended = [], None
        duration = timeline.get("duration")
        while True:
            addsim.call("add_game_play", self.handle, events, status, used)
            addsim.call("add_game_track", self.handle, track)
            frames.append(track.reshape(SUBSTEPS, TRACK).copy())
            seconds = len(frames) / 30.0
            if duration is not None:
                if seconds >= duration - 1e-6:
                    break
            else:
                if status[6] > 0.5 and ended is None:
                    ended = seconds
                if (ended is not None and seconds >= ended + tail) or seconds >= limit:
                    break
        return np.concatenate(frames)


def skeleton():
    out = np.zeros((20, 3), np.float32)
    addsim.call("add_bvh_skeleton", out.reshape(-1))
    return out


def write_bvh(path, frames, fps):
    offsets = skeleton()
    children = {b: [c for c, p in enumerate(PARENT) if p == b] for b in range(15)}
    lines = ["HIERARCHY"]
    point = lambda v: " ".join(f"{x:.6f}" for x in v)

    def joint(b, depth):
        pad = "  " * depth
        lines.append(f"{pad}{'ROOT' if b == 0 else 'JOINT'} {NAMES[b]}")
        lines.append(f"{pad}{{")
        lines.append(f"{pad}  OFFSET {point(offsets[b])}")
        rotations = "Zrotation Xrotation Yrotation"
        lines.append(f"{pad}  CHANNELS {'6 Xposition Yposition Zposition ' if b == 0 else '3 '}{rotations}")
        for child in children[b]:
            joint(child, depth + 1)
        if b in ENDS:
            lines.extend([f"{pad}  End Site", f"{pad}  {{", f"{pad}    OFFSET {point(offsets[15 + ENDS.index(b)])}", f"{pad}  }}"])
        lines.append(f"{pad}}}")

    joint(0, 0)
    lines.extend(["MOTION", f"Frames: {len(frames)}", f"Frame Time: {1.0 / fps:.8f}"])
    channels = np.zeros(CHANNELS, np.float32)
    for frame in frames:
        addsim.call("add_bvh_frame", frame, channels)
        lines.append(point(channels))
    with open(path, "w") as handle:
        handle.write("\n".join(lines) + "\n")


def export(out, substeps, fps, about):
    assert RATE % fps == 0, "fps must be 24, 30 or 60"
    stride = RATE // fps
    # The first frame of the output ends the first frame interval.
    frames = np.ascontiguousarray(substeps[stride - 1::stride])
    write_bvh(out + ".bvh", frames, fps)
    balls = frames[:, 105:137].reshape(len(frames), 8, 4)
    thrown = [{"ball": i, "radius": 0.13,
               "frames": [[n, *map(lambda x: round(float(x), 4), balls[n, i, :3])] for n in range(len(frames)) if balls[n, i, 3] > 0.5]}
              for i in range(8) if balls[:, i, 3].any()]
    side = dict(about, fps=fps, frames=len(frames), up="Z",
                contacts={"left_foot": frames[:, 137].astype(int).tolist(), "right_foot": frames[:, 138].astype(int).tolist()},
                balls=thrown, joints=NAMES,
                # World positions of the joints, to check an import.
                positions=np.round(frames[:, :105].reshape(len(frames), 15, 7)[:, :, :3], 5).tolist())
    with open(out + ".json", "w") as handle:
        json.dump(side, handle)
    return frames


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("timeline")
    parser.add_argument("--out", required=True, help="path without extension")
    parser.add_argument("--fps", type=int, default=30, choices=[24, 30, 60])
    parser.add_argument("--takes", type=int, default=1, help="variations of the same timeline: seeds seed, seed+1, ...")
    parser.add_argument("--seed", type=int)
    parser.add_argument("--variation", type=float, help="size of the random shoves in m/s; 0 gives none")
    parser.add_argument("--game", default=os.path.join(addsim.ROOT, "build/game"), help="folder of tools/export_policy.py")
    args = parser.parse_args()
    with open(args.timeline) as handle:
        timeline = json.load(handle)
    seed = args.seed if args.seed is not None else int(timeline.get("seed", 1))
    variation = args.variation if args.variation is not None else float(timeline.get("variation", 0.0))
    if args.takes > 1 and variation == 0.0:
        variation = 0.2
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    game = Game(args.game)
    for take in range(args.takes):
        out = f"{args.out}_take{take + 1:02d}" if args.takes > 1 else args.out
        substeps = game.take(timeline, seed + 2 * take, variation)
        frames = export(out, substeps, args.fps, {"timeline": os.path.basename(args.timeline), "seed": seed + 2 * take,
                                                  "variation": variation, "policy_samples": game.meta["samples"]})
        low = frames[:, 2].min()
        print(f"{out}.bvh: {len(frames)} frames at {args.fps} fps, seed {seed + 2 * take}, variation {variation}, "
              f"ends at x={frames[-1, 0]:.2f} y={frames[-1, 1]:.2f}, lowest pelvis {low:.2f} m")


if __name__ == "__main__":
    main()
