import * as THREE from 'three';
import type { Ship } from '../../../shared/src/sim/ship';
import type { ModuleKind } from '../../../shared/src/balance';
import type { World } from '../../../shared/src/sim/world';
import type { ShipView } from './fleet';
import { MODELS, HULLS, type Formation, type Stance, type ModelId } from '../../../shared/src/balance';
import { isUnlocked } from '../progression';

const isUnlockedStarter = (id: ModelId): boolean => isUnlocked(id);

const NAMES: Record<string, string> = {
  frigate: 'FRIG', destroyer: 'DEST', cruiser: 'CRUI', battlecruiser: 'BCRU', carrier: 'CARR',
};

/**
 * HUD 只负责把权威状态翻译成 DOM 文本 / 条形宽度。
 * 文本节流到 4Hz，条形每帧写 width（不建对象、不写 innerHTML）。
 */
export class Hud {
  hoverId = -1;
  private readonly selList = document.getElementById('selList') as HTMLElement;
  private readonly selN = document.getElementById('selN') as HTMLElement;
  private readonly frN = document.getElementById('frN') as HTMLElement;
  private readonly hoN = document.getElementById('hoN') as HTMLElement;
  private readonly frB = document.getElementById('frB') as HTMLElement;
  private readonly hoB = document.getElementById('hoB') as HTMLElement;
  private readonly clock = document.getElementById('clock') as HTMLElement;
  private readonly tgt = document.getElementById('tgt') as HTMLElement;
  private readonly tgName = document.getElementById('tgName') as HTMLElement;
  private readonly tgClass = document.getElementById('tgClass') as HTMLElement;
  private readonly tgS = document.getElementById('tgS') as HTMLElement;
  private readonly tgA = document.getElementById('tgA') as HTMLElement;
  private readonly tgT = document.getElementById('tgT') as HTMLElement;
  private readonly tgC = document.getElementById('tgC') as HTMLElement;
  private readonly tgSV = document.getElementById('tgSV') as HTMLElement;
  private readonly tgAV = document.getElementById('tgAV') as HTMLElement;
  private readonly tgTV = document.getElementById('tgTV') as HTMLElement;
  private readonly tgCV = document.getElementById('tgCV') as HTMLElement;
  private readonly tgStat = document.getElementById('tgStat') as HTMLElement;
  private readonly tgBase = document.getElementById('tgBase') as HTMLElement;
  private readonly tgRows = document.querySelector('#tgt .rows') as HTMLElement | null;
  private readonly proj = new THREE.Vector3();
  private readonly rows = new Map<number, { name: HTMLElement; s: HTMLElement; a: HTMLElement; t: HTMLElement; v: HTMLElement }>();
  private sig = '';

  constructor() {
    document.querySelectorAll<HTMLElement>('.ob').forEach((el) => {
      el.addEventListener('click', () => { el.blur(); });
    });
  }

  bindOrders(
    onFormation: (f: Formation) => void,
    onStance: (s: Stance) => void,
    onModule: (k: ModuleKind) => void,
  ): void {
    document.querySelectorAll<HTMLElement>('.ob[data-f]').forEach((el) => {
      el.addEventListener('click', () => onFormation(el.dataset.f as Formation));
      el.style.pointerEvents = 'auto';
    });
    document.querySelectorAll<HTMLElement>('.ob[data-s]').forEach((el) => {
      el.addEventListener('click', () => onStance(el.dataset.s as Stance));
      el.style.pointerEvents = 'auto';
    });
    document.querySelectorAll<HTMLElement>('.ob[data-e]').forEach((el) => {
      el.addEventListener('click', () => onModule(el.dataset.e as ModuleKind));
      el.style.pointerEvents = 'auto';
    });
  }

  bindSelectAll(cb: () => void): void {
    document.getElementById('selAll')?.addEventListener('click', cb);
  }

  setFormation(f: Formation): void {
    document.querySelectorAll<HTMLElement>('.ob[data-f]').forEach((el) => {
      el.classList.toggle('on', el.dataset.f === f);
    });
  }

  setStance(s: Stance): void {
    document.querySelectorAll<HTMLElement>('.ob[data-s]').forEach((el) => {
      el.classList.toggle('on', el.dataset.s === s);
    });
  }

/** 左上角矿物资材滚动计数器 */
  updateOre(ore: number, hostile: number, rate: number): void {
    const v = document.getElementById('oreVal');
    const r = document.getElementById('oreRate');
    const f = document.getElementById('oreFoe');
    if (v) v.textContent = String(Math.round(ore)).padStart(5, '0');
    if (r) r.textContent = `${rate > 0 ? '+' : ''}${rate.toFixed(0)}/s`;
    if (f) f.textContent = String(Math.round(hostile)).padStart(5, '0');
  }

