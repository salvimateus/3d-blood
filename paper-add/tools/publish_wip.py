"""Puts the latest checkpoint of the movement training in dist/wip.html. dist/index.html is not touched.

Usage: python tools/publish_wip.py [--watch <pid file>]   With --watch it repeats every 30 minutes while
the training runs, and once more after it ended.
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RUN = "move3"
CLIPS = "idle:3:a,walk:3:at,run:2:at"
ROLES = "idle=idle,walk=walk,run=run"


def status(row):
    number = lambda value, digits=0: f"{value:.{digits}f}".replace(".", ",")
    parts = [f"Em andamento · {time.strftime('%H:%M')}", f"{number(row['samples'] / 1e6)} milhões de amostras"]
    if "no_fall_20s" in row:
        parts += [
            f"anda na velocidade pedida em {number(100 * row['walk_ok'])}% das vezes (meta: 85%)",
            f"para quando mandado em {number(100 * row['stop_ok'])}% (meta: 90%)",
            f"gira parado em {number(100 * row['turn_ok'])}% (meta: 85%)",
            f"erro de direção de {number(row['heading_settled_deg'])}° (meta: menos de 15°)",
            f"20 s sem cair em {number(100 * row['no_fall_20s'])}% (meta: 90%)",
            f"corrida ainda não pronta ({number(row['run_real'], 1)} de 3,6 m/s)",
        ]
    return " · ".join(parts)


def publish():
    log = os.path.join(ROOT, "output", RUN, "log.jsonl")
    rows = [json.loads(line) for line in open(log) if line.strip()]
    tested = [r for r in rows if "heading_err_deg" in r]
    row = tested[-1] if tested else rows[-1]
    model = os.path.join(ROOT, "build/wip-model.pt")
    # The checkpoint is replaced atomically by the trainer, so a copy is whole.
    shutil.copy(os.path.join(ROOT, "output", RUN, "model.pt"), model)
    game = os.path.join(ROOT, "build/game_wip")
    env = dict(os.environ, ADD_GAME="build/game_wip", OMP_NUM_THREADS="2")
    env.pop("ADD_LIB", None)
    subprocess.run([sys.executable, os.path.join(ROOT, "tools/export_policy.py"), "--model", model, "--clips", CLIPS,
                    "--roles", ROLES, "--out", game, "--progress", status(row)], check=True, env=env, timeout=600)
    subprocess.run([os.path.join(ROOT, "build.sh"), os.path.join(ROOT, "dist/wip.html")], check=True, env=env, timeout=600)
    print(status(row), flush=True)


def alive(pid_file):
    try:
        os.kill(int(open(pid_file).read()), 0)
        return True
    except (OSError, ValueError):
        return False


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--watch", help="pid file of the training")
    args = parser.parse_args()
    publish()
    while args.watch and alive(args.watch):
        waited = 0
        while waited < 1800 and alive(args.watch):
            time.sleep(30)
            waited += 30
        try:
            publish()
        except (OSError, subprocess.SubprocessError) as error:
            print("not published:", error, flush=True)


if __name__ == "__main__":
    main()
