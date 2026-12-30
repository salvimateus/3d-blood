#!/usr/bin/env bash
# Usage: run-cycles.sh LOCK_WAIT_SECONDS
# All the Cycles measurements in one Blender process, under the GPU lock.
# Writes work/cycles/*.exr, work/cycles.log and work/cycles-vram.txt. Exit code 75: the lock stayed busy.
root=$(dirname "$(dirname "$(readlink -f "$0")")")
lock=/tmp/claude-1000/s/093289611505/scratchpad/gpu.lock
blender=/home/salvi/.local/opt/blender-5.2.5/blender
mkdir -p "$root/work/cycles"

jobs="$root/work/cycles-jobs.json"
{
  echo '['
  # The first job pays for the kernel load and the BVH.
  echo "{\"frame\": 0, \"samples\": 4, \"out\": \"$root/work/cycles/warm.exr\"},"
  for spp in 16 64 128 256 512 1024; do
    echo "{\"frame\": 0, \"samples\": $spp, \"seed\": 1, \"out\": \"$root/work/cycles/exact_$spp.exr\"},"
  done
  for spp in 64 256 1024; do
    echo "{\"frame\": 0, \"samples\": $spp, \"seed\": 1, \"adaptive\": 0.01, \"out\": \"$root/work/cycles/adaptive_$spp.exr\"},"
  done
  for spp in 16 64 128 256; do
    echo "{\"frame\": 0, \"samples\": $spp, \"seed\": 1, \"denoise\": true, \"out\": \"$root/work/cycles/clean_$spp.exr\"},"
  done
  for f in 0 1 2 3 4 5 6 7 8 9; do
    echo "{\"frame\": $f, \"samples\": 128, \"seed\": $f, \"denoise\": true, \"out\": \"$root/work/cycles/seq_$f.exr\"},"
  done
  echo "{\"frame\": 0, \"samples\": 4096, \"seed\": 7, \"out\": \"$root/work/cycles/reference.exr\"}"
  echo ']'
} > "$jobs"

flock -E 75 -w "$1" "$lock" bash "$root/tools/vram.sh" "$root/work/cycles-vram.txt" \
  timeout 3600 "$blender" -b --factory-startup --python-exit-code 1 --python "$root/cycles/scene.py" -- "$jobs" \
  > "$root/work/cycles.log" 2>&1
