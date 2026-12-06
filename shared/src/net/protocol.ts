import type { Formation, ModuleKind, Stance } from '../balance';

/** 客户端指令：只描述"意图"，服务器负责校验和执行（权威） */
export type Cmd =
  | { k: 'move'; ids: number[]; x: number; z: number; heading: number; formation: Formation }
  | { k: 'attack'; ids: number[]; target: number }
  | { k: 'stance'; ids: number[]; stance: Stance }
  | { k: 'module'; ids: number[]; target: number; kind: ModuleKind }
  | { k: 'logi'; ids: number[] }
  | { k: 'mine'; ids: number[]; field: number }
  | { k: 'warp'; ids: number[]; x: number; z: number };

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

/** 一帧里的舰船记录：[id,x,z,heading×1000,alive,盾%,甲%,构%,电%,targetId,ewarBits] */
export type ShipRec = number[];

export type ServerMsg =
  | { t: 'welcome'; playerId: number; team: number; token: string; seed: number; tick: number; name?: string }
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
  | { t: 'notice'; text: string; kind: 'ok' | 'warn' };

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
