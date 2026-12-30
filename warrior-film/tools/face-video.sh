#!/usr/bin/env bash
# Three seconds of the film on a fixed close camera: a blink and the head turn, to judge the face in
# motion. Needs tools/prepare.sh first. Skips the frames that exist. usage: face-video.sh
set -euo pipefail
root=$(dirname "$(dirname "$(readlink -f "$0")")")
blender=${BLENDER:-/home/salvi/.local/opt/blender-5.2.5/blender}
lock=${GPU_LOCK:-/tmp/claude-1000/s/093289611505/scratchpad/gpu.lock}
film=$root/out/film2
png=$film/face-video
first=36
last=107
mkdir -p "$png" "$(dirname "$lock")"
flock -w 7200 "$lock" taskset -c 0-7 nice -n 5 timeout 1800 "$blender" -b -t 8 --factory-startup --python-exit-code 1 \
  --python "$root/render/scene.py" -- "$png" --film "$film" --frames "$first" "$last" --threads 8 \
  --size 768 432 --samples 64 --view 0.23 1.665 0.74 0.012 1.648 0.02 24 < /dev/null > "$film/face-video.log" 2>&1
timeout 600 taskset -c 0-7 ffmpeg -nostdin -y -loglevel error -threads 4 -framerate 24 -start_number "$first" -i "$png/%05d.png" \
  -c:v libx264 -preset slow -crf 17 -pix_fmt yuv420p -movflags +faststart "$root/dist/wip-face.mp4"
echo "$root/dist/wip-face.mp4"
