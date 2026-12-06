import type { NetClient } from './net';
import type { World } from '../../../shared/src/sim/world';

/** 联盟 / 聊天 / 交易面板：C 键开关，三个页签共用一条社交链路 */
export function createSocial(net: () => NetClient | null, world: World, toast: (t: string) => void) {
  const root = document.getElementById('social') as HTMLElement;
  const log = document.getElementById('soLog') as HTMLElement;
  const mine = document.getElementById('soMine') as HTMLElement;
  const list = document.getElementById('soList') as HTMLElement;
  const offers = document.getElementById('soOffers') as HTMLElement;
  const ore = document.getElementById('soOre') as HTMLElement;
  let me: { id: string; tag: string; name: string; members: string[] } | null = null;
  let allies: { id: string; tag: string; name: string; members: string[] }[] = [];
  let offerList: { id: string; from: string; team: number; ore: number }[] = [];
  const esc = (v: string): string => v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c));

  const tab = (name: string): void => {
    for (const b of Array.from(root.querySelectorAll<HTMLElement>('[data-s]'))) b.classList.toggle('on', b.dataset.s === name);
    for (const p of ['chat', 'ally', 'trade']) document.getElementById(`so${p[0]!.toUpperCase()}${p.slice(1)}`)?.classList.toggle('on', p === name);
  };

  for (const b of Array.from(root.querySelectorAll<HTMLElement>('[data-s]'))) b.onclick = () => tab(b.dataset.s ?? 'chat');
  document.getElementById('soX')!.onclick = () => root.classList.remove('on');

  const say = (text: string, cls = ''): void => {
    const line = document.createElement('div');
    line.className = `ln ${cls}`;
    line.textContent = text;
    log.appendChild(line);
    while (log.childElementCount > 60) log.firstElementChild?.remove();
    log.scrollTop = log.scrollHeight;
  };

  const paintAlly = (): void => {
    mine.innerHTML = me
      ? `<b>[${esc(me.tag)}] ${esc(me.name)}</b> · ${me.members.length} 名成员：${me.members.map(esc).join(' / ')}`
      : '未加入联盟 · 建一个或从右侧列表加入';
    list.innerHTML = allies.length ? allies.map((a) =>
      `<div class="al"><div><b>[${esc(a.tag)}]</b> ${esc(a.name)}<br><span>${a.members.length}/24 · ${a.members.slice(0, 4).map(esc).join(', ')}</span></div>
       ${me && me.id === a.id ? '<span>MINE</span>' : `<button data-j="${a.id}">JOIN</button>`}</div>`).join('') : '<div class="so-empty">暂无联盟，先创建一个</div>';
    for (const b of Array.from(list.querySelectorAll<HTMLElement>('[data-j]'))) {
      b.onclick = () => { net()?.social({ t: 'social', a: 'allyJoin', id: b.dataset.j! }); };
    }
  };

  const paintTrades = (): void => {
    offers.innerHTML = offerList.length ? offerList.map((o) =>
      `<div class="of"><span>${esc(o.from)} <i>TEAM ${o.team}</i></span><i>${o.ore} ORE</i>
       <button data-t="${o.id}">TAKE</button></div>`).join('') : '<div class="so-empty">暂无挂单 · 挂单后同房间玩家可接手</div>';
    for (const b of Array.from(offers.querySelectorAll<HTMLElement>('[data-t]'))) {
      b.onclick = () => { net()?.social({ t: 'trade', a: 'accept', id: b.dataset.t! }); };
    }
  };

  document.getElementById('soSend')!.onclick = (): void => {
    const input = document.getElementById('soText') as HTMLInputElement;
    const ch = (document.getElementById('soCh') as HTMLSelectElement).value as 'global' | 'alliance';
    const text = input.value.trim();
    if (!text) return;
    net()?.social({ t: 'social', a: 'chat', ch, text });
    input.value = '';
  };
  (document.getElementById('soText') as HTMLInputElement).onkeydown = (e) => { if (e.key === 'Enter') document.getElementById('soSend')!.click(); };
  document.getElementById('soCreate')!.onclick = (): void => {
    const name = (document.getElementById('soName') as HTMLInputElement).value.trim();
    const tag = (document.getElementById('soTag') as HTMLInputElement).value.trim();
    if (!name || !tag) { toast('联盟名与 TAG 必填'); return; }
    net()?.social({ t: 'social', a: 'allyCreate', name, tag });
  };
  document.getElementById('soLeave')!.onclick = (): void => { net()?.social({ t: 'social', a: 'allyLeave' }); };
  document.getElementById('soOffer')!.onclick = (): void => {
    const amount = Number((document.getElementById('soAmount') as HTMLInputElement).value);
    net()?.social({ t: 'trade', a: 'offer', ore: amount });
  };

  const bind = (): void => {
    const n = net();
    if (!n) return;
    n.onChat = (m) => say(`${m.tag ? `[${m.tag}]` : `(${m.ch === 'global' ? 'GLOBAL' : 'ALLY'})`} ${m.from}: ${m.text}`);
    n.onSocial = (a, all) => { me = a; allies = all; paintAlly(); };
    n.onTrades = (l) => { offerList = l; paintTrades(); };
    n.onNotice = (t, k) => { toast(t); if (k === 'warn') say(`! ${t}`); };
  };
  bind();

  const key = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key.toLowerCase() === 'c') root.classList.toggle('on');
  };
  window.addEventListener('keydown', key);
  say('SYSTEM: 社交链路就绪。GLOBAL 频道全房间可见，联盟频道仅成员可见。');

  return {
    toggle(on?: boolean): void { root.classList.toggle('on', on ?? !root.classList.contains('on')); bind(); },
    rebind(): void { bind(); },
    update(): void {
      const pool = world.economy.ore[0] ?? 0;
      ore.textContent = `ORE ${Math.round(pool)} · 挂单从本队矿舱扣除，接手方入账`;
    },
    dispose(): void { window.removeEventListener('keydown', key); },
  };
}
