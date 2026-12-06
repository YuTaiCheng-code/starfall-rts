# STARFALL — Hardcore Space RTS

Three.js + TypeScript monorepo. Not an SLG: no base building, no timers — everything is real-time fleet combat, capacitor management, EWAR and warp manoeuvres.

## Layout
- `shared/` — pure simulation: three-layer HP (shield/armor/structure), angular-velocity gunnery, capacitor, EWAR, drones, mining, warp.
- `client/` — Three.js renderer, tactical HUD, star map, input, net client.
- `server/` — Node authoritative server, 30 Hz tick, snapshots, reconnect.

## Build & run
```bash
cd client && node build.mjs                 # bundle client -> client/dist
cd shared && ./node_modules/.bin/vitest run  # sim unit tests

./client/node_modules/.bin/esbuild server/src/index.ts --bundle --platform=node \
  --format=esm --external:ws --outfile=server/dist/server.mjs
node server/dist/server.mjs                  # :8787 (30 Hz authority)
python3 -m http.server 8100 --directory client/dist
```
Open `http://localhost:8100/battle.html` (add `?net` for the authoritative server).

## Controls
- LMB drag select · RMB move / attack / mine asteroid
- `1-4` formations (line/wedge/sphere/column) · `Q/W/E/R` stances
- `F` focus fire · `Z/X/C/V` EWAR modules · `TAB` star map (LMB box, RMB warp)

## Assets
Ship GLBs are CC0/CC-BY Sketchfab downloads, credited in `CREDITS.md`; binaries are excluded from git — put them under `assets/` before building.

## Docs
`docs/phase-1-combat.md` … `docs/phase-5.md` (combat math, battle, EWAR, netcode, economy/star map/perf).
