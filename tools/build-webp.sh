#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
ROOT=../assets/models
OUT=$ROOT/runtime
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
  npx gltf-transform optimize "$SRC" "$OUT/${KEY}.glb" \
    --compress quantize --texture-compress webp --texture-size 1024 --simplify false --instance true --flatten false
  npx gltf-transform optimize "$SRC" "$OUT/${KEY}_LOD1.glb" \
    --compress quantize --texture-compress webp --texture-size 512 --simplify-ratio 0.12 --simplify-error 0.03 --instance true --flatten false
  npx gltf-transform optimize "$SRC" "$OUT/${KEY}_LOD2.glb" \
    --compress quantize --texture-compress webp --texture-size 256 --simplify-ratio 0.03 --simplify-error 0.06 --instance true --flatten false
  ls -lh "$OUT/${KEY}.glb" "$OUT/${KEY}_LOD1.glb" "$OUT/${KEY}_LOD2.glb" | awk '{print $5, $9}'
done
