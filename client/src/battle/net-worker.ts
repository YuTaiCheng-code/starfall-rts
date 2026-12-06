/// <reference lib="webworker" />
import type { Cmd, ClientMsg, ServerMsg, SocialMsg } from '../../../shared/src/net/protocol';

/**
 * 网络 Worker：WebSocket + 心跳 + 重连全部放在主线程之外。
 * 主线程只剩"把快照贴到渲染层"，所以 8 FPS 的软渲染也不会把 RTT 测成 400ms。
 */
type ToWorker =
  | { t: 'connect'; url: string; token?: string; auth?: string }
  | { t: 'cmd'; c: Cmd }
  | { t: 'social'; m: SocialMsg };

let ws: WebSocket | null = null;
let url = '';
let token: string | undefined;
let auth: string | undefined;
let attempts = 0;
let closedByUs = false;
let pingTimer = 0;

function post(msg: unknown): void {
  (self as unknown as Worker).postMessage(msg);
}

function sendRaw(msg: ClientMsg): void {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
}

function open(): void {
  ws = new WebSocket(url);
  ws.onopen = () => {
    attempts = 0;
    sendRaw({ t: 'hello', token, auth });
    pingTimer = self.setInterval(() => sendRaw({ t: 'ping', ts: Date.now() }), 2000);
    post({ t: 'status', status: 'online' });
  };
  ws.onmessage = (ev: MessageEvent<string>) => {
    let msg: ServerMsg;
    try { msg = JSON.parse(ev.data) as ServerMsg; } catch { return; }
    if (msg.t === 'welcome') {
      token = msg.token;
      post({ t: 'welcome', playerId: msg.playerId, team: msg.team, token: msg.token, name: msg.name, shipId: msg.shipId });
    } else if (msg.t === 'pong') {
      post({ t: 'pong', rtt: Math.max(0, Date.now() - msg.ts) });
    } else if (msg.t === 'peers') {
      post({ t: 'peers', n: msg.n });
    } else if (msg.t === 'chat' || msg.t === 'social' || msg.t === 'trades' || msg.t === 'notice' || msg.t === 'pilot') {
      post(msg);
    } else {
      post(msg);
    }
  };
  ws.onclose = () => {
    self.clearInterval(pingTimer);
    if (closedByUs) { post({ t: 'status', status: 'offline' }); return; }
    post({ t: 'status', status: 'reconnecting' });
    attempts++;
    const delay = Math.min(5000, 300 * 2 ** attempts);
    self.setTimeout(open, delay);
  };
}

self.onmessage = (ev: MessageEvent<ToWorker>) => {
  const m = ev.data;
  if (m.t === 'connect') {
    url = m.url;
    token = m.token;
    auth = m.auth;
    closedByUs = false;
    post({ t: 'status', status: attempts === 0 ? 'connecting' : 'reconnecting' });
    open();
  } else if (m.t === 'cmd') {
    sendRaw({ t: 'cmd', c: m.c });
  } else if (m.t === 'social') {
    sendRaw(m.m);
  }
};
