#!/usr/bin/env bash
# Compiles the Blood package and writes a page. argv: [output, default dist/wip.html] [note of the page in progress]
set -euo pipefail
root=$(dirname "$(readlink -f "$0")")
blood=${BLOOD:-$HOME/.blood/bin/blood}
mkdir -p "$root/build"
(cd "$root" && "$blood" build slime.root --emit cdylib --target wasm32-unknown-unknown -o "$root/build/slime.wasm")
node "$root/tools/bundle.mjs" "$@"
