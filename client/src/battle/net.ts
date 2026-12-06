import type { Cmd } from '../../../shared/src/net/protocol';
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
  team?: number;
  token?: string;
  tick?: number;
  ships?: Snap['ships'];
  drones?: Snap['drones'];
  ev?: Snap['ev'];
  fr?: number;
  ho?: number;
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
  team = 0;
  tick = 0;
  onSnap: ((snap: Snap) => void) | null = null;
  onStatus: (() => void) | null = null;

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
    } else if (m.t === 'snap') {
      this.tick = m.tick ?? 0;
      this.onSnap?.(m as unknown as Snap);
    }
  }
}
