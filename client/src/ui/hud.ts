import { HULLS } from '../../../shared/src/balance';

export interface CardData {
  key: string;
  cls: string;
  source: string;
  author: string;
  tris: number;
  trisLod: number;
}

const pct = (v: number, max: number) => `${Math.round((v / max) * 100)}%`;

/** 底部五张舰种卡：分段血条 + 面数/LOD 信息 */
export function renderFleetCards(rows: CardData[]): void {
  const host = document.getElementById('fleet');
  if (!host) return;
  host.innerHTML = '';
  for (const r of rows) {
    const h = HULLS[r.key.includes('Frigate') ? 'frigate'
      : r.key.includes('Destroyer') ? 'destroyer'
      : r.key.includes('Cruiser') ? 'cruiser'
      : r.key.includes('Battlecruiser') ? 'battlecruiser' : 'carrier'];
    const total = h.shield + h.armor + h.structure;
    const card = document.createElement('div');
    card.className = 'card panel';
    card.innerHTML = `
      <div class="top"><span class="id">${r.key}</span><span class="tri">${(r.tris / 1000).toFixed(1)}k → ${r.trisLod ? (r.trisLod / 1000).toFixed(1) + 'k' : '—'}</span></div>
      <div class="cls">${r.cls}</div>
      <div class="rows">
        <div class="row"><span>SHD</span><div class="bar"><i class="sh" style="width:${pct(h.shield, total)}"></i><b class="seg"></b></div><span class="pct">${pct(h.shield, total)}</span></div>
        <div class="row"><span>ARM</span><div class="bar"><i class="ar" style="width:${pct(h.armor, total)}"></i><b class="seg"></b></div><span class="pct">${pct(h.armor, total)}</span></div>
        <div class="row"><span>STR</span><div class="bar"><i class="st" style="width:${pct(h.structure, total)}"></i><b class="seg"></b></div><span class="pct">${pct(h.structure, total)}</span></div>
        <div class="row"><span>CAP</span><div class="bar"><i class="ca" style="width:100%"></i><b class="seg"></b></div><span class="pct">${Math.round(h.capacitor)}</span></div>
      </div>`;
    host.appendChild(card);
  }
}

/** 评审板行标签：舰名 / 来源 / 面数 / 尺寸，按屏幕坐标对齐 */
export function renderSilhouetteRows(rows: Array<{ cls: string; source: string; y: number; len: number; beam: number; tri: string }>, theme: 'dark' | 'light' = 'light'): void {
  const host = document.getElementById('silrows');
  if (!host) return;
  host.classList.remove('hidden');
  host.classList.toggle('on-dark', theme === 'dark');
  document.getElementById('fleet')?.classList.add('hidden');
  host.innerHTML = '';
  for (const r of rows) {
    const el = document.createElement('div');
    el.className = 'silrow';
    el.style.cssText = `position:absolute;left:0;right:0;top:${r.y}px;height:0;`;
    el.innerHTML = `<div class="tag">${r.cls}<em>${r.source}</em></div>
      <div class="right">${r.len.toFixed(0)} × ${r.beam.toFixed(0)} m · ${r.tri}</div>`;
    host.appendChild(el);
  }
}

/** 三视图网格：按像素矩形生成格子 + 三列标题 */
export function renderThreeView(cells: Array<{ label: string; sub: string; x: number; y: number; w: number; h: number }>): void {
  const host = document.getElementById('tv');
  if (!host) return;
  host.classList.remove('hidden');
  document.getElementById('fleet')?.classList.add('hidden');
  host.innerHTML = '';

  const heads = document.createElement('div');
  heads.className = 'colheads';
  heads.style.top = '122px';
  const names = ['FRONT — 艏向', 'SIDE — 舷侧', 'TOP — 俯视'];
  names.forEach((t, i) => {
    const span = document.createElement('span');
    span.textContent = t;
    span.style.left = `${cells[i].x + cells[i].w / 2}px`;
    heads.appendChild(span);
  });
  host.appendChild(heads);

  for (const c of cells) {
    const d = document.createElement('div');
    d.className = 'cell';
    d.style.cssText = `position:absolute;left:${c.x}px;top:${c.y}px;width:${c.w}px;height:${c.h}px;`;
    d.innerHTML = c.label ? `<div class="lab">${c.label}</div><div class="sub">${c.sub}</div>` : '';
    host.appendChild(d);
  }
}

export function setTitle(title: string, sub: string, shot: string): void {
  const h = document.getElementById('hTitle');
  if (h) h.textContent = title;
  const sb = document.getElementById('hSub');
  if (sb) sb.textContent = sub;
  document.querySelectorAll('.chip').forEach((el) => {
    el.classList.toggle('on', (el as HTMLElement).dataset.shot === shot);
  });
}

export function setStamp(text: string): void {
  const s = document.getElementById('stamp');
  if (s) { s.textContent = text; s.classList.remove('hidden'); }
}
