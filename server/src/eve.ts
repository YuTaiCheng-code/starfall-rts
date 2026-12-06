import type { WebSocket } from 'ws';
import { TICK_HZ, MODELS, type ModelId } from '../../shared/src/balance';
import type { Cmd, ClientMsg, PilotState, ServerMsg, SocialMsg } from '../../shared/src/net/protocol';
import { encode } from '../../shared/src/net/snapshot';
import { World } from '../../shared/src/sim/world';
import { Ship } from '../../shared/src/sim/ship';
import { issueWarp } from '../../shared/src/sim/orders';
import { ORE_PRICE, SHIP_PRICE, pilotFor, savePilot, type PilotRow } from './evedb';
import { Social } from './social';

interface Peer {
  id: number;
  name: string;
  ws: WebSocket | null;
  pilot: PilotRow;
  shipId: number;
  /** 被击毁后等待复活，避免在 tick 里反复结算 */
  wrecked: boolean;
  /** 停靠/离站等状态需要推给客户端 */
  dirty: boolean;
}

const STEP = 1 / TICK_HZ;
const STATION = { x: 0, z: 0 };
const BELTS = [
  { x: 1150, z: -880, r: 420, total: 60000 },
  { x: -1280, z: 940, r: 470, total: 80000 },
];
const RAT_MODELS: ModelId[] = ['AH350', 'AH350', 'AH360', 'KV091', 'AH370'];

export class EveRoom {
  readonly world: World;
  readonly seed = 20261206;
  private peers: Peer[] = [];
  private nextPeer = 1;
  private social = new Social();
  private snapTimer = 0;
  private ratTimer = 0;
  private chatAt = new Map<number, number>();
  private stationId = 0;

  constructor() {
    this.world = new World(this.seed);
    this.world.nextPirateAt = 1e9;
    // 空间站是一艘永久无敌的停靠平台；只用它的坐标与体积做"接近"锚点
    const station = new Ship(0, 'carrier', STATION.x, STATION.z, 0, 'combat', 0, 'SC880');
    station.invulnerable = true;
    station.docked = true;
    station.throttle = 0;
    this.world.add(station);
    this.stationId = station.id;
    this.world.stations[0] = { team: 0, x: STATION.x, z: STATION.z };
    BELTS.forEach((b, i) => this.world.fields.push({ id: i, x: b.x, z: b.z, r: b.r, ore: b.total, total: b.total }));
    for (let i = 0; i < 4; i++) this.spawnRat(i);
  }

  private spawnRat(i: number): void {
    const belt = BELTS[i % 2]!;
    const a = (i * 2.1) % (Math.PI * 2);
    const model = RAT_MODELS[i % RAT_MODELS.length]!;
    const hull = MODELS[model].hull;
    const s = new Ship(this.world.ships.length, hull,
      belt.x + Math.cos(a) * belt.r * 0.75, belt.z + Math.sin(a) * belt.r * 0.75,
      a, 'combat', 2, model);
    this.world.add(s);
  }

  join(ws: WebSocket, token?: string, name?: string): Peer {
    const callsign = name ?? `CAPSULEER-${this.nextPeer}`;
    const pilot = pilotFor(callsign);
    // EVE 登录态：角色从空间站开始；避免从上次掉线的太空坐标接管
    pilot.docked = true;
    savePilot(pilot);
    let peer = this.peers.find((p) => p.name.toLowerCase() === callsign.toLowerCase() && p.ws === null);
    if (peer) {
      peer.ws = ws;
      const old = this.world.ships[peer.shipId];
      if (old && old.alive) { old.docked = true; old.invulnerable = true; old.x = STATION.x; old.z = STATION.z; }
      peer.pilot.docked = true;
      peer.dirty = true;
    } else {
      peer = { id: this.nextPeer++, name: callsign, ws, pilot, shipId: -1, wrecked: false, dirty: true };
      this.peers.push(peer);
      this.materialize(peer);
    }
    this.send(peer, {
      t: 'welcome', playerId: peer.id, team: 0, token: `eve-${peer.id}-${Date.now().toString(36)}`,
      seed: this.seed, tick: this.world.stats.tick, name: peer.name, shipId: peer.shipId,
    });
    this.sendPilot(peer);
    this.sendSnapshot(peer);
    for (const c of this.social.chatLog.slice(-12)) this.send(peer, { t: 'chat', ch: c.ch, from: c.from, tag: c.tag, text: c.text, ts: c.ts });
    this.send(peer, { t: 'social', me: this.social.allyOf(peer.id), alliances: this.social.listAllies() });
    return peer;
  }

