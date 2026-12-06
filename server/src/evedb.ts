import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { MODELS, type ModelId } from '../../shared/src/balance';

export interface PilotRow {
  name: string;
  isk: number;
  ore: number;
  ships: ModelId[];
  active: ModelId | null;
  docked: boolean;
  sec: number;
  kills: number;
  deaths: number;
}

interface Db { pilots: PilotRow[] }

const DIR = new URL('../data/', import.meta.url);
const FILE = new URL('pilots.json', DIR);

function ensure(): void { if (!existsSync(DIR)) mkdirSync(DIR, { recursive: true }); }

function load(): Db {
  ensure();
  if (!existsSync(FILE)) return { pilots: [] };
  try { return JSON.parse(readFileSync(FILE, 'utf8')) as Db; } catch { return { pilots: [] }; }
}

function save(db: Db): void {
  ensure();
  const tmp = new URL('pilots.tmp', DIR);
  writeFileSync(tmp, JSON.stringify(db, null, 2));
  renameSync(tmp, FILE);
}

/** 新角色：45 万 ISK + 一艘 T1 护卫舰，够买一艘驱逐舰但不够巡洋舰 */
export function pilotFor(name: string): PilotRow {
  const db = load();
  const key = name.toLowerCase();
  let row = db.pilots.find((p) => p.name.toLowerCase() === key);
  if (!row) {
    row = { name, isk: 900_000, ore: 0, ships: ['AH350'], active: 'AH350', docked: true, sec: 0, kills: 0, deaths: 0 };
    db.pilots.push(row);
    save(db);
  }
  if (!row.ships.length) row.ships = ['AH350'];
  if (!row.active) row.active = row.ships[0] ?? null;
  return row;
}

export function savePilot(row: PilotRow): void {
  const db = load();
  const i = db.pilots.findIndex((p) => p.name.toLowerCase() === row.name.toLowerCase());
  if (i >= 0) db.pilots[i] = row; else db.pilots.push(row);
  save(db);
}

export const SHIP_PRICE = (id: ModelId): number => MODELS[id].cost * 1000;
export const ORE_PRICE = 6;
