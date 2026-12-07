import type { WebSocket } from 'ws';
import { TICK_HZ } from '../../shared/src/balance';
import type { Cmd, ClientMsg, ServerMsg, SocialMsg } from '../../shared/src/net/protocol';
import { encode } from '../../shared/src/net/snapshot';
import { issueMove, issueAttack, applyStance, issueWarp } from '../../shared/src/sim/orders';
import { issueModule, autoLogi } from '../../shared/src/sim/modules';
import { spawnScenario } from '../../shared/src/sim/scenario';
import type { Ship } from '../../shared/src/sim/ship';
import { World } from '../../shared/src/sim/world';
import { Social } from './social';

interface Peer {
  id: number;
  team: 0 | 1;
  token: string;
  name?: string;
  ws: WebSocket | null;
  /** 掉线后保留席位的到期时间（ms） */
  expires: number;
}

const STEP = 1 / TICK_HZ;
/** 掉线后 20 秒内可用同一 token 抢回席位 */
const LOBBY_GRACE = 20_000;

export class Room {
  readonly world: World;
  readonly seed: number;
  private peers: Peer[] = [];
  private aiTimer = 0;
  private tickTimer = 0;
  private nextPeerId = 1;
  private social = new Social();
  private socialTimer = 0;
  private chatAt = new Map<number, number>();

  constructor(seed = 20261205) {
    this.seed = seed;
    this.world = new World(seed);
    spawnScenario(this.world, seed);
    // 开局双方压上：镜头一进来就是交战线，不用玩家先摆半小时队形
    this.advance(0);
    this.advance(1);
  }

  /** 整块推进：保留开局间距整体平移，避免按舰长重排 line 阵把舰队拉成几公里 */
  private advance(team: 0 | 1): void {
    const ships = this.world.ships.filter((s) => s.alive && s.team === team);
    if (!ships.length) return;
    const target = team === 0 ? -260 : 260;
    let cx = 0; let cz = 0;
    for (const s of ships) { cx += s.x; cz += s.z; }
    cx /= ships.length; cz /= ships.length;
    const dx = target - cx;
    if (Math.abs(dx) < 120) return;
    const heading = team === 0 ? 0 : Math.PI;
    for (const s of ships) {
      s.moveX = s.x + dx;
      s.moveZ = s.z + (0 - cz) * 0.5;
      s.hasMove = true;
      s.throttle = 1;
      s.heading = heading;
    }
  }

  /** 分配席位：有 token 且未过期就原座复归，否则给空位 */
  join(ws: WebSocket, token?: string, name?: string): Peer {
    const now = Date.now();
    let peer = token ? this.peers.find((p) => p.token === token) : undefined;
    if (peer) {
      peer.ws = ws;
      peer.expires = 0;
      if (name) peer.name = name;
    } else {
      const free = [0, 1].find((t) => !this.peers.some((p) => p.team === t && p.ws !== null));
      const team: 0 | 1 = (free ?? 0) as 0 | 1;
      peer = {
        id: this.nextPeerId++,
        team,
        token: `sf-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`,
        name,
        ws,
        expires: 0,
      };
      this.peers = this.peers.filter((p) => p.ws !== null || p.expires > now);
      this.peers.push(peer);
    }
    this.send(peer, {
      t: 'welcome', playerId: peer.id, team: peer.team, token: peer.token,
      seed: this.seed, tick: this.world.stats.tick, name: peer.name,
    });
    this.sendSnapshot(peer);
    this.broadcastPeers();
    this.pushSocial(peer);
    this.send(peer, { t: 'trades', list: this.social.tradeOffers() });
    for (const c of this.social.chatLog.slice(-12)) {
      this.send(peer, { t: 'chat', ch: c.ch, from: c.from, tag: c.tag, text: c.text, ts: c.ts });
    }
    return peer;
  }

  leave(peer: Peer): void {
    peer.ws = null;
    peer.expires = Date.now() + LOBBY_GRACE;
    this.broadcastPeers();
  }

  /** 客户端消息入口：所有指令都要先过"这是不是你的船"这一关 */
  onMessage(peer: Peer, msg: ClientMsg): void {
    if (msg.t === 'ping') { this.send(peer, { t: 'pong', ts: msg.ts }); return; }
    if (msg.t === 'social' || msg.t === 'trade') { this.onSocial(peer, msg); return; }
    if (msg.t !== 'cmd') return;
    this.applyCmd(peer, msg.c);
  }

  private who(peer: Peer): string { return peer.name ?? `PILOT-${peer.id}`; }

