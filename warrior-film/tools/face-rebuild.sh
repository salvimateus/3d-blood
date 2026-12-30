#!/usr/bin/env bash
# Cage, program and the face scene at second 9.6, then front, three quarter and profile views in the
# studio, joined in one sheet. usage: face-rebuild.sh SHEET_PNG
set -euo pipefail
root=$(dirname "$(dirname "$(readlink -f "$0")")")
low=(taskset -c 0-7 nice -n 5)
sheet=$1
out=$root/out/face
"${low[@]}" timeout 600 python3 -I "$root/tools/face_cage.py" "$out/cage.png" 2 --blood "$root/src/face_cage.blood" > /dev/null
env -C "$root" "${low[@]}" timeout 900 "$HOME/.blood/bin/blood" build warrior.main -o "$root/build/warrior"
bash "$root/tools/face.sh" data 9.6 > "$out/data.log" 2>&1
for view in "front 0.393 1.660 0.668" "34 -0.151 1.660 0.747" "side -0.631 1.660 0.390"; do
  read -r name x y z <<< "$view"
  bash "$root/tools/face.sh" render "$out/s-$name.png" --studio --no-hair --size 1920 1080 --crop 600 0 1320 1080 \
    --view "$x" "$y" "$z" 0.020 1.655 0.017 24 --samples 192 > /dev/null
done
"${low[@]}" timeout 100 python3 -I - "$sheet" "$out/s-front.png" "$out/s-34.png" "$out/s-side.png" <<'PY'
import sys
from PIL import Image
images = [Image.open(n).convert("RGB") for n in sys.argv[2:]]
w, h = images[0].size
sheet = Image.new("RGB", (w * len(images), h))
for k, image in enumerate(images):
    sheet.paste(image, (k * w, 0))
sheet.save(sys.argv[1])
PY
echo "$sheet"