  /** 联机链路状态（右上角）：在线青色、重连琥珀 */
  updateNet(text: string, ok: boolean): void {
    const el = document.getElementById('netLine');
    if (!el) return;
    el.textContent = text;
    el.style.color = ok ? '#35d0c0' : '#ffb000';
  }

  updateDrones(alive: number, total: number): void {
    const el = document.getElementById('drN');
    if (el) el.textContent = `${alive}/${total}`;
  }

  updateForce(fr: number, ho: number, frMax: number, hoMax: number): void {
    this.frN.textContent = String(fr);
    this.hoN.textContent = String(ho);
    this.frB.style.width = `${(fr / Math.max(1, frMax)) * 100}%`;
    this.hoB.style.width = `${(ho / Math.max(1, hoMax)) * 100}%`;
  }

  updateClock(sec: number): void {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    this.clock.textContent = `T+${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  renderSelection(ships: Ship[]): void {
    this.selN.textContent = `${ships.length} UNITS`;
    const key = ships.map((s) => s.id).join(',');
    if (key === this.sig) {
      for (const s of ships) this.paintRow(s);
      return;
    }
    this.sig = key;
    this.rows.clear();
    this.selList.innerHTML = '';
    if (!ships.length) {
      const d = document.createElement('div');
      d.className = 'empty';
      d.textContent = 'NO UNITS — 拖拽框选你的军团';
      this.selList.appendChild(d);
      return;
    }
    for (const s of ships.slice(0, 9)) {
      const row = document.createElement('div');
      row.className = 'u';
      const n = document.createElement('span');
      n.className = 'n';
      n.textContent = `${NAMES[s.hull]} ${String(s.id).padStart(2, '0')}`;
      const hp = document.createElement('div');
      hp.className = 'hp';
      const sEl = document.createElement('i'); sEl.className = 's'; sEl.style.width = '0%';
      const aEl = document.createElement('i'); aEl.className = 'a'; aEl.style.width = '0%';
      const tEl = document.createElement('i'); tEl.className = 't'; tEl.style.width = '0%';
      hp.append(sEl, aEl, tEl);
      const v = document.createElement('span');
      v.className = 'v';
      row.append(n, hp, v);
      this.selList.appendChild(row);
      this.rows.set(s.id, { name: n, s: sEl, a: aEl, t: tEl, v });
      this.paintRow(s);
    }
  }

  private paintRow(s: Ship): void {
    const r = this.rows.get(s.id);
    if (!r) return;
    const pS = s.shield / s.profile.shield;
    const pA = s.armor / s.profile.armor;
    const pT = s.structure / s.profile.structure;
    r.s.style.width = `${pS * 33.3}%`;
    r.s.style.left = '0%';
    r.a.style.width = `${pA * 33.3}%`;
    r.a.style.left = `${pS * 33.3}%`;
    r.t.style.width = `${pT * 33.3}%`;
    r.t.style.left = `${(pS + pA) * 33.3}%`;
    const hpp = ((pS * s.profile.shield + pA * s.profile.armor + pT * s.profile.structure) /
      (s.profile.shield + s.profile.armor + s.profile.structure)) * 100;
    r.v.textContent = `${hpp.toFixed(0)}%`;
    r.name.style.color = hpp > 60 ? '#35d0c0' : hpp > 25 ? '#ffb000' : '#ff4d3d';
  }

  showTarget(s: Ship | null): void {
    if (!s) { this.tgt.style.display = 'none'; this.hoverId = -1; return; }
    this.tgt.classList.remove('mother');
    if (this.tgRows) this.tgRows.style.display = '';
    if (this.tgt.style.display !== 'block') this.tgt.style.display = 'block';
    this.hoverId = s.id;
    const md = MODELS[s.modelId];
    this.tgName.textContent = `TGT · ${md.name} ${String(s.id).padStart(2, '0')}`;
    this.tgClass.textContent = `${HULLS[s.hull].label.toUpperCase()} · ${md.role} · SIG ${s.signature.toFixed(0)}M`;
    this.tgBase.textContent = `BASE SHD ${md.shield} ARM ${md.armor} STR ${md.structure} · SPD ${md.speed} · RNG ${(md.range / 1000).toFixed(1)}K · ${md.turrets}×${md.turret.toUpperCase()}`;
    const pS = s.shield / s.shieldMax;
    const pA = s.armor / s.armorMax;
    const pT = s.structure / s.structureMax;
    this.tgS.style.width = `${pS * 100}%`;
    this.tgA.style.width = `${pA * 100}%`;
    this.tgT.style.width = `${pT * 100}%`;
    this.tgC.style.width = `${s.capPercent * 100}%`;
    this.tgSV.textContent = `${(pS * 100).toFixed(0)}%`;
    this.tgAV.textContent = `${(pA * 100).toFixed(0)}%`;
    this.tgTV.textContent = `${(pT * 100).toFixed(0)}%`;
    this.tgCV.textContent = `${(s.capPercent * 100).toFixed(0)}%`;
    const tags: string[] = [];
    if (s.ewar.jammed > 0) tags.push(`ECM ${s.ewar.jammed.toFixed(1)}s`);
    if (s.ewar.webbed > 0) tags.push(`WEB ${s.ewar.webbed.toFixed(1)}s`);
    if (s.ewar.painted > 0) tags.push(`PAINT ${s.ewar.painted.toFixed(1)}s`);
    if (s.modules.includes('web') && s.webTarget >= 0) tags.push('WEB ACTIVE');
    if (s.modules.includes('logi') && s.logiTarget >= 0) tags.push('LOGI LINK');
    this.tgStat.textContent = tags.join(' · ');
  }

  /** 母舰：不显示血条，改用公约保护 / 无武装 / 回收 / 生产的说明块 */
  showMother(): void {
    this.tgt.style.display = 'block';
    this.tgt.classList.add('mother');
    this.hoverId = -1;
    this.tgName.textContent = 'MOTHERSHIP · CONVENTION VESSEL';
    this.tgClass.textContent = '星际公约母舰 · 绝对免战区 · 无武装';
    if (this.tgRows) this.tgRows.style.display = 'none';
    this.tgBase.textContent = '受星际公约保护：一切火力折射消散，不扣结构。\n可回收资源、生产舰船、作为采矿驳船卸货母站。';
    this.tgStat.textContent = 'PROTECTED · UNARMED · LOGISTICS HUB · SHIPYARD';
  }

  /** 造船厂选型：右下角显示该型号的基础属性（不依赖场上是否已有该舰） */
  showModel(id: ModelId): void {
    const m = MODELS[id];
    this.tgt.style.display = 'block';
    this.hoverId = -1;
    this.tgName.textContent = `SPEC · ${m.name}`;
    this.tgClass.textContent = `${m.role} // ${m.tag}`;
    this.tgBase.textContent = `SHD ${m.shield} ARM ${m.armor} STR ${m.structure} · CAP ${m.capacitor} · SPD ${m.speed} · RNG ${(m.range / 1000).toFixed(1)}K · ${m.turrets}×${m.turret.toUpperCase()} · PDC ${(m.pdc * 100).toFixed(0)}%`;
    this.tgS.style.width = '100%'; this.tgA.style.width = '100%'; this.tgT.style.width = '100%';
    this.tgC.style.width = `${(m.capacitor / 2200) * 100}%`;
    this.tgSV.textContent = String(m.shield); this.tgAV.textContent = String(m.armor);
    this.tgTV.textContent = String(m.structure); this.tgCV.textContent = String(m.capacitor);
    this.tgStat.textContent = isUnlockedStarter(id) ? 'BLUEPRINT READY' : 'BLUEPRINT ARCHIVE';
  }

