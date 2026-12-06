import { MODELS, STARTER_MODELS, MODEL_ORDER, type ModelId } from '../../shared/src/balance';

/** 局外进度（舰级蓝图 + 技术点）：localStorage，服务器账户接管时只需换这一层 */
const KEY = 'starfall.blueprints';

interface Store {
  unlocked: ModelId[];
  tp: number;
  /** 每个型号三个节点各自的等级 0..3 */
  nodes: Partial<Record<ModelId, [number, number, number]>>;
  salvage: number;
}

const fresh = (): Store => ({ unlocked: [...STARTER_MODELS], tp: 6, nodes: {}, salvage: 0 });

let store: Store = fresh();

export function loadProgress(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<Store>;
      store = {
        unlocked: (p.unlocked ?? []).filter((id) => MODEL_ORDER.includes(id)),
        tp: p.tp ?? 0,
        nodes: p.nodes ?? {},
        salvage: p.salvage ?? 0,
      };
      for (const s of STARTER_MODELS) if (!store.unlocked.includes(s)) store.unlocked.push(s);
    }
  } catch {
    store = fresh();
  }
  return store;
}

function save(): void {
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* 隐私模式静默降级 */ }
}

export const progress = (): Store => store;

export const isUnlocked = (id: ModelId): boolean => store.unlocked.includes(id);

export function unlock(id: ModelId): void {
  if (!store.unlocked.includes(id)) { store.unlocked.push(id); save(); }
}

export function unlockAll(): void {
  store.unlocked = [...MODEL_ORDER];
  save();
}

export const nodesOf = (id: ModelId): [number, number, number] => store.nodes[id] ?? [0, 0, 0];

/** 升一级技术点：消耗 1 TP，返回是否成功 */
export function spendTP(id: ModelId, node: 0 | 1 | 2): boolean {
  if (store.tp <= 0) return false;
  const cur = nodesOf(id);
  if (cur[node] >= 3) return false;
  cur[node] += 1;
  store.nodes[id] = cur;
  store.tp -= 1;
  save();
  return true;
}

export function addTP(n = 1): void {
  store.tp = Math.min(99, store.tp + n);
  save();
}

/** 击毁敌舰：给 1 TP；按型号解锁条件掷一次蓝图掉落（演示用固定 20%） */
export function earnKill(rng: () => number): ModelId | null {
  store.salvage += 1;
  store.tp = Math.min(99, store.tp + 1);
  const pool = MODEL_ORDER.filter((id) => !isUnlocked(id) && MODELS[id].unlock === 'kill');
  const drop = pool.length && rng() < 0.2 ? pool[0] : null;
  if (drop) unlock(drop);
  save();
  return drop;
}

/** 型号的实战加成：节点等级换算成 hp / 伤害 / 电容倍率 */
export function retrofit(id: ModelId): { hp: number; damage: number; cap: number } {
  const n = nodesOf(id);
  return { hp: 1 + n[1] * 0.04, damage: 1 + n[0] * 0.05, cap: 1 + n[2] * 0.05 };
}
