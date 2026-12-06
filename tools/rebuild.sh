set -euo pipefail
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
  npx gltf-transform optimize "$SRC" "$OUT/${KEY}.glb" --compress quantize --texture-size 64 --simplify false --instance true --flatten false >/dev/null
  npx gltf-transform optimize "$SRC" "$OUT/${KEY}_LOD1.glb" --compress quantize --texture-size 64 --simplify-ratio 0.12 --simplify-error 0.03 --instance true --flatten false >/dev/null
  npx gltf-transform optimize "$SRC" "$OUT/${KEY}_LOD2.glb" --compress quantize --texture-size 64 --simplify-ratio 0.03 --simplify-error 0.06 --instance true --flatten false >/dev/null
  echo "OPT $KEY"
done
