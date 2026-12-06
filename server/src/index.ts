import { createServer } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { TICK_HZ } from '../../shared/src/balance';
import type { ClientMsg } from '../../shared/src/net/protocol';
import { Room } from './room';
import { EveRoom } from './eve';
import { handleAuth, verifyToken, markActive } from './auth';

const PORT = Number(process.env.PORT ?? 8787);
const room = new Room();
const eve = new EveRoom();
const peers = new WeakMap<WebSocket, ReturnType<Room['join']>>();
const evePeers = new WeakMap<WebSocket, ReturnType<EveRoom['join']>>();

const http = createServer((req, res) => {
  if (handleAuth(req, res)) return;
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rts: room.status(), eve: eve.status(), hz: TICK_HZ }));
    return;
  }
  res.writeHead(404).end();
});

const wss = new WebSocketServer({ server: http });

wss.on('connection', (ws, req) => {
  const isEve = (req.url ?? '').startsWith('/eve');
  let peer: ReturnType<Room['join']> | null = null;
  let epeer: ReturnType<EveRoom['join']> | null = null;
  ws.on('message', (buf) => {
    let msg: ClientMsg;
    try {
      msg = JSON.parse(String(buf)) as ClientMsg;
    } catch {
      return;
    }
    if (msg.t === 'hello') {
      const acc = verifyToken(msg.auth);
      if (acc) markActive(acc);
      if (isEve) {
        epeer = eve.join(ws, msg.token, acc?.name);
        evePeers.set(ws, epeer);
      } else {
        peer = room.join(ws, msg.token, acc?.name);
        peers.set(ws, peer);
      }
      return;
    }
    if (epeer) eve.onMessage(epeer, msg);
    else if (peer) room.onMessage(peer, msg);
  });
  ws.on('close', () => {
    const p = peers.get(ws);
    if (p) room.leave(p);
    const ep = evePeers.get(ws);
    if (ep) eve.leave(ep);
  });
  ws.on('error', () => { /* 客户端断链由 close 统一处理 */ });
});

// 权威循环：30Hz 固定步长。Node 的 setInterval 有抖动，用下一帧补偿把漂移压回 0
const step = 1000 / TICK_HZ;
let next = performance.now();
setInterval(() => {
  room.step();
  eve.step();
  next += step;
  const lag = performance.now() - next;
  if (lag > step * 3) next = performance.now(); // 长卡顿后不追帧，直接对齐
}, step);

http.listen(PORT, () => {
  console.log(`[starfall] authoritative server on ws://0.0.0.0:${PORT} @ ${TICK_HZ}Hz`);
});
