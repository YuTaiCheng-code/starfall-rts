import * as THREE from 'three';
import type { DroneFleet } from '../../../shared/src/sim/drones';
import type { Ship } from '../../../shared/src/sim/ship';
import type { World } from '../../../shared/src/sim/world';
import type { Fx } from './fx';

/**
 * 模拟 → 视觉的事件总线。所有"临时对象"都在这里复用，
 * update 里只 set 数值、绝不 new —— 遵守零 GC 的帧预算约定。
 */
export class FxBus {
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private t = 0;

  /** 舰炮与无人机弹道：每 tick 的命中事件转成 0.14s 的生命周期面片 */
  shots(world: World, fx: Fx, cam: THREE.Vector3): void {
    for (let i = 0; i < world.eventCount; i++) {
      const e = world.events[i];
      if (!e) continue;
      const from = world.ships[e.fromId];
      const to = world.ships[e.toId];
      if (!from || !to) continue;
      this.a.set(from.x, 10, from.z);
      this.b.set(to.x, 10, to.z);
      // 武器表现按型号分流：导弹=蓝色曲线小点；轨道炮=黄色直线小点；其余=蓝色脉冲线
      if (from.modelId === 'KV095' || from.modelId === 'SC890') fx.spawnMissile(this.a, this.b, e.hit);
      else if (from.modelId === 'DR500') fx.spawnRail(this.a, this.b, e.hit);
      else fx.spawnPulse(this.a, this.b, e.hit, cam);
    }
    const d: DroneFleet = world.drones;
    for (let i = 0; i < d.eventCount; i++) {
      const e = d.events[i];
      if (!e) continue;
      this.a.set(e.x1, 9, e.z1);
      this.b.set(e.x2, 9, e.z2);
      fx.spawnPulse(this.a, this.b, e.hit, cam);
    }
  }

  /** 电子战与后勤的可视反馈：缠绕环（青）、标记环（琥珀）、干扰闪（红）、后勤光缆 */
  ewar(ships: Ship[], fx: Fx, cam: THREE.Vector3, dt: number): void {
    this.t += dt;
    if (this.t < 0.5) return;
    this.t = 0;
    for (const s of ships) {
      if (!s.alive) continue;
      if (s.ewar.webbed > 0) fx.spawnRing(s.x, s.z, 0x35d0c0, s.profile.length * 0.34, 0.45);
      if (s.ewar.painted > 0) fx.spawnRing(s.x, s.z, 0xffb000, s.profile.length * 0.28, 0.4);
      if (s.ewar.jammed > 0) fx.spawnRing(s.x, s.z, 0xff4d3d, s.profile.length * 0.44, 0.3);
      if (s.logiTarget < 0) continue;
      const tar = ships[s.logiTarget];
      if (!tar || !tar.alive) continue;
      this.a.set(s.x, 0, s.z);
      this.b.set(tar.x, 0, tar.z);
      fx.spawnTether(this.a, this.b, 0x35d0c0, cam);
    }
  }
}
