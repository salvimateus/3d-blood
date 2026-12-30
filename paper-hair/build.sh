#!/usr/bin/env bash
# Compiles the Blood package to WebAssembly and writes dist/index.html, or the file given as argument.
# A second argument marks a page in progress: ./build.sh dist/wip.html "o que mudou"
set -euo pipefail
root=$(dirname "$(readlink -f "$0")")
blood=${BLOOD:-$HOME/.blood/bin/blood}
mkdir -p "$root/build"
"$blood" -V >/dev/null 2>&1 || true
(cd "$root" && "$blood" build hair.demo.root --emit cdylib --target wasm32-unknown-unknown -o "$root/build/hair.wasm")
node "$root/tools/bundle.mjs" "$@"
