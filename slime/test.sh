#!/usr/bin/env bash
# Runs the tests of the game logic.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
exec "${BLOOD:-$HOME/.blood/bin/blood}" test --timeout 600 "$@"
