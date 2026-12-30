#!/usr/bin/env bash
# Usage: retina-run.sh JOBS LOG
# Runs the Retina scene program on the CPU Vulkan driver of Mesa (lavapipe): WSL has no other one.
root=$(dirname "$(dirname "$(readlink -f "$0")")")
cd "$root/third_party/retina" || exit 1
VK_ICD_FILENAMES=/usr/share/vulkan/icd.d/lvp_icd.json timeout 14400 ./salida/rendertest "$root/scene" "$1" < /dev/null > "$2" 2>&1
