#!/usr/bin/env bash
# Compiles the Blood package to WebAssembly and writes dist/index.html, or the file given as argument.
# The policy and the clips come from tools/export_policy.py (build/game).
set -euo pipefail
root=$(dirname "$(readlink -f "$0")")
blood=${BLOOD:-$HOME/.blood/bin/blood}
mkdir -p "$root/build"
(cd "$root/sim" && "$blood" build add.root --emit cdylib --target wasm32-unknown-unknown -o "$root/build/add.wasm")
node "$root/tools/bundle.mjs" "$@"
