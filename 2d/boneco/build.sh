#!/usr/bin/env bash
# Compiles the planar simulator and writes one page, dist/wip.html or the file given as argument.
set -euo pipefail
root=$(dirname "$(readlink -f "$0")")
engine=$(dirname "$root")/creature-engine
blood=${BLOOD:-$HOME/.blood/bin/blood}
mkdir -p "$root/build" "$root/dist"
(cd "$engine/sim" && "$blood" build creature.root --emit cdylib --target wasm32-unknown-unknown -o "$engine/build/creature.wasm")
CREATURE=robot /home/salvi/www/salvi/labs/3d-blood/paper-add/.venv/bin/python "$engine/tools/export2d.py"
node "$engine/tools/bundle2d.mjs" "$root" "${1:-$root/dist/wip.html}"
