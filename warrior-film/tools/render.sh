#!/usr/bin/env bash
# The final film: 240 frames of 1920x1080 with motion blur, then dist/warrior2.mp4.
# Run tools/prepare.sh first. Start this only when the GPU is free.
#
# Waits for the GPU lock, keeps it for the render, and writes one PNG for each frame. A frame that
# exists is not rendered again, so the same command continues an interrupted render. Delete
# out/film/png to render all frames again. Log: out/film/render.log.
# usage: render.sh [FILM_DIR] [OUTPUT_MP4]
set -euo pipefail
root=$(dirname "$(dirname "$(readlink -f "$0")")")
blender=${BLENDER:-/home/salvi/.local/opt/blender-5.2.5/blender}
lock=${GPU_LOCK:-/tmp/claude-1000/s/093289611505/scratchpad/gpu.lock}
film=${1:-$root/out/film2}
final=${2:-$root/dist/warrior2.mp4}
png=$film/png
log=$film/render.log
low=(taskset -c 0-7 nice -n 10)
frames=240

[[ -f $film/hair.hairbin && -f $film/scene.bin ]] || { echo "no film data: run tools/prepare.sh" >&2; exit 1; }
[[ $(find "$film/fix" -name '*.json' | wc -l) -eq $frames ]] || { echo "the hair correction is not complete: run tools/prepare.sh" >&2; exit 1; }
mkdir -p "$png" "$(dirname "$lock")"
# A frame that was being written when a run stopped.
find "$png" -name '*.partial.png' -delete
count() { find "$png" -name '[0-9]*.png' ! -name '*.partial.png' | wc -l; }

# Up to three starts: a GPU error stops Blender, and the next start skips the finished frames.
for attempt in 1 2 3; do
  [[ $(count) -ge $frames ]] && break
  echo "$(date -Is) start $attempt, $(count)/$frames frames done, waiting for the GPU lock" >> "$log"
  status=0
  flock -w 43200 -E 75 "$lock" "${low[@]}" timeout 28800 "$blender" -b -t 8 --factory-startup \
    --python-exit-code 1 --python "$root/render/scene.py" -- "$png" --film "$film" --size 1920 1080 --threads 8 \
    < /dev/null >> "$log" 2>&1 || status=$?
  echo "$(date -Is) Blender ended with status $status, $(count)/$frames frames done" >> "$log"
  if [[ $status -eq 75 ]]; then
    echo "the GPU lock stayed busy for 12 hours" >&2
    exit 75
  fi
done

if [[ $(count) -lt $frames ]]; then
  echo "only $(count) of $frames frames: see $log" >&2
  exit 1
fi
"${low[@]}" timeout 1800 ffmpeg -nostdin -y -loglevel error -threads 3 -framerate 24 -i "$png/%05d.png" \
  -c:v libx264 -preset slow -crf 16 -pix_fmt yuv420p -movflags +faststart "$film/warrior.partial.mp4"
mv "$film/warrior.partial.mp4" "$final"
echo "$(date -Is) wrote $final" | tee -a "$log"
