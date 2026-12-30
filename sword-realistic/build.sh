#!/usr/bin/env bash
# Compiles the Blood package to WebAssembly and writes dist/index.html.
set -euo pipefail
root=$(dirname "$(readlink -f "$0")")
blood=${BLOOD:-$HOME/.blood/bin/blood}
mkdir -p "$root/build"
(cd "$root" && "$blood" build sword.root --emit cdylib --target wasm32-unknown-unknown -o "$root/build/sword.wasm")
node "$root/tools/bundle.mjs"
