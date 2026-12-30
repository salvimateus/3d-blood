#!/usr/bin/env bash
# Compiles the Blood package to WebAssembly and writes dist/index.html, or the file given as argument.
set -euo pipefail
root=$(dirname "$(readlink -f "$0")")
blood=${BLOOD:-$HOME/.blood/bin/blood}
mkdir -p "$root/build"
(cd "$root" && "$blood" build trainer.root --emit cdylib --target wasm32-unknown-unknown -o "$root/build/trainer.wasm")
node "$root/tools/bundle.mjs" "$@"
