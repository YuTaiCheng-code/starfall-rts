import type { AllyInfo, TradeOffer } from '../../shared/src/net/protocol';

/** 联盟 / 聊天 / 交易：服务器内存态，随进程重启清空（账户仍持久化在 accounts.json） */
export class Social {
  private alliances = new Map<string, { name: string; tag: string; members: Map<number, string> }>();
  private offers = new Map<string, TradeOffer>();
  private owners = new Map<string, number>();
  chatLog: { ch: 'global' | 'alliance'; from: string; tag?: string; text: string; ts: number }[] = [];
  private seq = 1;

  allyOf(peerId: number): { id: string; name: string; tag: string; members: string[] } | null {
    for (const [id, a] of this.alliances) {
      if (a.members.has(peerId)) return { id, name: a.name, tag: a.tag, members: [...a.members.values()] };
    }
    return null;
  }

  listAllies(): AllyInfo[] {
    return [...this.alliances.entries()].map(([id, a]) => ({ id, name: a.name, tag: a.tag, members: [...a.members.values()] }));
  }

  allyMembers(id: string): number[] {
    const a = this.alliances.get(id);
    return a ? [...a.members.keys()] : [];
  }

  create(peerId: number, name: string, tag: string, who: string): { ok: boolean; id?: string; error?: string } {
    if (this.allyOf(peerId)) return { ok: false, error: '你已在联盟内' };
    const clean = name.trim().slice(0, 18);
    const t = tag.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
    if (!clean || !t) return { ok: false, error: '联盟名与 TAG 必填（TAG 2–5 位字母数字）' };
    const id = `A${this.seq++}`;
    this.alliances.set(id, { name: clean, tag: t, members: new Map([[peerId, who]]) });
    return { ok: true, id };
  }

  join(peerId: number, id: string, who: string): { ok: boolean; error?: string } {
    if (this.allyOf(peerId)) return { ok: false, error: '你已在联盟内，先退出' };
    const a = this.alliances.get(id);
    if (!a) return { ok: false, error: '联盟不存在' };
    if (a.members.size >= 24) return { ok: false, error: '联盟已满（24）' };
    a.members.set(peerId, who);
    return { ok: true };
  }

  leave(peerId: number): void {
    const a = this.allyOf(peerId);
    if (!a) return;
    const rec = this.alliances.get(a.id)!;
    rec.members.delete(peerId);
    if (!rec.members.size) this.alliances.delete(a.id);
  }

  addChat(ch: 'global' | 'alliance', from: string, text: string, tag?: string): void {
    this.chatLog.push({ ch, from, tag, text: text.slice(0, 120), ts: Date.now() });
    if (this.chatLog.length > 80) this.chatLog.shift();
  }

  tradeOffers(): TradeOffer[] {
    return [...this.offers.values()].sort((a, b) => b.at - a.at);
  }

  offer(peerId: number, from: string, team: number, ore: number): { ok: boolean; error?: string } {
    if (!Number.isFinite(ore) || ore < 10 || ore > 5000) return { ok: false, error: '交易矿量 10–5000' };
    const id = `T${this.seq++}`;
    this.offers.set(id, { id, from, team, ore: Math.round(ore), at: Date.now() });
    this.owners.set(id, peerId);
    return { ok: true };
  }

  take(id: string, peerId: number): { ok: boolean; ore?: number; from?: string; error?: string } {
    const o = this.offers.get(id);
    if (!o) return { ok: false, error: '订单已不存在' };
    if (this.owners.get(id) === peerId) return { ok: false, error: '不能吃自己的挂单' };
    this.offers.delete(id);
    this.owners.delete(id);
    return { ok: true, ore: o.ore, from: o.from };
  }

  cancel(id: string, peerId: number): TradeOffer | null {
    const o = this.offers.get(id);
    if (!o || this.owners.get(id) !== peerId) return null;
    this.offers.delete(id);
    this.owners.delete(id);
    return o;
  }

  /** 超过 10 分钟的挂单自动下架，矿退回原主 */
  expire(now: number, refund: (o: TradeOffer, peerId: number) => void): void {
    for (const [id, o] of this.offers) {
      if (now - o.at > 600_000) {
        const pid = this.owners.get(id) ?? -1;
        this.offers.delete(id);
        this.owners.delete(id);
        refund(o, pid);
      }
    }
  }
}