  /**
   * 舰船浮动血条：把世界坐标投到屏幕，按选中/悬停决定是否显示。
   * 逐帧写 style，不建对象 —— 这段原本在 battle.ts，挪进 HUD 让主循环保持短。
   */
  syncBars(
    views: Map<number, ShipView>, world: World, camera: THREE.Camera,
    selected: number[], width: number, height: number,
  ): void {
    for (const v of views.values()) {
      const s = world.ships[v.id];
      if (!s || !s.alive) { if (v.bars.style.display !== 'none') v.bars.style.display = 'none'; continue; }
      const show = selected.includes(v.id) || this.hoverId === v.id;
      if (!show) { v.bars.style.display = 'none'; continue; }

      this.proj.set(s.x, 0, s.z).setY(v.length * 0.5).project(camera);
      const x = (this.proj.x + 1) / 2 * width;
      const y = (1 - this.proj.y) / 2 * height;
      if (this.proj.z > 1 || x < -40 || x > width + 40 || y < -20 || y > height + 40) {
        v.bars.style.display = 'none';
        continue;
      }
      if (v.bars.style.display !== 'block') v.bars.style.display = 'block';
      v.bars.style.left = `${x}px`;
      v.bars.style.top = `${y}px`;
      v.bars.style.width = `${Math.max(38, Math.min(76, v.length * 0.38))}px`;

      const iS = v.bars.children[0] as HTMLElement;
      const iA = v.bars.children[1] as HTMLElement;
      const iT = v.bars.children[2] as HTMLElement;
      const iC = v.bars.children[3] as HTMLElement;
      const seg = 33.3;
      const pS = s.shield / s.profile.shield;
      const pA = s.armor / s.profile.armor;
      const pT = s.structure / s.profile.structure;
      iS.style.width = `${pS * seg}%`; iS.style.left = '0%';
      iA.style.width = `${pA * seg}%`; iA.style.left = `${pS * seg}%`;
      iT.style.width = `${pT * seg}%`; iT.style.left = `${(pS + pA) * seg}%`;
      iC.style.width = `${s.capPercent * 100}%`;
    }
  }
}
