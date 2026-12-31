#!/usr/bin/env bash
# Trains the four skills of a planar creature one after the other, each for the given hours.
# Usage: CREATURE=robot ./skills.sh <movement checkpoint> <hours each>
set -euo pipefail
root=$(dirname "$(readlink -f "$0")")
move=${1:?movement checkpoint}
hours=${2:?hours for each skill}
for skill in crouch jump punch kick; do
    "$root/train.sh" "skill_$skill" --skill "$skill" --task 1.0 --push 0.003 --start "$move" --samples 600e6 --hours "$hours"
    # The next one starts when this one ends.
    for _ in $(seq 1 400); do
        if grep -qE "^finished|^stopped|Traceback" "$root/output/skill_$skill/train.log"; then break; fi
        sleep 10
    done
done
