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

export type ClientMsg =
  | { t: 'hello'; token?: string; auth?: string }
  | { t: 'cmd'; c: Cmd }
  | { t: 'ping'; ts: number };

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
  | { t: 'peers'; n: number };

export const TEAM_PLAYER = 0;

export function isShipRec(r: number[]): boolean {
  return r.length >= 11;
}
