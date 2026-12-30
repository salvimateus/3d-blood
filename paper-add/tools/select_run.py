"""Picks the run checkpoint on seeds that the frozen test does not use.

Usage: ADD_LIB=output/runcmd3/libadd.so python tools/select_run.py output/move4/published.pt <run checkpoints>

Rule: each checkpoint gets the measures of tools/run_test.py, averaged over the seeds 31 and 47. The one with
the most limits passed wins; a tie goes to the higher share with no fall in the random test.
"""

import sys

import numpy as np
import torch

import addsim
import run_test
from command_test import policy
from train import parse_clips

SEEDS = (31, 47)


def main():
    torch.set_num_threads(8)
    _, move = policy(sys.argv[1])
    motions = addsim.Motions(parse_clips(run_test.CLIPS))
    scores = []
    for path in sys.argv[2:]:
        state, sprint = policy(path)
        runs = []
        for seed in SEEDS:
            run_test.SEED = seed
            runs.append(run_test.measure(motions, move, sprint))
        values = [float(np.mean([r[i][1] for r in runs])) for i in range(len(runs[0]))]
        passed = sum(value >= row[2] for value, row in zip(values, runs[0]))
        scores.append((passed, values[3], path))
        shown = "  ".join(f"{v:.2f}" if runs[0][i][2] > 1 else f"{100 * v:.1f}%" for i, v in enumerate(values))
        print(f"{path}  {state['samples'] / 1e6:.0f}M  passed {passed}  [speed, stop, walk, random, turn] {shown}", flush=True)
    print("selected", max(scores)[2])


if __name__ == "__main__":
    main()
