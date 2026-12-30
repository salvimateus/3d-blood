#!/usr/bin/env bash
# One still of the shot: scene and hair from Blood, image from Cycles.
# usage: still.sh SECONDS OUT_PNG [render options]
set -euo pipefail
root=$(dirname "$(dirname "$(readlink -f "$0")")")
blender=${BLENDER:-/home/salvi/.local/opt/blender-5.2.5/blender}
low=(taskset -c 0-2 nice -n 10)
time=$1
png=$2
shift 2
"${low[@]}" timeout 900 "$root/build/warrior" "$root/out" "$time" "${CAPE:-$root/out/cape}"
"${low[@]}" timeout 900 "$root/build/hairfilm" "$root/out/motion.json" "$root/out/hair.hairbin" \
  --strands "${STRANDS:-45000}" --guides 1600 --body "$root/out/body.field" --last 1
"${low[@]}" timeout 900 "$blender" -b -t 3 --factory-startup --python-exit-code 1 \
  --python "$root/render/scene.py" -- "$png" "$@" > "$root/out/render.log" 2>&1
grep RESULT "$root/out/render.log"
