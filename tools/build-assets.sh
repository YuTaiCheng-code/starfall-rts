#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
ROOT=../assets/models
OUT=$ROOT/runtime
mkdir -p "$OUT"
declare -A MAP=(
  [Frigate_AH350]=paris_class_heavy_frigate_-_halo
  [Destroyer_KV091]=homeworld_-_taiidan_destroyer
  [Cruiser_NX770]=space_battleship_aquamarine
  [Battlecruiser_DR500]=homeworld_-_vaygr_battlecruiser
  [Carrier_SC880]=carrier_spaceship
)
for KEY in "${!MAP[@]}"; do
  SRC="$ROOT/${MAP[$KEY]}.glb"
  echo "=== $KEY"
  if [ ! -f "$OUT/${KEY}.glb" ]; then
    npx gltf-transform optimize "$SRC" "$OUT/${KEY}.glb" \
      --compress quantize --texture-size 1024 --simplify false --instance true --flatten false
  fi
  if [ ! -f "$OUT/${KEY}_LOD1.glb" ]; then
    npx gltf-transform optimize "$SRC" "$OUT/${KEY}_LOD1.glb" \
      --compress quantize --texture-size 512 --simplify-ratio 0.12 --simplify-error 0.03 --instance true --flatten false
  fi
  ls -lh "$OUT/${KEY}.glb" "$OUT/${KEY}_LOD1.glb" | awk '{print $5, $9}'
done
echo ALL_DONE