  /** 联盟 / 聊天 / 交易入口 */
  private onSocial(peer: Peer, msg: SocialMsg): void {
    if (msg.t === 'social') {
      if (msg.a === 'chat') {
        const last = this.chatAt.get(peer.id) ?? 0;
        if (Date.now() - last < 700) return;
        this.chatAt.set(peer.id, Date.now());
        const text = msg.text.trim().slice(0, 120);
        if (!text) return;
        const ally = this.social.allyOf(peer.id);
        if (msg.ch === 'alliance' && !ally) { this.send(peer, { t: 'notice', text: '未加入联盟', kind: 'warn' }); return; }
        this.social.addChat(msg.ch, this.who(peer), text, ally?.tag);
        const line: ServerMsg = { t: 'chat', ch: msg.ch, from: this.who(peer), tag: ally?.tag, text, ts: Date.now() };
        for (const p of this.peers) {
          if (!p.ws || p.ws.readyState !== 1) continue;
          if (msg.ch === 'alliance' && this.social.allyOf(p.id)?.id !== ally?.id) continue;
          this.send(p, line);
        }
      } else if (msg.a === 'allyCreate') {
        const r = this.social.create(peer.id, msg.name, msg.tag, this.who(peer));
        this.send(peer, { t: 'notice', text: r.ok ? `联盟 ${msg.tag.toUpperCase()} 已建立` : r.error ?? '失败', kind: r.ok ? 'ok' : 'warn' });
        this.broadcastSocial();
      } else if (msg.a === 'allyJoin') {
        const r = this.social.join(peer.id, msg.id, this.who(peer));
        this.send(peer, { t: 'notice', text: r.ok ? '已加入联盟' : r.error ?? '失败', kind: r.ok ? 'ok' : 'warn' });
        this.broadcastSocial();
      } else {
        this.social.leave(peer.id);
        this.send(peer, { t: 'notice', text: '已退出联盟', kind: 'ok' });
        this.broadcastSocial();
      }
      return;
    }
    // trade
    if (msg.a === 'offer') {
      const ore = Math.round(msg.ore);
      if (!Number.isFinite(ore) || ore < 10 || ore > 5000) { this.send(peer, { t: 'notice', text: '矿量 10–5000', kind: 'warn' }); return; }
      if ((this.world.economy.ore[peer.team] ?? 0) < ore) { this.send(peer, { t: 'notice', text: '矿舱不足', kind: 'warn' }); return; }
      this.world.economy.ore[peer.team] = (this.world.economy.ore[peer.team] ?? 0) - ore;
      const r = this.social.offer(peer.id, this.who(peer), peer.team, ore);
      if (!r.ok) { this.world.economy.ore[peer.team] = (this.world.economy.ore[peer.team] ?? 0) + ore; this.send(peer, { t: 'notice', text: r.error ?? '失败', kind: 'warn' }); return; }
      this.send(peer, { t: 'notice', text: `挂单 ${ore} ORE`, kind: 'ok' });
      this.broadcastTrades();
    } else if (msg.a === 'accept') {
      const r = this.social.take(msg.id, peer.id);
      if (!r.ok || r.ore === undefined) { this.send(peer, { t: 'notice', text: r.error ?? '失败', kind: 'warn' }); return; }
      this.world.economy.ore[peer.team] = (this.world.economy.ore[peer.team] ?? 0) + r.ore;
      this.send(peer, { t: 'notice', text: `收到 ${r.ore} ORE（来自 ${r.from}）`, kind: 'ok' });
      this.broadcastTrades();
    } else {
      const o = this.social.cancel(msg.id, peer.id);
      if (!o) { this.send(peer, { t: 'notice', text: '不是你的挂单', kind: 'warn' }); return; }
      this.world.economy.ore[o.team] = (this.world.economy.ore[o.team] ?? 0) + o.ore;
      this.send(peer, { t: 'notice', text: '挂单已撤回', kind: 'ok' });
      this.broadcastTrades();
    }
  }

  private pushSocial(peer: Peer): void {
    this.send(peer, { t: 'social', me: this.social.allyOf(peer.id), alliances: this.social.listAllies() });
  }

  private broadcastSocial(): void {
    for (const p of this.peers) if (p.ws && p.ws.readyState === 1) this.pushSocial(p);
  }

  private broadcastTrades(): void {
    const raw = JSON.stringify({ t: 'trades', list: this.social.tradeOffers() } satisfies ServerMsg);
    for (const p of this.peers) if (p.ws && p.ws.readyState === 1) p.ws.send(raw);
  }

  private mine(peer: Peer, ids: number[]): Ship[] {
    const out: Ship[] = [];
    for (const id of ids) {
      const s = this.world.ships[id];
      if (s && s.alive && s.team === peer.team) out.push(s);
    }
    return out;
  }

