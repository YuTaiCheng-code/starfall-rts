import type { Formation, ModuleKind, Stance, ModelId } from '../balance';

/** 客户端指令：只描述"意图"，服务器负责校验和执行（权威） */
export type Cmd =
  | { k: 'move'; ids: number[]; x: number; z: number; heading: number; formation: Formation }
  | { k: 'attack'; ids: number[]; target: number; keepMove?: boolean }
  | { k: 'stance'; ids: number[]; stance: Stance }
  | { k: 'module'; ids: number[]; target: number; kind: ModuleKind }
  | { k: 'logi'; ids: number[] }
  | { k: 'mine'; ids: number[]; field: number }
  | { k: 'warp'; ids: number[]; x: number; z: number }
  /** EVE 化指令：锁定 / 武器组 / 飞行模式 / 采矿 / 停靠 / 市场 */
  | { k: 'lock'; target: number }
  | { k: 'weapons'; on: boolean }
  | { k: 'flight'; mode: 'approach' | 'orbit' | 'keep' | 'stop'; target: number; range: number }
  | { k: 'mining'; on: boolean }
  | { k: 'dock' }
  | { k: 'undock' }
  | { k: 'activate'; id: ModelId }
  | { k: 'buyShip'; id: ModelId }
  | { k: 'sellOre'; amount: number }
  | { k: 'repair' };

export type SocialMsg =
  | { t: 'social'; a: 'chat'; ch: 'global' | 'alliance'; text: string }
  | { t: 'social'; a: 'allyCreate'; name: string; tag: string }
  | { t: 'social'; a: 'allyJoin'; id: string }
  | { t: 'social'; a: 'allyLeave' }
  | { t: 'trade'; a: 'offer'; ore: number }
  | { t: 'trade'; a: 'accept'; id: string }
  | { t: 'trade'; a: 'cancel'; id: string };

export type ClientMsg =
  | { t: 'hello'; token?: string; auth?: string }
  | { t: 'cmd'; c: Cmd }
  | { t: 'ping'; ts: number }
  | SocialMsg;

/** [id,x,z,heading×1000,alive,盾%,甲%,构%,电%,targetId,ewarBits,docked,weaponsOn,locked,cargo%,mining,flightMode] */
export type ShipRec = number[];

export type ServerMsg =
  | { t: 'welcome'; playerId: number; team: number; token: string; seed: number; tick: number; name?: string; shipId?: number }
  | {
      t: 'snap';
      tick: number;
      ships: ShipRec[];
      /** [kind 0/1/2, team, x, z, heading×1000] */
      drones: number[][];
      /** [fromId, toId, hit] —— 本间隔内的开火事件 */
      ev: number[][];
      fr: number;
      ho: number;
    }
  | { t: 'pong'; ts: number }
  | { t: 'peers'; n: number }
  | { t: 'chat'; ch: 'global' | 'alliance'; from: string; tag?: string; text: string; ts: number }
  | { t: 'social'; me: AllyInfo | null; alliances: AllyInfo[] }
  | { t: 'trades'; list: TradeOffer[] }
  | { t: 'notice'; text: string; kind: 'ok' | 'warn' }
  | { t: 'pilot'; p: PilotState };

/** EVE 化：角色档案（服务器权威，登船/停靠/钱包都在这里） */
export interface PilotState {
  name: string;
  isk: number;
  ore: number;
  active: ModelId | null;
  ships: ModelId[];
  docked: boolean;
  /** 安全等级 -10..+5 */
  sec: number;
  kills: number;
  deaths: number;
  /** 所在地安全等级（0.4 = 低安） */
  systemSec: number;
  home: { x: number; z: number };
  corp?: string;
  shipId?: number;
}

export interface AllyInfo {
  id: string;
  name: string;
  tag: string;
  members: string[];
}

export interface TradeOffer {
  id: string;
  from: string;
  team: number;
  ore: number;
  at: number;
}

export const TEAM_PLAYER = 0;

export function isShipRec(r: number[]): boolean {
  return r.length >= 11;
}
