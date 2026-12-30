#!/bin/bash
# render.sh [THREADS]: render every simulated frame, and wait for frames that the simulation has not written yet.
root="$(dirname "$(readlink -f "$0")")"
threads="${1:-12}"
total=300
deadline=$((SECONDS + 10800))
while [ "$SECONDS" -lt "$deadline" ]; do
  last=-1
  while [ -f "$root/out/sim/$((10001 + last)).bin" ]; do last=$((last + 1)); done
  if [ "$last" -ge 0 ]; then
    BLOOD_THREADS="$threads" nice -n 10 "$root/build/cloth-render" render "$root/out/sim" "$root/out/frames" 256 18 0 "$last" 1 1920 1080 48 || exit 1
  fi
  [ "$last" -ge $((total - 1)) ] && exit 0
  sleep 15
done
exit 1
