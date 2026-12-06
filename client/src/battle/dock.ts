import * as THREE from 'three';
import { MODELS, MODEL_ORDER, HULLS, type ModelId, type HullClass } from '../../../shared/src/balance';
import { Ship } from '../../../shared/src/sim/ship';
import type { World } from '../../../shared/src/sim/world';
import { createView, type ShipView, type HullProto } from './fleet';
import { isUnlocked, progress, unlock, retrofit } from '../progression';

const CATS: Array<[HullClass, string]> = [
  ['frigate', '护卫舰 · FRIGATE'],
  ['destroyer', '驱逐舰 · DESTROYER'],
  ['cruiser', '巡洋舰 · CRUISER'],
  ['battlecruiser', '战列巡洋舰 · BATTLECRUISER'],
  ['carrier', '航空母舰 · CARRIER'],
];

export interface DockDeps {
  world: World;
  protos: () => Record<HullClass, HullProto> | null;
  views: Map<number, ShipView>;
  scene: THREE.Scene;
  faction: Map<number, 'player' | 'enemy'>;
  toast: (t: string) => void;
  onSelect: (id: ModelId) => void;
}

interface Job { model: ModelId; left: number }

const UNLOCK_COST = { kill: 420, beacon: 680, carrier: 980 } as const;

/** 母舰造船厂：分类折叠 + 型号卡片 + 建造队列（没有地基，下单即造） */
export function createDock(d: DockDeps) {
  const root = document.getElementById('dock') as HTMLElement;
  const cats = document.getElementById('dockCats') as HTMLElement;
  const queueEl = document.getElementById('dockQueue') as HTMLElement;
  const oreEl = document.getElementById('dockOre') as HTMLElement;
  const jobs: Job[] = [];
  let timer = 0;
  let shownSec = -1;
  let open = false;

  const card = (id: ModelId): string => {
    const m = MODELS[id];
    const unlocked = isUnlocked(id);
    const need = m.unlock === 'start' ? '初始蓝图' : m.unlock === 'kill' ? '击毁敌舰掉落' : m.unlock === 'beacon' ? '信标积分' : '母舰升级';
    return `<button class="scard ${unlocked ? '' : 'locked'}" data-m="${id}">
      <div class="sc-top"><b>${m.name}</b><i>${m.hull.toUpperCase()}</i></div>
      <div class="sc-role">${m.role} <em>// ${m.tag}</em></div>
      <div class="sc-desc">${m.desc}</div>
      <div class="sc-num"><span>SHD ${m.shield}</span><span>ARM ${m.armor}</span><span>SPD ${m.speed}</span><span>RNG ${(m.range / 1000).toFixed(1)}K</span></div>
      <div class="sc-foot">${unlocked ? `<span class="ready">BLUEPRINT READY</span><span class="cost">ORE ${m.cost}</span>` : `<span class="need">LOCKED · ${need}</span><span class="cost">UNLOCK ${UNLOCK_COST[m.unlock as 'kill'] ?? 0}</span>`}</div>
    </button>`;
  };

  const render = (): void => {
    cats.innerHTML = CATS.map(([hull, label]) => {
      const ids = MODEL_ORDER.filter((id) => MODELS[id].hull === hull);
      const ready = ids.filter(isUnlocked).length;
      return `<section class="cat" data-cat="${hull}">
        <button class="cat-h"><span>${label}</span><b>${ready}/${ids.length}</b><i>▾</i></button>
        <div class="cat-b">${ids.map(card).join('')}</div>
      </section>`;
    }).join('');
    for (const sec of Array.from(cats.querySelectorAll<HTMLElement>('.cat'))) {
      const head = sec.querySelector<HTMLElement>('.cat-h');
      const body = sec.querySelector<HTMLElement>('.cat-b');
      head!.onclick = () => {
        const off = body!.classList.toggle('off');
        head!.querySelector('i')!.textContent = off ? '▸' : '▾';
      };
    }
    for (const btn of Array.from(cats.querySelectorAll<HTMLElement>('.scard'))) {
      btn.onclick = () => pick(btn.dataset.m as ModelId);
    }
    refreshOre();
  };

  const pick = (id: ModelId): void => {
    const m = MODELS[id];
    if (!isUnlocked(id)) {
      const cost = UNLOCK_COST[m.unlock as 'kill'] ?? 0;
      if (d.world.economy.ore[0] < cost) { d.toast(`ORE 不足 · 需 ${cost}`); return; }
      d.world.economy.ore[0] -= cost;
      unlock(id);
      d.toast(`BLUEPRINT UNLOCKED // ${m.name}`);
      render();
      return;
    }
    if (d.world.economy.ore[0] < m.cost) { d.toast(`ORE 不足 · 需 ${m.cost}`); return; }
    d.world.economy.ore[0] -= m.cost;
    jobs.push({ model: id, left: m.buildTime });
    d.toast(`QUEUED // ${m.name} · ${m.buildTime}s`);
    d.onSelect(id);
    render();
  };

  const refreshOre = (): void => {
    oreEl.textContent = `ORE ${String(Math.round(d.world.economy.ore[0])).padStart(5, '0')}`;
    queueEl.innerHTML = jobs.length
      ? jobs.map((j) => `<span class="qjob">${MODELS[j.model].name} <b>${j.left.toFixed(0)}s</b></span>`).join('')
      : '<span class="qidle">QUEUE EMPTY · 无地基 · 下单即造</span>';
  };

  const launch = (model: ModelId): void => {
    const protos = d.protos();
    if (!protos) return;
    const m = MODELS[model];
    const st = d.world.stations[0];
    const x = (st?.x ?? -880) + 140 + Math.random() * 80;
    const z = (st?.z ?? -760) + (Math.random() * 2 - 1) * 160;
    const s = d.world.add(new Ship(d.world.ships.length, m.hull, x, z, 0, 'combat', 0, model));
    const r = retrofit(model);
    s.retrofit(r.hp, r.damage, r.cap);
    const v = createView(protos[m.hull], s.id, 'player');
    v.root.position.set(x, 0, z);
    d.scene.add(v.root);
    d.views.set(s.id, v);
    d.faction.set(s.id, 'player');
  };

  return {
    get visible() { return open; },
    toggle(on?: boolean): boolean {
      open = on ?? !open;
      root.classList.toggle('on', open);
      document.body.classList.toggle('yard-open', open);
      if (open) render();
      return open;
    },
    close(): void { open = false; root.classList.remove('on'); document.body.classList.remove('yard-open'); },
    refresh: render,
    /** 由主循环喂 dt；队列走真实秒，不建额外 Timer */
    update(dt: number): void {
      if (!jobs.length) return;
      timer += dt;
      if (timer < 0.25) return;
      timer = 0;
      const job = jobs[0]!;
      job.left -= 0.25;
      const sec = Math.ceil(job.left);
      if (sec !== shownSec) { shownSec = sec; refreshOre(); }
      if (job.left <= 0) {
        launch(job.model);
        d.toast(`LAUNCHED // ${MODELS[job.model].name}`);
        jobs.shift();
        shownSec = -1;
      }
      refreshOre();
    },
    activity: () => jobs.length + (progress().unlocked.length),
    hullName: (h: HullClass) => HULLS[h].label,
  };
}
