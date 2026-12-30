#!/usr/bin/env bash
# Everything the final render reads, in out/film: scene, one pose file per frame and the hair of
# the whole shot, corrected so that no strand goes through the character or the cape. CPU only,
# 3 threads. usage: prepare.sh [CAPE_DIR] [FILM_DIR]
set -euo pipefail
root=$(dirname "$(dirname "$(readlink -f "$0")")")
blender=${BLENDER:-/home/salvi/.local/opt/blender-5.2.5/blender}
capes=${1:-$root/out/cape}
out=${2:-$root/out/film2}
low=(taskset -c 0-2 nice -n 10)
mkdir -p "$out"
"${low[@]}" timeout 900 "$root/build/warrior" film "$out" "$capes"
"${low[@]}" timeout 3600 "$root/build/hairfilm" "$out/motion.json" "$out/hair.hairbin" \
  --strands 45000 --guides 1600 --body "$out/body.field" --head "$out/head.field" --capes "$capes"
# Three workers, one third of the frames each.
pids=()
for part in 0 1 2; do
  "${low[@]}" timeout 3600 "$blender" -b -t 1 --factory-startup --python-exit-code 1 \
    --python "$root/tools/fix_hair.py" -- "$out" "$part" 3 > "$out/fix-$part.log" 2>&1 &
  pids+=("$!")
done
for pid in "${pids[@]}"; do
  wait "$pid"
done
"${low[@]}" timeout 300 "$blender" -b -t 1 --factory-startup --python-exit-code 1 \
  --python "$root/tools/fix_hair.py" -- "$out" report > "$out/fix-report.log" 2>&1
grep REPORT "$out/fix-report.log"
