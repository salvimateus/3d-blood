#!/usr/bin/env bash
# Starts or resumes a planar training that survives the terminal.
# Usage: CREATURE=robot ./train.sh <name> [options of tools/train2d.py]
# Progress: tail -f output/<name>/train.log    Stop: kill -TERM -- -$(cat output/<name>/pid)    Resume: the same line.
set -euo pipefail
root=$(dirname "$(readlink -f "$0")")
paper=/home/salvi/www/salvi/labs/3d-blood/paper-add
name=${1:?usage: ./train.sh <name> [options]}
shift
out="$root/output/$name"
mkdir -p "$out"
if [ -f "$out/pid" ] && kill -0 "$(cat "$out/pid")" 2>/dev/null; then
    echo "$name already runs with pid $(cat "$out/pid")" >&2
    exit 1
fi
[ -f "$out/libcreature.so" ] || cp "$root/build/libcreature.so" "$out/libcreature.so"
export CR_LIB="$out/libcreature.so"
export CREATURE="${CREATURE:-robot}"
lock=/tmp/claude-1000/s/093289611505/scratchpad/gpu.lock
[ -d "$(dirname "$lock")" ] || lock="$root/output/gpu.lock"
TORCHDYNAMO_DISABLE=1 setsid nohup flock "$lock" nice -n 10 "$paper/.venv/bin/python" -u "$root/tools/train2d.py" \
    --out "$out" "$@" >>"$out/train.log" 2>&1 </dev/null &
echo $! >"$out/pid"
echo "started $name, pid $!, log $out/train.log"
