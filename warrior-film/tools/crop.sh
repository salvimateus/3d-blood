#!/usr/bin/env bash
# Renders the current out/ scene only, after a pause that leaves the computer free.
# usage: crop.sh GAP_SECONDS OUT_PNG [render options]
set -euo pipefail
root=$(dirname "$(dirname "$(readlink -f "$0")")")
blender=${BLENDER:-/home/salvi/.local/opt/blender-5.2.5/blender}
gap=$1
png=$2
shift 2
sleep "$gap"
taskset -c 0-2 nice -n 10 timeout 900 "$blender" -b -t 3 --factory-startup --python-exit-code 1 \
  --python "$root/render/scene.py" -- "$png" "$@" > "${png%.png}.log" 2>&1
grep -E "RESULT|HAIR" "${png%.png}.log"
