import { describe, expect, it } from 'vitest';
import { DRONES, MODULE } from '../src/balance';
import { speedMultiplier } from '../src/combat/ewar';
import { mulberry32 } from '../src/rng';
import { DroneFleet } from '../src/sim/drones';
import { autoLogi, issueModule, tickModules } from '../src/sim/modules';
import { Ship } from '../src/sim/ship';

function far(x: number, z: number, hull = 'cruiser' as const): Ship {
  const s = new Ship(0, hull, x, z);
  s.x = x; s.z = z;
  return s;
}

describe('ewar modules', () => {
  it('web 命中后降低目标速度系数', () => {
    const a = far(-500, 0, 'frigate');
    const b = far(500, 0, 'battlecruiser');
    const ships = [a, b];
    b.id = 1;
    a.id = 0;
    a.x = 0; a.z = 0; a.heading = 0;
    b.x = 800; b.z = 0;
    const rng = mulberry32(7);
    issueModule([a], b.id, 'web');
    for (let i = 0; i < 40; i++) tickModules(ships, a, 1 / 30, rng);
    expect(b.ewar.webbed).toBeGreaterThan(0);
    expect(speedMultiplier(b.ewar)).toBeLessThan(1);
  });

  it('电容不足时 web 不生效（保留目标），来电后续上', () => {
    const a = far(0, 0, 'frigate');
    const b = far(600, 0, 'cruiser');
    b.id = 1;
    a.id = 0;
    a.cap.cap = 0;
    const rng = mulberry32(11);
    issueModule([a], b.id, 'web');
    tickModules([a, b], a, 1 / 30, rng);
    expect(b.ewar.webbed).toBe(0);
    expect(a.webTarget).toBe(b.id);
    a.cap.cap = a.cap.capMax;
    for (let i = 0; i < 60; i++) tickModules([a, b], a, 1 / 30, rng);
    expect(b.ewar.webbed).toBeGreaterThan(0);
    expect(a.cap.cap).toBeLessThan(a.cap.capMax);
  });

  it('后勤舰修补最残的友舰并消耗电容', () => {
    const logi = new Ship(0, 'frigate', 0, 0, 0, 'logi');
    const hurt = new Ship(1, 'destroyer', 300, 0);
    const ok = new Ship(2, 'destroyer', -300, 0);
    hurt.armor = hurt.profile.armor * 0.3;
    const rng = mulberry32(3);
    autoLogi([logi, hurt, ok]);
    expect(logi.logiTarget).toBe(hurt.id);
    const cap0 = logi.cap.cap;
    for (let i = 0; i < 90; i++) tickModules([logi, hurt, ok], logi, 1 / 30, rng);
    expect(hurt.armor).toBeGreaterThan(hurt.profile.armor * 0.3);
    expect(logi.cap.cap).toBeLessThan(cap0);
  });
});

describe('drone squadrons', () => {
  it('航母放出 6 架并自动索敌造成伤害', () => {
    const carrier = new Ship(0, 'carrier', 0, 0);
    const enemy = new Ship(1, 'cruiser', 900, 0);
    enemy.team = 1;
    const fleet = new DroneFleet();
    expect(fleet.spawnSquadron(carrier)).toBe(6);
    expect(fleet.aliveOf(carrier.id)).toBe(6);
    const hp0 = enemy.shield;
    let t = 0;
    let shots = 0;
    for (let i = 0; i < 600; i++) {
      t += 1 / 30;
      fleet.tick(1 / 30, [carrier, enemy], t);
      shots += fleet.eventCount;
    }
    expect(enemy.shield + enemy.armor).toBeLessThan(hp0 + enemy.profile.armor);
    expect(shots).toBeGreaterThan(0);
  });

  it('中队编成符合平衡表：4 拦截机 + 2 轰炸机', () => {
    const carrier = new Ship(0, 'carrier', 0, 0);
    const f = new DroneFleet();
    f.spawnSquadron(carrier);
    expect(f.drones.filter((d) => d.kind === 'interceptor').length).toBe(DRONES.squadron.interceptor);
    expect(f.drones.filter((d) => d.kind === 'bomber').length).toBe(DRONES.squadron.bomber);
    expect(MODULE.web.cycle).toBeGreaterThan(0);
  });
});
