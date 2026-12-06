import { MODELS } from '../../../shared/src/balance';
import type { World } from '../../../shared/src/sim/world';

/** 战区动态播报：只吃 deathLog，不重复扫描全场 */
export function createFeed(world: World) {
  const el = document.getElementById('feed') as HTMLElement;
  let seen = 0;
  const tag = (id: number, team: number): string => {
    const s = world.ships[id];
    const who = team === 0 ? 'PLAYER_A' : team === 1 ? 'PLAYER_B' : 'PIRATE';
    return `${who} 的 ${s ? MODELS[s.modelId].name : '未知舰'}`;
  };
  return {
    update(): void {
      const log = world.deathLog;
      if (seen > log.length) seen = 0; // 新一局
      for (let i = seen; i < log.length; i++) {
        const e = log[i]!;
        const killer = e.k >= 0 ? world.ships[e.k] : undefined;
        const victim = world.ships[e.v];
        const line = document.createElement('div');
        const big = victim ? victim.hull !== 'frigate' : false;
        line.className = `fl ${big ? 'big' : ''}`;
        line.innerHTML = `${tag(e.k, killer?.team ?? 0)} <em>击毁</em> ${tag(e.v, victim?.team ?? 1)}`;
        el.appendChild(line);
        while (el.childElementCount > 8) el.firstElementChild?.remove();
        window.setTimeout(() => line.classList.add('old'), 6000);
      }
      seen = log.length;
    },
  };
}
