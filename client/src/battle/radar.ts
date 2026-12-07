import { MODELS } from '../../../shared/src/balance';
import type { World } from '../../../shared/src/sim/world';
import type { Ship } from '../../../shared/src/sim/ship';
import { beaconBuff } from '../../../shared/src/sim/warzone';

export interface RadarDeps {
  world: World;
  selected: () => Ship[];
  onLock: (id: number) => void;
  onEngage: (id: number) => void;
  onIntercept: (id: number) => void;
  focus: (x: number, z: number) => void;
  onMine: (field: number) => void;
  toast: (t: string) => void;
}

/** 右侧雷达列表：只列"探测到"的目标，点一行弹动作面板 */
export function createRadar(d: RadarDeps) {
  const list = document.getElementById('radarList') as HTMLElement;
  const panel = document.getElementById('contact') as HTMLElement;
  const title = document.getElementById('ctName') as HTMLElement;
  const meta = document.getElementById('ctMeta') as HTMLElement;
  const acts = document.getElementById('ctActs') as HTMLElement;
  const head = document.querySelector('#contact .ct-h b') as HTMLElement | null;
  let timer = 0;
  let targetKey = '';
  let lockedId = -1;
  document.getElementById('ctX')?.addEventListener('click', () => panel.classList.remove('on'));

  const range = (): number => {
    const base = 4600;
    return base * (1 + beaconBuff(d.world, 0, 'radar') * 0.35);
  };

  const mark = (x: number, z: number): void => {
    d.focus(x, z);
  };

  const action = (kind: 'ship' | 'field' | 'wreck', id: number): void => {
    panel.classList.add('on');
    if (kind === 'ship') {
      if (head) head.textContent = 'RADAR LOCK';
      const s = d.world.ships[id];
      if (!s) return;
      const m = MODELS[s.modelId];
      title.textContent = `LOCKED · ${m.name} #${String(id).padStart(2, '0')}`;
      meta.textContent = `${s.team === 2 ? 'PIRATE' : 'HOSTILE'} · ${m.role} · ${Math.round(Math.hypot(s.x, s.z) / 100) / 10}K · RADAR LOCK`;
      acts.innerHTML = `<button data-a="engage">ENGAGE</button><button data-a="intercept">INTERCEPT</button><button data-a="cam">CENTER</button>`;
      acts.onclick = (e) => {
        const a = (e.target as HTMLElement).dataset.a;
        if (a === 'engage') { d.onEngage(id); d.toast('FLEET ENGAGE · WEAPONS FREE'); }
        if (a === 'intercept') { d.onIntercept(id); d.toast('INTERCEPT VECTOR · CLOSING TO RANGE'); }
        if (a === 'cam') mark(s.x, s.z);
      };
    } else if (kind === 'field') {
      if (head) head.textContent = 'CONTACT';
      const f = d.world.fields[id];
      if (!f) return;
      title.textContent = `ASTEROID BELT · ORE ${Math.round(f.ore)}`;
      meta.textContent = `半径 ${f.r}M · 储量 ${f.total} · 采矿驳船可自动往返`;
      acts.innerHTML = `<button data-a="mine">DISPATCH MINING BARGES</button><button data-a="cam">CENTER CAMERA</button>`;
      acts.onclick = (e) => {
        const a = (e.target as HTMLElement).dataset.a;
        if (a === 'mine') { d.onMine(id); panel.classList.remove('on'); }
        if (a === 'cam') mark(f.x, f.z);
      };
    } else {
      if (head) head.textContent = 'CONTACT';
      const w = d.world.wrecks[id];
      if (!w) return;
      title.textContent = `WRECK · ${Math.round(w.amount)} ORE`;
      meta.textContent = `可在 ${Math.round(w.ttl)}S 内派矿船回收（拾取半径 140M）`;
      acts.innerHTML = `<button data-a="cam">CENTER CAMERA</button><button data-a="close">DISMISS</button>`;
      acts.onclick = (e) => {
        const a = (e.target as HTMLElement).dataset.a;
        if (a === 'cam') mark(w.x, w.z);
        if (a === 'close') panel.classList.remove('on');
      };
    }
  };

  const row = (key: string, cls: string, glyph: string, label: string, dist: string, kind: 'ship' | 'field' | 'wreck', id: number, x: number, z: number): string =>
    `<button class="rd ${cls}${kind === 'ship' && id === lockedId ? ' locked' : ''}" data-k="${kind}" data-i="${id}" data-x="${x}" data-z="${z}" data-key="${key}"><b>${glyph}</b><span>${label}</span><i>${dist}</i></button>`;

  return {
    update(dt: number): void {
      timer += dt;
      if (timer < 0.5) return;
      timer = 0;
      if (lockedId >= 0 && !d.world.ships[lockedId]?.alive) lockedId = -1;
      const R = range();
      const rows: string[] = [];
      const st = d.world.stations[0];
      const cx = st?.x ?? 0; const cz = st?.z ?? 0;
      for (const s of d.world.ships) {
        if (!s.alive || s.team === 0 || s.variant === 'miner') continue;
        const dist = Math.hypot(s.x - cx, s.z - cz);
        if (dist > R) continue;
        const m = MODELS[s.modelId];
        const cls = s.team === 2 ? 'pir' : 'hos';
        rows.push(row(`s${s.id}`, cls, s.team === 2 ? '◆' : '▲', `${m.name}${s.team === 2 ? ' · PIRATE' : ''}`, `${(dist / 1000).toFixed(1)}K`, 'ship', s.id, s.x, s.z));
      }
      for (const f of d.world.fields) {
        rows.push(row(`f${f.id}`, 'own', '◉', `ORE FIELD ${f.id}`, `${(Math.hypot(f.x - cx, f.z - cz) / 1000).toFixed(1)}K`, 'field', f.id, f.x, f.z));
      }
      for (let i = 0; i < d.world.wrecks.length; i++) {
        const w = d.world.wrecks[i]!;
        rows.push(row(`w${i}`, 'wreck', '▽', `WRECK ${Math.round(w.amount)}`, `${(Math.hypot(w.x - cx, w.z - cz) / 1000).toFixed(1)}K`, 'wreck', i, w.x, w.z));
      }
      const html = rows.length ? rows.join('') : '<div class="rd-empty">NO CONTACT · 雷达范围内无目标</div>';
      if (html !== targetKey) {
        targetKey = html;
        list.innerHTML = html;
        for (const b of Array.from(list.querySelectorAll<HTMLElement>('.rd'))) {
          b.onclick = () => {
            const kind = b.dataset.k as 'ship' | 'field' | 'wreck';
            const id = Number(b.dataset.i);
            if (kind === 'ship') {
              lockedId = id;
              d.onLock(id);
              targetKey = '';
            }
            action(kind, id);
          };
        }
      }
    },
    close(): void { panel.classList.remove('on'); },
  };
}
