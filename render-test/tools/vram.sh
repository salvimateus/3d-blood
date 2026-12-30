#!/usr/bin/env bash
# Usage: render-vram.sh LOG COMMAND...
# Runs COMMAND, samples the total GPU memory each 0.5 s and writes "idle peak delta" (MiB) to LOG.
log=$1
shift
read_mem() { nvidia-smi --query-gpu=memory.used --format=csv,noheader,nounits; }
idle=$(read_mem)
peak=$idle
"$@" < /dev/null &
pid=$!
while kill -0 "$pid" 2> /dev/null; do
  now=$(read_mem)
  if [ "$now" -gt "$peak" ]; then peak=$now; fi
  sleep 0.5
done
wait "$pid"
code=$?
echo "idle=$idle peak=$peak delta=$((peak - idle))" > "$log"
exit $code
