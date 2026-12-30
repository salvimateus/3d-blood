#!/usr/bin/env bash
# Exports the published walk and run policies with the given skills, for the page.
# Usage: tools/export_skills.sh <output folder> [skill ...]   A skill takes output/skill_<name>/model.pt.
set -euo pipefail
root=$(dirname "$(dirname "$(readlink -f "$0")")")
out=${1:?usage: tools/export_skills.sh <output folder> [skill ...]}
shift
roles="idle=idle,walk=walk,run=run"
args=()
for name in "$@"; do
    # The get-up has a policy and no button.
    [ "$name" = getup ] || roles="$roles,$name=skill_$name"
    args+=(--skill "$name=$root/output/skill_$name/model.pt")
done
ADD_LIB="$root/build/libadd.so" OMP_NUM_THREADS=4 nice -n 10 "$root/.venv/bin/python" "$root/tools/export_policy.py" \
    --model "$root/output/move4/published.pt" --run-model "$root/output/runcmd3/model_000750.pt" \
    --clips idle:0:a,walk:0:at,run:0:at,skill_jump:0,skill_crouch:0,skill_punch:0,skill_kick:0,skill_getup_faceup:0:cg,skill_getup_facedown:0:cg,skill_getup_left:0:cg,skill_getup_right:0:cg --roles "$roles" \
    --gait corre --notice "${NOTICE:-Ao correr, ele ainda cai às vezes.}" --out "$out" "${args[@]}"
