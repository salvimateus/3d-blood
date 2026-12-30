#!/usr/bin/env bash
# The movement preview (Workbench, 640x360, 24 fps) of the whole shot, then dist/wip.mp4.
# usage: preview.sh [CAPE_DIR]
set -euo pipefail
root=$(dirname "$(dirname "$(readlink -f "$0")")")
blender=${BLENDER:-/home/salvi/.local/opt/blender-5.2.5/blender}
capes=${1:-$root/out/cape}
out=$root/out/preview
low=(taskset -c 0-2 nice -n 10)
mkdir -p "$out/frames"
"${low[@]}" timeout 900 "$root/build/warrior" "$out" 0.0 "$capes"
"${low[@]}" timeout 900 "$root/build/warrior" motion "$out"
"${low[@]}" timeout 900 "$root/build/hairfilm" "$out/motion.json" "$out/hair.hairbin" --strands 2500 --guides 1600 --body "$out/body.field"
"${low[@]}" timeout 2400 "$blender" -b -t 3 --factory-startup --python-exit-code 1 \
  --python "$root/render/preview.py" -- "$capes" "$out/frames" > "$out/preview.log" 2>&1
"${low[@]}" timeout 600 ffmpeg -nostdin -y -loglevel error -threads 3 -framerate 24 -i "$out/frames/%05d.png" \
  -c:v libx264 -pix_fmt yuv420p -crf 20 "$out/wip.mp4"
mv "$out/wip.mp4" "$root/dist/wip.mp4"
grep PREVIEW "$out/preview.log"
