#!/usr/bin/env bash
# Starts or resumes a training that survives the terminal.
# Usage: ./train.sh <name> [options of tools/train.py]
# Progress: tail -f output/<name>/train.log    Stop: ./stop.sh <name>    Resume: the same ./train.sh line.
set -euo pipefail
root=$(dirname "$(readlink -f "$0")")
name=${1:?usage: ./train.sh <name> [options]}
shift
out="$root/output/$name"
mkdir -p "$out"
if [ -f "$out/pid" ] && kill -0 "$(cat "$out/pid")" 2>/dev/null; then
    echo "$name already runs with pid $(cat "$out/pid")" >&2
    exit 1
fi
# Each run keeps the library that it started with, so that a rebuild cannot change it under its feet.
[ -f "$out/libadd.so" ] || cp "$root/build/libadd.so" "$out/libadd.so"
export ADD_LIB="$out/libadd.so"
lock=/tmp/claude-1000/s/093289611505/scratchpad/gpu.lock
[ -d "$(dirname "$lock")" ] || lock="$root/output/gpu.lock"
# One job at a time uses the GPU. The process group gets its own session, so that it outlives the shell.
TORCHDYNAMO_DISABLE=1 setsid nohup flock "$lock" nice -n 10 "$root/.venv/bin/python" -u "$root/tools/train.py" \
    --out "$out" "$@" >>"$out/train.log" 2>&1 </dev/null &
echo $! >"$out/pid"
echo "started $name, pid $!, log $out/train.log"
