import type { World } from '../../../shared/src/sim/world';
import type { PlanetMapInfo } from './planet';

const EXTENT = 3100;

/**
 * TAB 全屏战术星图：2D/全息网格画布。
 * 舰队 = 三角形（琥珀友军 / 红色敌军），采矿驳船 = 菱形，矿带 = 虚线圈，空间站 = 方框。
 * 左键框选、右键跃迁 —— 星图与 3D 战场共享同一套 selected / 指令入口。
 */
export class StarMap {
  readonly canvas: HTMLCanvasElement;
  visible = false;
  onSelect: ((ids: number[]) => void) | null = null;
  onWarp: ((x: number, z: number) => void) | null = null;
  onPlanet: ((p: PlanetMapInfo) => void) | null = null;
  private planet: PlanetMapInfo | null = null;
  private readonly ctx: CanvasRenderingContext2D;
  private selection: number[] = [];
  private world: World | null = null;
  private team = 0;

  private hover = { x: 0, y: 0 };
  private drag: { x0: number; y0: number; x1: number; y1: number; active: boolean } | null = null;

  constructor() {
    const c = document.createElement('canvas');
    c.id = 'starmap';
    c.style.cssText =
      'position:fixed;inset:0;width:100vw;height:100vh;display:none;z-index:40;cursor:crosshair;background:#04070b';
    document.body.appendChild(c);
    this.canvas = c;
    this.ctx = c.getContext('2d')!;

    c.addEventListener('pointerdown', (e) => this.down(e));
    c.addEventListener('pointermove', (e) => {
      this.hover = { x: e.clientX, y: e.clientY };
      if (this.drag) { this.drag.x1 = e.clientX; this.drag.y1 = e.clientY; }
    });
    c.addEventListener('pointerup', (e) => this.up(e));
    c.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  setWorld(world: World, team: number): void { this.world = world; this.team = team; }
  setPlanet(p: PlanetMapInfo | null): void { this.planet = p; }
  setSelection(ids: number[]): void { this.selection = ids; }

  toggle(world: World, team: number, ids: number[]): boolean {
    this.visible = !this.visible;
    this.world = world;
    this.team = team;
    this.selection = ids;
    this.canvas.style.display = this.visible ? 'block' : 'none';
    if (this.visible) this.resize();
    return this.visible;
  }

  close(): void { this.visible = false; this.canvas.style.display = 'none'; }

  private resize(): void {
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    this.canvas.width = Math.floor(window.innerWidth * dpr);
    this.canvas.height = Math.floor(window.innerHeight * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** 世界坐标 → 画布坐标（等比例居中的正方形战术区） */
  private toScreen(x: number, z: number): { x: number; y: number } {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const size = Math.min(w * 0.9, h * 0.9);
    const ox = (w - size) / 2;
    const oy = (h - size) / 2;
    return { x: ox + ((x + EXTENT) / (EXTENT * 2)) * size, y: oy + ((z + EXTENT) / (EXTENT * 2)) * size };
  }

  private toWorld(sx: number, sy: number): { x: number; z: number } {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const size = Math.min(w * 0.9, h * 0.9);
    const ox = (w - size) / 2;
    const oy = (h - size) / 2;
    return {
      x: ((sx - ox) / size) * EXTENT * 2 - EXTENT,
      z: ((sy - oy) / size) * EXTENT * 2 - EXTENT,
    };
  }

  private down(e: PointerEvent): void {
    if (e.button !== 0) return;
    this.drag = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY, active: true };
  }

  private up(e: PointerEvent): void {
    if (!this.world) return;
    if (e.button === 2) {
      const p = this.toWorld(e.clientX, e.clientY);
      this.onWarp?.(p.x, p.z);
      return;
    }
    if (!this.drag) return;
    // 行星是“点选”不是框选：位移小于 8px 即判定为点击
    if (this.planet && Math.hypot(e.clientX - this.drag.x0, e.clientY - this.drag.y0) < 8) {
      const ps = this.toScreen(this.planet.x, this.planet.z);
      if (Math.hypot(e.clientX - ps.x, e.clientY - ps.y) < 26) {
        this.drag = null;
        this.onPlanet?.(this.planet);
        return;
      }
    }
    const x0 = Math.min(this.drag.x0, e.clientX);
    const x1 = Math.max(this.drag.x0, e.clientX);
    const y0 = Math.min(this.drag.y0, e.clientY);
    const y1 = Math.max(this.drag.y0, e.clientY);
    this.drag = null;
    const ids: number[] = [];
    for (const s of this.world.ships) {
      if (!s.alive || s.team !== this.team) continue;
      const p = this.toScreen(s.x, s.z);
      if (p.x >= x0 - 6 && p.x <= x1 + 6 && p.y >= y0 - 6 && p.y <= y1 + 6) ids.push(s.id);
    }
    if (ids.length) { this.selection = ids; this.onSelect?.(ids); }
  }

  draw(world: World, selected: number[], team: number): void {
    if (!this.visible) return;
    const sel = selected.length ? selected : this.selection;
    const ctx = this.ctx;
    const w = window.innerWidth;
    const h = window.innerHeight;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#04070b';
    ctx.fillRect(0, 0, w, h);

    // 网格
    ctx.strokeStyle = 'rgba(53,208,192,0.10)';
    ctx.lineWidth = 1;
    const size = Math.min(w * 0.9, h * 0.9);
    for (let i = 0; i <= 13; i++) {
      const a = this.toScreen(-EXTENT + (i * EXTENT * 2) / 13, -EXTENT);
      const b = this.toScreen(-EXTENT + (i * EXTENT * 2) / 13, EXTENT);
      const c = this.toScreen(-EXTENT, -EXTENT + (i * EXTENT * 2) / 13);
      const d = this.toScreen(EXTENT, -EXTENT + (i * EXTENT * 2) / 13);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.stroke();
    }
    // 战术区边框 + 切角
    const o = this.toScreen(-EXTENT, -EXTENT);
    ctx.strokeStyle = 'rgba(255,176,0,0.55)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(o.x, o.y, size, size);
    ctx.strokeStyle = 'rgba(255,176,0,0.9)';
    const corner = (x: number, y: number, dx: number, dy: number): void => {
      ctx.beginPath(); ctx.moveTo(x + dx * 26, y); ctx.lineTo(x, y); ctx.lineTo(x, y + dy * 26); ctx.stroke();
    };
    corner(o.x, o.y, 1, 1); corner(o.x + size, o.y, -1, 1);
    corner(o.x, o.y + size, 1, -1); corner(o.x + size, o.y + size, -1, -1);

    // 所有全息元素裁进战术区方框，避免圆环溢出边框
    ctx.save();
    ctx.beginPath();
    ctx.rect(o.x, o.y, size, size);
    ctx.clip();

    // 中心十字 + 距离环（全息雷达感）
    const mid = this.toScreen(0, 0);
    ctx.strokeStyle = 'rgba(53,208,192,0.16)';
    for (let i = 1; i <= 3; i++) {
      ctx.beginPath(); ctx.arc(mid.x, mid.y, (size / 2) * (i / 3), 0, Math.PI * 2); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(mid.x - size / 2, mid.y); ctx.lineTo(mid.x + size / 2, mid.y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(mid.x, mid.y - size / 2); ctx.lineTo(mid.x, mid.y + size / 2); ctx.stroke();

    ctx.restore();

    // 星区标注
    ctx.fillStyle = 'rgba(53,208,192,0.75)';
    ctx.font = '600 12px ui-monospace,Menlo,monospace';
    ctx.fillText('SECTOR 7 · DEEP VOID · TACTICAL OVERLAY', o.x + 18, o.y + 30);
    ctx.fillStyle = 'rgba(255,176,0,0.9)';
    ctx.font = '700 26px ui-monospace,Menlo,monospace';
    ctx.fillText('STAR MAP', o.x + 18, o.y + 62);

    // 矿带
    for (const f of world.fields) {
      const p = this.toScreen(f.x, f.z);
      const r = (f.r / EXTENT) * (size / 2);
      ctx.strokeStyle = 'rgba(53,208,192,0.65)';
      ctx.setLineDash([6, 6]);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(53,208,192,0.12)';
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,176,0,0.85)';
      ctx.font = '600 11px ui-monospace,Menlo,monospace';
      ctx.fillText(`ORE ${Math.round(f.ore)}`, p.x - 30, p.y + 4);
    }

    // 空间站
    for (const st of world.stations) {
      if (!st) continue;
      const p = this.toScreen(st.x, st.z);
      ctx.strokeStyle = st.team === team ? '#ffb000' : '#ff4d3d';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(p.x - 9, p.y - 9, 18, 18);
      ctx.beginPath(); ctx.moveTo(p.x - 14, p.y); ctx.lineTo(p.x + 14, p.y); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x, p.y - 14); ctx.lineTo(p.x, p.y + 14); ctx.stroke();
    }

    // 中立行星 / 行星战场入口
    if (this.planet) {
      const p = this.toScreen(this.planet.x, this.planet.z);
      const pct = Math.round(this.planet.territory * 100);
      const col = pct >= 100 ? '#35d0c0' : pct > 0 ? '#ffb000' : '#9fb4c4';
      ctx.save();
      ctx.strokeStyle = col; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, 46, 16, -0.35, 0, Math.PI * 2); ctx.stroke();
      const g = ctx.createRadialGradient(p.x - 5, p.y - 6, 2, p.x, p.y, 20);
      g.addColorStop(0, '#5d7484'); g.addColorStop(0.55, '#2c3a46'); g.addColorStop(1, '#0a141c');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, 18, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = col; ctx.strokeRect(p.x - 24, p.y - 24, 48, 48);
      ctx.fillStyle = col; ctx.font = '700 11px ui-monospace,Menlo,monospace';
      const ly = p.y > ctx.canvas.height - 120 ? p.y - 52 : p.y - 14;
      ctx.fillText(`PLANET ${this.planet.name}`, p.x + 28, ly);
      ctx.fillStyle = 'rgba(200,214,224,.75)'; ctx.font = '600 10px ui-monospace,Menlo,monospace';
      ctx.fillText(pct ? `TERRITORY ${pct}%` : 'UNCLAIMED · CLICK TO ASSAULT', p.x + 28, ly + 16);
      ctx.restore();
    }

    // 残骸（掉落的矿）
    for (const wr of world.wrecks) {
      const p = this.toScreen(wr.x, wr.z);
      ctx.strokeStyle = '#ffb000';
      ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, Math.PI * 2); ctx.stroke();
    }

    // 舰队
    for (const s of world.ships) {
      if (!s.alive) continue;
      const p = this.toScreen(s.x, s.z);
      const mine = s.team === team;
      const picked = mine && sel.includes(s.id);
      const col = s.team === team ? '#ffb000' : '#ff4d3d';
      if (s.variant === 'miner') {
        ctx.fillStyle = mine ? '#35d0c0' : '#ff7a6a';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - 6); ctx.lineTo(p.x + 6, p.y); ctx.lineTo(p.x, p.y + 6); ctx.lineTo(p.x - 6, p.y);
        ctx.closePath(); ctx.fill();
      } else {
        const k = s.profile.length > 150 ? 11 : s.profile.length > 100 ? 9 : 7;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - k);
        ctx.lineTo(p.x - k * 0.92, p.y + k * 0.72);
        ctx.lineTo(p.x + k * 0.92, p.y + k * 0.72);
        ctx.closePath(); ctx.fill();
      }
      if (picked) {
        ctx.strokeStyle = '#ffe0a0';
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(p.x, p.y, 11, 0, Math.PI * 2); ctx.stroke();
      }
    }

    // 跃迁落点预览：从选中集群质心画一条琥珀虚线到光标
    if (sel.length) {
      let cx = 0;
      let cz = 0;
      let n = 0;
      for (const id of sel) {
        const sh = world.ships[id];
        if (sh && sh.alive) { cx += sh.x; cz += sh.z; n++; }
      }
      if (n) {
        const a = this.toScreen(cx / n, cz / n);
        const wpos = this.toWorld(this.hover.x, this.hover.y);
        const b = this.toScreen(wpos.x, wpos.z);
        ctx.strokeStyle = 'rgba(255,176,0,0.55)';
        ctx.setLineDash([9, 7]);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = '#ffb000';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(b.x, b.y, 15, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(b.x - 22, b.y); ctx.lineTo(b.x + 22, b.y); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(b.x, b.y - 22); ctx.lineTo(b.x, b.y + 22); ctx.stroke();
        ctx.fillStyle = 'rgba(255,176,0,0.9)';
        ctx.font = '600 11px ui-monospace,Menlo,monospace';
        ctx.fillText(`JUMP ${Math.round(wpos.x)} / ${Math.round(wpos.z)}`, b.x + 10, b.y - 10);
        ctx.lineWidth = 1;
      }
    }

    // 框选矩形
    if (this.drag && this.drag.active) {
      const x = Math.min(this.drag.x0, this.drag.x1);
      const y = Math.min(this.drag.y0, this.drag.y1);
      const ww = Math.abs(this.drag.x1 - this.drag.x0);
      const hh = Math.abs(this.drag.y1 - this.drag.y0);
      ctx.strokeStyle = 'rgba(53,208,192,0.9)';
      ctx.fillStyle = 'rgba(53,208,192,0.12)';
      ctx.fillRect(x, y, ww, hh);
      ctx.strokeRect(x, y, ww, hh);
    }

    // 图例 / 操作提示
    ctx.font = '600 12px ui-monospace,Menlo,monospace';
    ctx.fillStyle = '#ffb000';
    ctx.fillText('▲ FRIENDLY FLEET', o.x + 18, o.y + size - 46);
    ctx.fillStyle = '#ff4d3d';
    ctx.fillText('▲ HOSTILE', o.x + 210, o.y + size - 46);
    ctx.fillStyle = '#35d0c0';
    ctx.fillText('◆ MINING BARGE', o.x + 330, o.y + size - 46);
    ctx.fillStyle = 'rgba(200,214,224,0.7)';
    ctx.fillText('LMB 框选 · RMB 跃迁 · TAB 返回 3D 战场', o.x + 18, o.y + size - 22);
  }
}