  /** 把角色当前的活跃舰放进世界；停靠状态则在站内待命 */
  private materialize(peer: Peer): void {
    const model = peer.pilot.active;
    if (!model) { peer.shipId = -1; return; }
    const hull = MODELS[model].hull;
    const docked = peer.pilot.docked;
    const s = new Ship(this.world.ships.length, hull,
      STATION.x + (docked ? 0 : 250), STATION.z + (docked ? 0 : 330), 0, 'combat', 0, model);
    s.manual = true;
    s.weaponsOn = false;
    s.docked = docked;
    s.invulnerable = docked;
    s.cargoMax = 1200;
    this.world.add(s);
    peer.shipId = s.id;
    peer.wrecked = false;
  }

  private sendPilot(peer: Peer): void {
    const p: PilotState = {
      name: peer.pilot.name, isk: Math.round(peer.pilot.isk), ore: Math.round(peer.pilot.ore),
      active: peer.pilot.active, ships: peer.pilot.ships.slice(), docked: peer.pilot.docked,
      sec: peer.pilot.sec, kills: peer.pilot.kills, deaths: peer.pilot.deaths,
      systemSec: 0.4, home: { x: STATION.x, z: STATION.z },
      corp: this.social.allyOf(peer.id)?.tag,
      shipId: peer.shipId,
    };
    this.send(peer, { t: 'pilot', p });
    peer.dirty = false;
  }

  leave(peer: Peer): void {
    peer.ws = null;
    // 掉线不停船：把舰拉回站内，避免在太空里被 NPC 白吃
    const s = this.world.ships[peer.shipId];
    if (s && s.alive) { s.docked = true; s.invulnerable = true; }
  }

  onMessage(peer: Peer, msg: ClientMsg): void {
    if (msg.t === 'ping') { this.send(peer, { t: 'pong', ts: msg.ts }); return; }
    if (msg.t === 'social') { this.onSocial(peer, msg); return; }
    if (msg.t === 'trade') { this.send(peer, { t: 'notice', text: '市场已取代玩家挂单：停靠后在 MARKET 页交易', kind: 'warn' }); return; }
    if (msg.t !== 'cmd') return;
    this.applyCmd(peer, msg.c);
    if (peer.dirty) this.sendPilot(peer);
  }

  private onSocial(peer: Peer, msg: SocialMsg): void {
    if (msg.t === 'trade') return;
    if (msg.a === 'chat') {
      const last = this.chatAt.get(peer.id) ?? 0;
      if (Date.now() - last < 700) return;
      this.chatAt.set(peer.id, Date.now());
      const text = msg.text.trim().slice(0, 140);
      if (!text) return;
      const corp = this.social.allyOf(peer.id);
      if (msg.ch === 'alliance' && !corp) { this.send(peer, { t: 'notice', text: '尚未加入军团', kind: 'warn' }); return; }
      this.social.addChat(msg.ch, peer.name, text, corp?.tag);
      const line: ServerMsg = { t: 'chat', ch: msg.ch, from: peer.name, tag: corp?.tag, text, ts: Date.now() };
      for (const p of this.peers) {
        if (!p.ws || p.ws.readyState !== 1) continue;
        if (msg.ch === 'alliance' && this.social.allyOf(p.id)?.id !== corp?.id) continue;
        this.send(p, line);
      }
    } else if (msg.a === 'allyCreate') {
      const r = this.social.create(peer.id, msg.name, msg.tag, peer.name);
      this.send(peer, { t: 'notice', text: r.ok ? `军团 [${msg.tag.toUpperCase()}] 已建立` : r.error ?? '失败', kind: r.ok ? 'ok' : 'warn' });
      this.broadcastSocial();
    } else if (msg.a === 'allyJoin') {
      const r = this.social.join(peer.id, msg.id, peer.name);
      this.send(peer, { t: 'notice', text: r.ok ? '已加入军团' : r.error ?? '失败', kind: r.ok ? 'ok' : 'warn' });
      this.broadcastSocial();
    } else {
      this.social.leave(peer.id);
      this.send(peer, { t: 'notice', text: '已退出军团', kind: 'ok' });
      this.broadcastSocial();
    }
  }

