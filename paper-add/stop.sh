#!/usr/bin/env bash
# Asks a training to save its checkpoint and stop. Usage: ./stop.sh <name>
set -euo pipefail
root=$(dirname "$(readlink -f "$0")")
name=${1:?usage: ./stop.sh <name>}
pid=$(cat "$root/output/$name/pid")
# The pid is the leader of its session: signal the whole group.
kill -TERM -- "-$pid"
echo "asked $name to stop; see the end of $root/output/$name/train.log"
