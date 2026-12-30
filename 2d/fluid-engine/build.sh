#!/usr/bin/env bash
# Usage: build.sh <game>. Compiles the engine with 2d/<game>/src into one WebAssembly module
# and writes 2d/<game>/dist/index.html and wip.html.
set -euo pipefail
engine=$(dirname "$(readlink -f "$0")")
game=${1:?game name}
blood=${BLOOD:-$HOME/.blood/bin/blood}
package="$engine/build/$game"
mkdir -p "${package:?}/src"
rm -f "${package:?}/src"/*.blood
cp "$engine"/src/*.blood "$engine/../$game"/src/*.blood "$package/src/"
cp "$engine/package.template" "$package/package.blood"
(cd "$package" && BLOOD_JOBS=3 "$blood" build fx.root --release ${BLOOD_FLAGS:-} --emit cdylib --target wasm32-unknown-unknown -o "$package/fx.wasm")
node "$engine/tools/bundle.mjs" "$game" "${@:2}"