  private broadcastSocial(): void {
    for (const p of this.peers) {
      if (!p.ws || p.ws.readyState !== 1) continue;
      this.send(p, { t: 'social', me: this.social.allyOf(p.id), alliances: this.social.listAllies() });
      if (p.dirty) this.sendPilot(p); else this.sendPilot(p);
    }
  }

  private ownShip(peer: Peer): Ship | undefined {
    const s = this.world.ships[peer.shipId];
    return s && s.alive ? s : undefined;
  }

  private applyCmd(peer: Peer, c: Cmd): void {
    const s = this.ownShip(peer);
    if (!s) {
      if (c.k === 'undock') this.undock(peer);
      return;
    }
    if (c.k === 'lock') {
      const t = this.world.ships[c.target];
      if (!t || !t.alive || t.docked || t.invulnerable || t.id === s.id) { this.send(peer, { t: 'notice', text: '目标无效', kind: 'warn' }); return; }
      s.targetId = c.target; s.lockTarget = c.target; s.lockTimer = 0; s.lockedTarget = -1;
      s.weaponsOn = true;
    } else if (c.k === 'weapons') {
      s.weaponsOn = c.on;
    } else if (c.k === 'flight') {
      const t = this.world.ships[c.target];
      if (c.mode !== 'stop' && (!t || !t.alive)) return;
      s.flightMode = c.mode;
      s.flightAnchor = c.target;
      s.flightRange = Math.max(120, Math.min(3500, c.range));
      s.hasMove = false;
      s.mining = false;
    } else if (c.k === 'mining') {
      if (c.on && !this.nearBelt(s)) { this.send(peer, { t: 'notice', text: '采矿激光超出射程：先飞近陨石带', kind: 'warn' }); return; }
      s.mining = c.on;
      if (c.on) { s.flightMode = 'stop'; s.throttle = 0.25; }
    } else if (c.k === 'dock') {
      this.dock(peer);
    } else if (c.k === 'undock') {
      this.undock(peer);
    } else if (c.k === 'buyShip') {
      this.buyShip(peer, c.id);
    } else if (c.k === 'activate') {
      this.activate(peer, c.id);
    } else if (c.k === 'sellOre') {
      const amount = Math.max(0, Math.min(peer.pilot.ore, Math.round(c.amount)));
      if (amount <= 0) return;
      peer.pilot.ore -= amount;
      peer.pilot.isk += amount * ORE_PRICE;
      savePilot(peer.pilot); peer.dirty = true;
      this.send(peer, { t: 'notice', text: `售出 ${amount} ORE · +${(amount * ORE_PRICE).toLocaleString()} ISK`, kind: 'ok' });
    } else if (c.k === 'repair') {
      if (!s.docked) return;
      s.shield = s.shieldMax; s.armor = s.armorMax; s.structure = s.structureMax; s.cap.cap = s.cap.capMax;
    } else if (c.k === 'move') {
      if (s.docked) return;
      const ids = c.ids.filter((id) => id === s.id);
      if (!ids.length) return;
      s.flightMode = 'stop'; s.flightAnchor = -1;
      s.moveX = c.x; s.moveZ = c.z; s.hasMove = true; s.throttle = 1; s.mining = false;
    } else if (c.k === 'attack') {
      const t = this.world.ships[c.target];
      if (t && t.alive && !t.docked && !t.invulnerable && t.id !== s.id) { s.targetId = c.target; s.lockTarget = c.target; s.lockTimer = 0; s.weaponsOn = true; }
    } else if (c.k === 'warp') {
      if (!s.docked) issueWarp([s], c.x, c.z);
    }
  }

