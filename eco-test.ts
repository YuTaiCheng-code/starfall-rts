import { World } from './shared/src/sim/world';
import { spawnScenario } from './shared/src/sim/scenario';
const w = new World(1);
spawnScenario(w, 7);
for (let i = 0; i < 30 * 90; i++) w.tick(1 / 30);
console.log('ore', w.economy.ore);
for (const s of w.ships.filter((x) => x.variant === 'miner')) console.log('pre', s.id, s.x|0, s.z|0, s.minePhase, s.fieldId);
w.tick(1/30);
for (const s of w.ships.filter((x) => x.variant === 'miner')) console.log('post', s.id, s.x|0, s.z|0, s.minePhase, s.fieldId);
for (const s of w.ships.filter((s) => s.variant === 'miner')) {
  console.log('idx', w.ships.indexOf(s), s.id, s.team, Math.round(s.x), Math.round(s.z), s.minePhase, s.fieldId, Math.round(s.cargo), Math.round(s.throttle*100), s.variant, s.warpT, s.alive);
}
