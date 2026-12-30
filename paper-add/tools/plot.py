"""Plots the curves of a training log. Usage: python tools/plot.py output/walk/log.jsonl media/walk-curves.png [authors_log.txt]"""

import json
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402


def read_authors(path):
    """The space separated table of MimicKit."""
    words = open(path).read().split()
    names = []
    while not words[len(names)].replace(".", "").replace("-", "").isdigit():
        names.append(words[len(names)])
    values = words[len(names):]
    return [dict(zip(names, map(float, values[i:i + len(names)]))) for i in range(0, len(values) - len(names) + 1, len(names))]


rows = [json.loads(line) for line in open(sys.argv[1]) if line.strip()]
tests = [r for r in rows if "test_length" in r]
authors = read_authors(sys.argv[3]) if len(sys.argv) > 3 else []

figure, axes = plt.subplots(1, 3, figsize=(15, 4.2))
x = lambda data, key="samples": [r[key] / 1e6 for r in data]
axes[0].plot(x(rows), [r["disc_reward"] for r in rows], color="#2563eb")
axes[0].set_title("Discriminator reward (mean per step)")
axes[1].plot(x(tests), [r["test_length"] / 30 for r in tests], color="#2563eb", label="this run")
axes[1].set_title("Test episode length (s, limit 10)")
axes[2].plot(x(tests), [r["body_pos_err"] for r in tests], color="#2563eb", label="this run")
axes[2].set_title("Body position error (m)")
if authors:
    axes[0].plot(x(authors, "Samples"), [r["Disc_Reward_Mean"] for r in authors], color="#9ca3af", label="authors, spinkick")
    axes[0].plot([], [], color="#2563eb", label="this run")
    axes[1].plot(x(authors, "Samples"), [r["Test_Episode_Length"] / 30 for r in authors], color="#9ca3af", label="authors, spinkick")
    axes[2].plot(x(authors, "Samples"), [r["Body_Pos_Err"] for r in authors], color="#9ca3af", label="authors, spinkick")
for axis in axes:
    axis.set_xlabel("million samples")
    axis.grid(alpha=0.3)
if authors:
    for axis in axes:
        axis.legend()
figure.tight_layout()
figure.savefig(sys.argv[2], dpi=110)
print(sys.argv[2], "rows", len(rows))