  private nearBelt(s: Ship): boolean {
    for (const f of this.world.fields) {
      if (f.ore > 0 && Math.hypot(s.x - f.x, s.z - f.z) - f.r < 260) return true;
    }
    return false;
  }

  private dock(peer: Peer): void {
    const s = this.ownShip(peer);
    if (!s) return;
    const d = Math.hypot(s.x - STATION.x, s.z - STATION.z);
    if (d > 320) { this.send(peer, { t: 'notice', text: `距空间站 ${(d / 1000).toFixed(1)}km：先接近到 300m`, kind: 'warn' }); return; }
    s.docked = true; s.invulnerable = true; s.throttle = 0; s.flightMode = 'stop';
    s.mining = false; s.weaponsOn = false; s.targetId = -1; s.lockTarget = -1; s.lockedTarget = -1;
    s.x = STATION.x; s.z = STATION.z;
    s.shield = s.shieldMax; s.armor = s.armorMax; s.structure = s.structureMax; s.cap.cap = s.cap.capMax;
    peer.pilot.docked = true;
    peer.pilot.ore += s.cargo;
    s.cargo = 0;
    savePilot(peer.pilot); peer.dirty = true;
    this.send(peer, { t: 'notice', text: 'DOCKED · 舰船已修复，矿石转入空间站仓库', kind: 'ok' });
  }

  private undock(peer: Peer): void {
    const model = peer.pilot.active;
    if (!model) { this.send(peer, { t: 'notice', text: '机库里没有舰船：先买一艘', kind: 'warn' }); return; }
    const s = this.world.ships[peer.shipId];
    if (s && s.alive) {
      s.docked = false; s.invulnerable = false; s.x = STATION.x + 260; s.z = STATION.z + 340;
      s.flightMode = 'stop'; s.throttle = 0; s.heading = 0;
      s.weaponsOn = false; s.lockTarget = -1; s.lockedTarget = -1;
    } else {
      this.materialize(peer);
      const n = this.world.ships[peer.shipId];
      if (n) { n.docked = false; n.invulnerable = false; n.x = STATION.x + 260; n.z = STATION.z + 340; }
    }
    peer.pilot.docked = false; peer.wrecked = false;
    savePilot(peer.pilot); peer.dirty = true;
    this.send(peer, { t: 'notice', text: 'UNDOCKED · 舰船离开空间站', kind: 'ok' });
  }

  private buyShip(peer: Peer, id: ModelId): void {
    if (!peer.pilot.docked) { this.send(peer, { t: 'notice', text: '只能在空间站内购买舰船', kind: 'warn' }); return; }
    if (!(id in MODELS)) return;
    const price = SHIP_PRICE(id);
    if (peer.pilot.isk < price) { this.send(peer, { t: 'notice', text: `ISK 不足：需要 ${price.toLocaleString()}`, kind: 'warn' }); return; }
    peer.pilot.isk -= price;
    peer.pilot.ships.push(id);
    if (!peer.pilot.active) peer.pilot.active = id;
    savePilot(peer.pilot); peer.dirty = true;
    this.send(peer, { t: 'notice', text: `已购入 ${MODELS[id].name}`, kind: 'ok' });
  }

