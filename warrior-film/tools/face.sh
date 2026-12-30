#!/usr/bin/env bash
# Renders of the face stage, under the GPU lock, with at most 8 CPU threads.
# usage: face.sh data SECONDS          scene and hair of that second in out/face
#        face.sh render OUT_PNG ...    one image of that scene, with options of render/scene.py
set -euo pipefail
root=$(dirname "$(dirname "$(readlink -f "$0")")")
blender=${BLENDER:-/home/salvi/.local/opt/blender-5.2.5/blender}
lock=${GPU_LOCK:-/tmp/claude-1000/s/093289611505/scratchpad/gpu.lock}
data=$root/out/face
low=(taskset -c 0-7 nice -n 5)
mkdir -p "$data" "$(dirname "$lock")"
case $1 in
  data)
    "${low[@]}" timeout 900 "$root/build/warrior" "$data" "$2" "${CAPE:-$root/out/cape}"
    "${low[@]}" timeout 900 "$root/build/hairfilm" "$data/motion.json" "$data/hair.hairbin" \
      --strands 45000 --guides 1600 --body "$data/body.field" --head "$data/head.field" --last 1
    ;;
  render)
    png=$2
    shift 2
    flock -w 3600 "$lock" "${low[@]}" timeout 900 "$blender" -b -t 8 --factory-startup --python-exit-code 1 \
      --python "$root/render/scene.py" -- "$png" --data "$data" --threads 8 "$@" < /dev/null > "${png%.png}.log" 2>&1 ||
      { grep -B5 -A5 "Error\|Traceback" "${png%.png}.log" | tail -n 30; exit 1; }
    grep -E "RESULT|HAIR" "${png%.png}.log"
    ;;
esac
