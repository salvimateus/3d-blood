#!/usr/bin/env bash
# Builds the figure program and the hair export. At most 3 CPU threads.
set -euo pipefail
root=$(dirname "$(dirname "$(readlink -f "$0")")")
blood=${BLOOD:-$HOME/.blood/bin/blood}
mkdir -p "$root/build"
env -C "$root" taskset -c 0-2 nice -n 10 timeout 900 "$blood" build warrior.main -o "$root/build/warrior"
if [ "${1:-}" != figure ]; then
  env -C "$root/hair" taskset -c 0-2 nice -n 10 timeout 900 "$blood" build hair.film.main -o "$root/build/hairfilm"
fi