  private activate(peer: Peer, id: ModelId): void {
    if (!peer.pilot.docked) { this.send(peer, { t: 'notice', text: '只能在空间站内换船', kind: 'warn' }); return; }
    if (!peer.pilot.ships.includes(id)) { this.send(peer, { t: 'notice', text: '机库里没有这艘船', kind: 'warn' }); return; }
    const old = this.world.ships[peer.shipId];
    if (old && old.alive) old.alive = false;
    peer.pilot.active = id;
    this.materialize(peer);
    const s = this.world.ships[peer.shipId];
    if (s) s.docked = true;
    savePilot(peer.pilot); peer.dirty = true;
    this.sendPilot(peer);
    this.send(peer, { t: 'notice', text: `ACTIVE SHIP · ${MODELS[id].name}`, kind: 'ok' });
  }

  /** 玩家舰被击毁：爆船、掉货、回站克隆，舰船从机库消失 */
  private settleWreck(peer: Peer): void {
    if (peer.wrecked) return;
    const s = this.world.ships[peer.shipId];
    if (!s || s.alive) return;
    peer.wrecked = true;
    peer.pilot.deaths++;
    const lost = peer.pilot.active;
    if (lost) {
      const idx = peer.pilot.ships.indexOf(lost);
      if (idx >= 0) peer.pilot.ships.splice(idx, 1);
    }
    peer.pilot.ore = 0;
    peer.pilot.docked = true;
    if (!peer.pilot.ships.length) peer.pilot.ships.push('AH350');
    peer.pilot.active = peer.pilot.ships[0] ?? null;
    savePilot(peer.pilot);
    this.send(peer, { t: 'notice', text: `SHIP LOST · 克隆在空间站苏醒，${lost ? MODELS[lost].name : '舰船'} 已损毁`, kind: 'warn' });
    this.materialize(peer);
    const n = this.world.ships[peer.shipId];
    if (n) { n.docked = true; n.invulnerable = true; }
    this.sendPilot(peer);
  }

  step(): void {
    this.world.tick(STEP);
    this.snapTimer += STEP;
    this.ratTimer += STEP;
    if (this.ratTimer > 25) {
      this.ratTimer = 0;
      const rats = this.world.ships.filter((s) => s.alive && s.team === 2).length;
      if (rats < 3) this.spawnRat(this.world.ships.length);
    }
    // 赏金与击杀统计：每帧只处理 deathLog 新增的部分
    for (const p of this.peers) {
      const s = this.world.ships[p.shipId];
      if (s && !s.alive) this.settleWreck(p);
      const seen = (p as Peer & { seen?: number }).seen ?? 0;
      for (let i = seen; i < this.world.deathLog.length; i++) {
        const e = this.world.deathLog[i]!;
        if (e.v === p.shipId) continue;
        const killer = this.world.ships[e.k];
        if (killer && killer.team === 0 && killer.id === p.shipId) {
          p.pilot.kills++;
          p.pilot.isk += 15000;
          p.dirty = true;
          savePilot(p.pilot);
        }
      }
      (p as Peer & { seen?: number }).seen = this.world.deathLog.length;
    }
    if (this.snapTimer >= 1 / 10) {
      this.snapTimer = 0;
      const snap = encode(this.world);
      const raw = JSON.stringify({ t: 'snap', ...snap } satisfies ServerMsg);
      for (const p of this.peers) if (p.ws && p.ws.readyState === 1) p.ws.send(raw);
      for (const p of this.peers) if (p.dirty && p.ws && p.ws.readyState === 1) this.sendPilot(p);
    }
  }

  private send(peer: Peer, msg: ServerMsg): void {
    if (peer.ws && peer.ws.readyState === 1) peer.ws.send(JSON.stringify(msg));
  }

  private sendSnapshot(peer: Peer): void {
    if (!peer.ws || peer.ws.readyState !== 1) return;
    peer.ws.send(JSON.stringify({ t: 'snap', ...encode(this.world) } satisfies ServerMsg));
  }

  status(): { tick: number; peers: number; ships: number } {
    return { tick: this.world.stats.tick, peers: this.peers.filter((p) => p.ws !== null).length, ships: this.world.ships.length };
  }
}
