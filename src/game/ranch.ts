/**
 * 星晶牧場：町の東側で預かり所モンスターを最大 8 体放牧。
 * 2 分ごとに 1 枠（最大 12 枠）の素材を自動回収し、放牧中の仲間のなかよし度も少しずつ上がる。
 */
import { SPECIES } from '../sim/defs';
import { hash2 } from '../sim/math';
import { ITEMS } from './items';
import type { SaveData } from './save';

export const RANCH_MAX = 8;
export const RANCH_INTERVAL_SEC = 120;
export const RANCH_MAX_SLOTS = 12;

const TYPE_MAT: Record<string, string> = {
  grass: 'mat_herb', bug: 'mat_herb',
  fairy: 'mat_berry', normal: 'mat_berry',
  rock: 'mat_ore', ground: 'mat_ore', steel: 'mat_ore', fire: 'mat_ore',
  water: 'mat_shell', ice: 'mat_crystal',
  flying: 'mat_feather', dragon: 'mat_feather',
  psychic: 'mat_crystal', ghost: 'mat_crystal', dark: 'mat_crystal', electric: 'mat_crystal', poison: 'mat_herb', fighting: 'mat_ore',
};

export function pendingRanchSlots(save: SaveData): number {
  const list = save.ranch ?? [];
  if (list.length === 0) return 0;
  const last = save.ranchLastCollect ?? save.time;
  const elapsed = Math.max(0, save.time - last);
  return Math.min(RANCH_MAX_SLOTS, Math.floor(elapsed / RANCH_INTERVAL_SEC));
}

export function pendingRanchDrops(save: SaveData): Record<string, number> {
  const slots = pendingRanchSlots(save);
  const list = save.ranch ?? [];
  const drops: Record<string, number> = {};
  if (slots <= 0 || list.length === 0) return drops;
  for (let i = 0; i < slots; i++) {
    const sid = list[hash2(i, Math.floor((save.ranchLastCollect ?? 0) + 1), 97) % list.length];
    const sp = SPECIES[sid];
    const mat = (sp && TYPE_MAT[sp.types[0]]) || 'mat_berry';
    drops[mat] = (drops[mat] ?? 0) + 1;
  }
  return drops;
}

export function collectRanchDrops(save: SaveData): { drops: Record<string, number>; bondGain: number } {
  const slots = pendingRanchSlots(save);
  if (slots <= 0) return { drops: {}, bondGain: 0 };
  const drops = pendingRanchDrops(save);
  for (const [k, n] of Object.entries(drops)) {
    save.items[k] = (save.items[k] ?? 0) + n;
  }
  const bondGain = Math.min(12, slots * 2);
  const grazed = new Set(save.ranch ?? []);
  for (const m of save.box) {
    if (grazed.has(m.species)) m.bond = Math.min(100, (m.bond ?? 0) + bondGain);
  }
  save.ranchLastCollect = save.time;
  return { drops, bondGain };
}

export function openRanchMenu(ctx: {
  save: SaveData;
  onChange: () => void;
  onNotify: (msg: string) => void;
  onCollect?: (itemsCount: number) => void;
  onClose?: () => void;
}): void {
  if (typeof document === 'undefined') return;
  const old = document.getElementById('ranch-modal');
  if (old) old.remove();
  const save = ctx.save;
  if (!save.ranch) save.ranch = [];
  if (save.ranchLastCollect === undefined) save.ranchLastCollect = save.time;

  const render = (): void => {
    const ranch = save.ranch!;
    const slots = pendingRanchSlots(save);
    const boxSpecies = [...new Set(save.box.map((m) => m.species))];
    const curHtml = ranch.length
      ? ranch.map((sid) => `<button class="gm-chip active" data-out="${sid}">${SPECIES[sid]?.name ?? sid} ×</button>`).join('')
      : '<span class="gm-muted">放牧中のモンスターはいません</span>';
    const boxHtml = boxSpecies.filter((sid) => !ranch.includes(sid)).slice(0, 24)
      .map((sid) => `<button class="gm-chip" data-in="${sid}">+ ${SPECIES[sid]?.name ?? sid}</button>`).join('')
      || '<span class="gm-muted">預かり所から追加できる種族がありません</span>';

    wrap.innerHTML = `<div class="gm-modal">
      <h3>星晶牧場（${ranch.length} / ${RANCH_MAX} 体放牧中）</h3>
      <p class="gm-muted">2分ごとに 1 枠（最大 ${RANCH_MAX_SLOTS} 枠）素材を自動回収＆なかよし度アップ！</p>
      <div class="gm-row"><span>未回収ストック: <b>${slots} / ${RANCH_MAX_SLOTS} 枠</b></span>
        <button class="gm-btn primary small" data-act="collect" ${slots <= 0 ? 'disabled' : ''}>回収する</button>
      </div>
      <h4>放牧中（タップで外す）</h4>
      <div class="gm-chips">${curHtml}</div>
      <h4>預かり所から放牧（タップで追加）</h4>
      <div class="gm-chips">${boxHtml}</div>
      <div class="gm-actions"><button class="gm-btn" data-act="close">閉じる</button></div>
    </div>`;
  };

  const wrap = document.createElement('div');
  wrap.id = 'ranch-modal';
  wrap.className = 'gm-modal-backdrop';
  render();
  document.body.appendChild(wrap);

  let closed = false;
  const close = (): void => {
    if (closed) return;
    closed = true;
    window.removeEventListener('keydown', onKey);
    wrap.remove();
    ctx.onClose?.();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
  };
  window.addEventListener('keydown', onKey);

  wrap.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest('button');
    if (!el) return;
    const act = el.getAttribute('data-act');
    if (act === 'close') { close(); return; }
    if (act === 'collect') {
      const { drops, bondGain } = collectRanchDrops(save);
      const total = Object.values(drops).reduce((a, b) => a + b, 0);
      const summary = Object.entries(drops).map(([k, n]) => `${ITEMS[k]?.name ?? k}×${n}`).join('・');
      ctx.onNotify(summary ? `牧場回収: ${summary}（絆+${bondGain}）` : 'まだ回収できる素材がありません');
      if (total > 0) ctx.onCollect?.(total);
      ctx.onChange();
      render();
      return;
    }
    const out = el.getAttribute('data-out');
    if (out) {
      save.ranch = (save.ranch ?? []).filter((s) => s !== out);
      ctx.onChange();
      render();
      return;
    }
    const inn = el.getAttribute('data-in');
    if (inn && (save.ranch ?? []).length < RANCH_MAX) {
      save.ranch = [...(save.ranch ?? []), inn];
      if (save.ranch.length === 1) save.ranchLastCollect = save.time;
      ctx.onChange();
      render();
    }
  });
}
