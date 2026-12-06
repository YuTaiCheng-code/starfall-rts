import type { World } from '../../../shared/src/sim/world';

/** 战后战术结算：全灭或脱离接触 15 秒后弹出，不阻断战局（无尽战区没有 Game Over） */
export function createReport(world: World) {
  const root = document.getElementById('report') as HTMLElement;
  const body = document.getElementById('rpBody') as HTMLElement;
  const close = document.getElementById('rpX') as HTMLElement;
  let idle = 0;
  let lastShots = 0;
  let lastDeaths = 0;
  let shownFor = -1;

  const sil = (): string => {
    const c = document.createElement('canvas');
    c.width = 180; c.height = 64;
    const g = c.getContext('2d')!;
    g.fillStyle = '#ffb000';
    g.beginPath();
    g.moveTo(8, 34); g.lineTo(48, 28); g.lineTo(96, 26); g.lineTo(128, 32); g.lineTo(160, 40);
    g.lineTo(128, 44); g.lineTo(96, 40); g.lineTo(48, 44); g.closePath(); g.fill();
    g.fillRect(88, 12, 26, 14); g.fillRect(114, 16, 40, 6);
    return c.toDataURL();
  };

  const paint = (idleFor: number): void => {
    let k0 = 0;
    for (const e of world.deathLog) if (world.ships[e.k]?.team === 0) k0++;
    let mvp = -1; let best = -Infinity;
    for (const s of world.ships) if (s.damageDealt > best) { best = s.damageDealt; mvp = s.id; }
    const mv = mvp >= 0 ? world.ships[mvp] : undefined;
    const lost = world.ships.filter((s) => s.team === 0 && !s.alive).length;
    const held = world.beacons.filter((b) => b.owner === 0).length;
    body.innerHTML = `
      <div class="rp-kpi"><span>击毁 / KILLS<b>${k0}</b></span><span>战损 / LOSSES<b class="bad">${lost}</b></span>
      <span>掠夺资源 / LOOT<b>${Math.round(world.economy.mined[0] ?? 0)}</b></span><span>信标 / BEACONS<b>${held}/3</b></span></div>
      <div class="rp-mvp"><img src="${sil()}" alt="silhouette"><div><span>本场 MVP</span><b>${mv ? mv.modelId : '—'}</b>
      <i>${mv ? `伤害 ${Math.round(mv.damageDealt)} · ${mv.alive ? '存活' : '已损毁'}` : '无交战记录'}</i></div></div>
      <div class="rp-note">COMBAT IDLE ${Math.round(idleFor)}S · 战区仍开放，母舰受公约保护 · 无终局结算</div>`;
    root.classList.add('on');
  };

  close.onclick = () => root.classList.remove('on');

  return {
    force(): void { idle = 16; paint(16); lastDeaths = world.deathLog.length; shownFor = world.deathLog.length; },
    update(dt: number): void {
      if (world.stats.shots !== lastShots) { lastShots = world.stats.shots; idle = 0; } else idle += dt;
      const deaths = world.deathLog.length;
      if (root.classList.contains('on')) return;
      if (idle < 15 || deaths === lastDeaths || shownFor === deaths) return;
      paint(idle);
      shownFor = deaths;
      lastDeaths = deaths;
    },
  };
}
