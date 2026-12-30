#!/usr/bin/env bash
# The three close-ups of the face in the light of the film, at 1080p pixel density, joined in one
# image. Uses the scene of out/face. usage: face-film.sh OUT_PNG
set -euo pipefail
root=$(dirname "$(dirname "$(readlink -f "$0")")")
out=$root/out/face
# Front, three quarter and profile to the head, which is turned at second 9.6.
for view in "front 0.393 1.660 0.668" "34 -0.151 1.660 0.747" "side -0.631 1.660 0.390"; do
  read -r name x y z <<< "$view"
  bash "$root/tools/face.sh" render "$out/f-$name.png" --size 1920 1080 --crop 600 0 1320 1080 \
    --view "$x" "$y" "$z" 0.020 1.655 0.017 24 > /dev/null
done
timeout 100 taskset -c 0-7 python3 -I - "$1" "$out/f-front.png" "$out/f-34.png" "$out/f-side.png" <<'PY'
import sys
from PIL import Image
images = [Image.open(n).convert("RGB") for n in sys.argv[2:]]
w, h = images[0].size
sheet = Image.new("RGB", (w * len(images) + 8 * (len(images) - 1), h))
for k, image in enumerate(images):
    sheet.paste(image, (k * (w + 8), 0))
sheet.save(sys.argv[1])
PY
echo "$1"
