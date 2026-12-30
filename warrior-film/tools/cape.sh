#!/usr/bin/env bash
# Simulates the cape of the whole shot on 3 threads. Restart: cape.sh OUT_DIR LAST_SAVED_STATE
# usage: cape.sh [OUT_DIR] [RESUME_AFTER_FRAME]
set -euo pipefail
root=$(dirname "$(dirname "$(readlink -f "$0")")")
out=${1:-$root/out/cape}
mkdir -p "$out"
BLOOD_THREADS=3 taskset -c 0-2 nice -n 10 timeout 3600 "$root/build/warrior" cape "$out" 100 64 240 "${2:-0}" >> "$out/sim.log" 2>&1
tail -n 1 "$out/sim.log"
