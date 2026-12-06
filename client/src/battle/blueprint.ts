import { MODELS, MODEL_ORDER, HULLS, type ModelId } from '../../../shared/src/balance';
import { isUnlocked, nodesOf, progress, spendTP } from '../progression';

/** 蓝图强化：每个型号独立三条科技节点（伤害 / 生存 / 电容），共享 TP 池 */
export function createBlueprints() {
  const root = document.getElementById('bp') as HTMLElement;
  const list = document.getElementById('bpList') as HTMLElement;
  const detail = document.getElementById('bpDetail') as HTMLElement;
  const tpEl = document.getElementById('bpTP') as HTMLElement;
  let open = false;
  let current: ModelId = 'AH350';

  const pip = (lv: number): string =>
    `<span class="pip">${[0, 1, 2].map((i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</span>`;

  const select = (id: ModelId): void => {
    current = id;
    render();
  };

  const renderList = (): void => {
    list.innerHTML = MODEL_ORDER.map((id) => {
      const m = MODELS[id];
      const un = isUnlocked(id);
      const lv = nodesOf(id).reduce((a, b) => a + b, 0);
      return `<button class="brow ${id === current ? 'on' : ''} ${un ? '' : 'locked'}" data-b="${id}">
        <b>${m.name}</b><i>${un ? `TP ${lv}/9` : 'LOCKED'}</i></button>`;
    }).join('');
    for (const row of Array.from(list.querySelectorAll<HTMLElement>('[data-b]'))) {
      row.onclick = () => select(row.dataset.b as ModelId);
    }
  };

  const renderDetail = (): void => {
    const m = MODELS[current];
    const un = isUnlocked(current);
    const lv = nodesOf(current);
    const store = progress();
    const node = (i: 0 | 1 | 2, label: string, effect: string): string => `
      <div class="node"><div class="nd-h"><span>${label}</span>${pip(lv[i])}</div>
        <div class="nd-b"><span>${effect} × Lv${lv[i]}</span>
        <button data-n="${i}" ${!un || lv[i] >= 3 || store.tp <= 0 ? 'disabled' : ''}>+ TP</button></div></div>`;
    detail.innerHTML = `
      <div class="bd-h"><b>${m.name}</b><i>${m.role} // ${m.tag}</i></div>
      <div class="bd-en">${HULLS[m.hull].label.toUpperCase()} · ${un ? 'BLUEPRINT OWNED' : 'BLUEPRINT LOCKED'}</div>
      <div class="bd-desc">${m.desc}</div>
      <div class="bd-grid">
        <span>SHIELD<b>${m.shield}</b></span><span>ARMOR<b>${m.armor}</b></span>
        <span>STRUCT<b>${m.structure}</b></span><span>CAP<b>${m.capacitor}</b></span>
        <span>TURRETS<b>${m.turrets}× ${m.turret.toUpperCase()}</b></span><span>PDC<b>${(m.pdc * 100).toFixed(0)}%</b></span>
        <span>RANGE<b>${(m.range / 1000).toFixed(1)} KM</b></span><span>SPEED<b>${m.speed} M/S</b></span>
      </div>
      ${node(0, 'WEAPON', m.tp[0])}
      ${node(1, 'SURVIVAL', m.tp[1])}
      ${node(2, 'CAPACITOR', m.tp[2])}
      ${un ? '' : '<div class="bd-lock">未解锁的蓝图无法强化 · 击毁敌舰 / 信标积分 / 母舰升级</div>'}`;
    for (const btn of Array.from(detail.querySelectorAll<HTMLElement>('[data-n]'))) {
      btn.onclick = () => {
        if (spendTP(current, Number(btn.dataset.n) as 0 | 1 | 2)) render();
      };
    }
  };

  function render(): void {
    tpEl.textContent = `TP ${progress().tp}`;
    renderList();
    renderDetail();
  }

  return {
    get visible() { return open; },
    toggle(on?: boolean): boolean {
      open = on ?? !open;
      root.classList.toggle('on', open);
      if (open) render();
      return open;
    },
    close(): void { open = false; root.classList.remove('on'); },
    refresh: render,
    openAt(id: ModelId): void { current = id; open = true; root.classList.add('on'); render(); },
  };
}
