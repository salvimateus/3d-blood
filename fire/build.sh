#!/usr/bin/env bash
# Compiles the Blood package to WebAssembly and writes dist/index.html; --wip writes dist/wip.html.
set -euo pipefail
root=$(dirname "$(readlink -f "$0")")
blood=${BLOOD:-$HOME/.blood/bin/blood}
mkdir -p "$root/build"
(cd "$root" && BLOOD_JOBS=4 "$blood" build fire.root --release --emit cdylib --target wasm32-unknown-unknown -o "$root/build/fire.wasm")
if [ -f "$root/tools/bundle.mjs" ]; then node "$root/tools/bundle.mjs" "$@"; fi
