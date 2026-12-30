#!/bin/bash
# Repeats the whole result: build, simulation, intersection check, render and encode.
set -e
root="$(dirname "$(readlink -f "$0")")"
blood=/home/salvi/.blood/bin/blood
env -C "$root" nice -n 10 "$blood" build cloth.main -o build/cloth
cp "$root/build/cloth" "$root/build/cloth-render"
BLOOD_THREADS=12 nice -n 10 timeout 7200 "$root/build/cloth" sim "$root/out/sim" 256 18 300 3 2> "$root/out/sim.log"
BLOOD_THREADS=12 nice -n 10 timeout 3600 "$root/build/cloth" check "$root/out/sim" 256 18 0 299 1 2> "$root/out/check.log"
bash "$root/render.sh" 12 2> "$root/out/render.log"
bash "$root/encode.sh"