  private applyCmd(peer: Peer, c: Cmd): void {
    if (!('ids' in c)) return;
    const ships = this.mine(peer, c.ids);
    if (!ships.length) return;
    if (c.k === 'move') {
      issueMove(ships, c.x, c.z, c.heading, c.formation);
      for (const s of ships) { s.throttle = 1; }
    } else if (c.k === 'attack') {
      const t = this.world.ships[c.target];
      if (t && t.alive && t.team !== peer.team) issueAttack(ships, c.target, c.keepMove);
    } else if (c.k === 'stance') {
      for (const s of ships) applyStance([s], c.stance);
    } else if (c.k === 'module') {
      const t = this.world.ships[c.target];
      if (t && t.alive && t.team !== peer.team) issueModule(ships, c.target, c.kind);
    } else if (c.k === 'logi') {
      autoLogi(ships);
    } else if (c.k === 'mine') {
      for (const s of ships) {
        if (s.variant !== 'miner') continue;
        s.fieldId = c.field;
        s.minePhase = 'toField';
      }
    } else if (c.k === 'warp') {
      issueWarp(ships, c.x, c.z);
    }
  }

  /** 30Hz 权威步进；AI 每秒做一次索敌与阵位修正，2 秒补一次跃迁式推进 */
  step(): void {
    this.world.tick(STEP);
    this.socialTimer += STEP;
    if (this.socialTimer > 2) {
      this.socialTimer = 0;
      this.social.expire(Date.now(), (o) => {
        this.world.economy.ore[o.team] = (this.world.economy.ore[o.team] ?? 0) + o.ore;
        this.broadcastTrades();
      });
    }
    this.tickTimer += STEP;
    if (this.tickTimer >= 1 / 10) { this.tickTimer = 0; this.broadcastSnapshot(); }
    this.aiTimer += STEP;
    if (this.aiTimer < 1) return;
    this.aiTimer = 0;
    this.autoTarget(0);
    this.autoTarget(1);
    if (Math.floor(this.world.now) % 3 !== 0) return;
    this.advance(1);
    this.aiEwar();
  }

  private autoTarget(team: 0 | 1): void {
    for (const s of this.world.ships) {
      if (!s.alive || s.team !== team) continue;
      if (s.targetId >= 0 && this.world.ships[s.targetId]?.alive) continue;
      let best = -1;
      let bestD = Infinity;
      for (const o of this.world.ships) {
        if (!o.alive || o.team === team) continue;
        const d = (o.x - s.x) ** 2 + (o.z - s.z) ** 2;
        if (d < bestD) { bestD = d; best = o.id; }
      }
      s.targetId = best;
      if (best >= 0) issueAttack([s], best);
    }
  }

  /** 敌方 AI 的电子战：专挑我方重舰上 Web / ECM，让玩家的电容管理开始难受 */
  private aiEwar(): void {
    const targets = this.world.ships.filter((s) => s.alive && s.team === 0);
    const heavy = targets.sort((a, b) => b.profile.length - a.profile.length)[0];
    if (!heavy) return;
    const ecm = this.world.ships.filter((s) => s.alive && s.team === 1 && s.modules.includes('ecm'));
    if (ecm.length) issueModule(ecm, heavy.id, 'ecm');
    const web = this.world.ships.filter((s) => s.alive && s.team === 1 && s.modules.includes('web'));
    if (web.length) issueModule(web, heavy.id, 'web');
    const logi = this.world.ships.filter((s) => s.alive && s.team === 1 && s.modules.includes('logi'));
    if (logi.length) autoLogi(logi);
  }

  private send(peer: Peer, msg: ServerMsg): void {
    if (peer.ws && peer.ws.readyState === 1) peer.ws.send(JSON.stringify(msg));
  }

  private sendSnapshot(peer: Peer): void {
    if (!peer.ws || peer.ws.readyState !== 1) return;
    const snap = encode(this.world);
    peer.ws.send(JSON.stringify({ t: 'snap', ...snap } satisfies ServerMsg));
  }

  private broadcastSnapshot(): void {
    const snap = encode(this.world);
    const raw = JSON.stringify({ t: 'snap', ...snap } satisfies ServerMsg);
    for (const p of this.peers) {
      if (p.ws && p.ws.readyState === 1) p.ws.send(raw);
    }
  }

  private broadcastPeers(): void {
    const online = this.peers.filter((p) => p.ws !== null).length;
    const raw = JSON.stringify({ t: 'peers', n: online } satisfies ServerMsg);
    for (const p of this.peers) {
      if (p.ws && p.ws.readyState === 1) p.ws.send(raw);
    }
  }

  status(): { tick: number; peers: number; ships: number } {
    return { tick: this.world.stats.tick, peers: this.peers.filter((p) => p.ws !== null).length, ships: this.world.ships.length };
  }
}
