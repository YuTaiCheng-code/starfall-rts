import type { Cmd, SocialMsg, AllyInfo, TradeOffer, PilotState } from '../../../shared/src/net/protocol';
import { authToken } from '../auth';
import type { Snap } from '../../../shared/src/net/snapshot';

export type NetStatus = 'connecting' | 'online' | 'reconnecting' | 'offline';

/** 用 sessionStorage：同一浏览器开两个标签页 = 两个玩家，不会互相踢下线 */
const TOKEN_KEY = 'starfall.token';

interface WorkerMsg {
  t: string;
  status?: NetStatus;
  rtt?: number;
  n?: number;
  playerId?: number;
  shipId?: number;
  team?: number;
  token?: string;
  tick?: number;
  ships?: Snap['ships'];
  drones?: Snap['drones'];
  ev?: Snap['ev'];
  fr?: number;
  ho?: number;
  ch?: 'global' | 'alliance';
  from?: string;
  tag?: string;
  text?: string;
  ts?: number;
  me?: AllyInfo | null;
  alliances?: AllyInfo[];
  list?: TradeOffer[];
  kind?: 'ok' | 'warn';
  p?: PilotState;
}

/**
 * 客户端网络门面：真正吃 socket / 解析 JSON 的是 `net-worker.ts`。
 * 主线程只在渲染间隙收快照 —— 即使 SwiftShader 只有 8 FPS，链路时延也不会被算进去。
 */
export class NetClient {
  status: NetStatus = 'connecting';
  ping = 0;
  peers = 1;
  playerId = 0;
  shipId = -1;
  team = 0;
  tick = 0;
  onSnap: ((snap: Snap) => void) | null = null;
  onStatus: (() => void) | null = null;
  onChat: ((m: { ch: 'global' | 'alliance'; from: string; tag?: string; text: string; ts: number }) => void) | null = null;
  onSocial: ((me: AllyInfo | null, all: AllyInfo[]) => void) | null = null;
  onTrades: ((list: TradeOffer[]) => void) | null = null;
  onNotice: ((text: string, kind: 'ok' | 'warn') => void) | null = null;
  onPilot: ((p: PilotState) => void) | null = null;

  private worker: Worker;
  private samples: number[] = [];

  constructor(private readonly url: string) {
    this.worker = this.spawn();
  }

  private spawn(): Worker {
    const w = new Worker('/networker.js');
    w.onmessage = (ev: MessageEvent<WorkerMsg>) => this.handle(ev.data);
    return w;
  }

  connect(): void {
    const token = sessionStorage.getItem(TOKEN_KEY) ?? undefined;
    this.worker.postMessage({ t: 'connect', url: this.url, token, auth: authToken() });
  }

  /** 手动踢掉连接（重连由 worker 自己退避处理），用来演示断线重连 */
  drop(): void {
    this.status = 'reconnecting';
    this.onStatus?.();
    this.worker.terminate();
    this.worker = this.spawn();
    this.connect();
  }

  send(cmd: Cmd): void {
    this.worker.postMessage({ t: 'cmd', c: cmd });
  }

  social(m: SocialMsg): void {
    this.worker.postMessage({ t: 'social', m });
  }

  dispose(): void {
    this.worker.terminate();
  }

  private handle(m: WorkerMsg): void {
    if (m.t === 'status') {
      this.status = m.status ?? 'connecting';
      this.onStatus?.();
    } else if (m.t === 'welcome') {
      this.playerId = m.playerId ?? 0;
      this.team = m.team ?? 0;
      this.shipId = m.shipId ?? -1;
      if (m.token) sessionStorage.setItem(TOKEN_KEY, m.token);
      this.status = 'online';
      this.onStatus?.();
    } else if (m.t === 'pong') {
      const rtt = m.rtt ?? 0;
      this.samples.push(rtt);
      if (this.samples.length > 4) this.samples.shift();
      this.ping = Math.min(...this.samples);
    } else if (m.t === 'peers') {
      this.peers = m.n ?? 1;
    } else if (m.t === 'chat') {
      this.onChat?.({ ch: m.ch ?? 'global', from: m.from ?? '?', tag: m.tag, text: m.text ?? '', ts: m.ts ?? Date.now() });
    } else if (m.t === 'social') {
      this.onSocial?.(m.me ?? null, m.alliances ?? []);
    } else if (m.t === 'trades') {
      this.onTrades?.(m.list ?? []);
    } else if (m.t === 'notice') {
      this.onNotice?.(m.text ?? '', m.kind ?? 'ok');
    } else if (m.t === 'pilot') {
      this.onPilot?.(m.p as unknown as PilotState);
    } else if (m.t === 'snap') {
      this.tick = m.tick ?? 0;
      this.onSnap?.(m as unknown as Snap);
    }
  }
}
