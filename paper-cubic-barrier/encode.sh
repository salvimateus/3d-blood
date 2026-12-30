#!/bin/bash
# Encodes out/frames into dist/cloth.mp4.
set -e
root="$(dirname "$(readlink -f "$0")")"
mkdir -p "$root/dist"
/home/salvi/.local/bin/ffmpeg -v error -y -framerate 30 -start_number 10000 -i "$root/out/frames/%05d.ppm" \
  -c:v libx264 -preset slow -crf 17 -pix_fmt yuv420p -color_primaries bt709 -color_trc bt709 -colorspace bt709 \
  -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" -movflags +faststart -an "$root/dist/cloth.mp4"
