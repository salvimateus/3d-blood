#!/usr/bin/env bash
# Check stills of the current out/ scene, one view each few minutes to leave the computer free.
# usage: closeups.sh GAP_SECONDS NAME... (head hands ground back)
set -euo pipefail
root=$(dirname "$(dirname "$(readlink -f "$0")")")
blender=${BLENDER:-/home/salvi/.local/opt/blender-5.2.5/blender}
gap=$1
shift
for name in "$@"; do
  case $name in
    head) view="0.34 1.70 1.15 0.07 1.60 0.0 30" ;;
    hands) view="-1.05 1.20 1.00 -0.34 0.93 0.13 24" ;;
    ground) view="-0.35 0.62 1.55 -0.14 0.12 0.10 30" ;;
    back) view="1.35 1.80 -1.20 0.0 1.36 -0.05 32" ;;
    *) echo "unknown view $name" >&2; exit 1 ;;
  esac
  sleep "$gap"
  # shellcheck disable=SC2086
  taskset -c 0-2 nice -n 10 timeout 900 "$blender" -b -t 3 --factory-startup --python-exit-code 1 \
    --python "$root/render/scene.py" -- "$root/out/close-$name.png" --view $view > "$root/out/close-$name.log" 2>&1
  grep RESULT "$root/out/close-$name.log"
done
