/**
 * 星晶ローグライク遺跡：毎回変化する無限階層ダンジョン＆15種のレリック構築。
 * 3階ごとにヌシボス戦が発生し、階層クリアごとに3択レリックで手持ちを強化できる。
 */
import { SPECIES } from '../sim/defs';
import { hash2 } from '../sim/math';
import type { PartyMember, WeatherId } from '../sim/state';

export interface RogueRelic {
  id: string;
  name: string;
  desc: string;
  rarity: 'common' | 'rare' | 'legend';
}

export const ROGUE_RELICS: RogueRelic[] = [
  { id: 'relic_atk', name: '剛腕の晶核', desc: '物理わざのダメージが 1.18 倍になる。', rarity: 'common' },
  { id: 'relic_spa', name: '叡智の晶核', desc: '特殊わざのダメージが 1.18 倍になる。', rarity: 'common' },
  { id: 'relic_def', name: '守護の星盾', desc: '受けるすべてのダメージを 15% 軽減する。', rarity: 'common' },
  { id: 'relic_poise', name: '砕撃の楔', desc: '相手の体勢ゲージを削る力が 1.25 倍になる。', rarity: 'common' },
  { id: 'relic_cd', name: '疾風の歯車', desc: '技のクールダウン回復速度が 1.15 倍になる。', rarity: 'common' },
  { id: 'relic_dodge', name: '残像の羽飾り', desc: '回避ゲージの回復速度が 1.25 倍になる。', rarity: 'common' },
  { id: 'relic_crit', name: '星眼のレンズ', desc: '急所率が +10% 上昇する。', rarity: 'rare' },
  { id: 'relic_vamp', name: '生命の吸晶', desc: '攻撃命中時にダメージの 10% 分 HP を回復する。', rarity: 'rare' },
  { id: 'relic_regen', name: '新緑の露珠', desc: '戦闘中 4 秒ごとに最大 HP の 5% を回復する。', rarity: 'rare' },
  { id: 'relic_link', name: '共鳴の星環', desc: '星晶リンクの蓄積が 1.5 倍、威力が 1.4 倍になる。', rarity: 'rare' },
  { id: 'relic_guard', name: '反響の鏡盾', desc: 'ジャストガード時の反射体勢削りが 50% に強化。', rarity: 'rare' },
  { id: 'relic_status', name: '異変の香炉', desc: '状態異常の蓄積速度が 1.45 倍になる。', rarity: 'common' },
  { id: 'relic_boss', name: '巨獣狩りの印', desc: 'ヌシ・伝説ボスへのダメージが 1.22 倍になる。', rarity: 'legend' },
  { id: 'relic_evade', name: '虚影のマント', desc: '12% の確率で攻撃を完全にすり抜ける。', rarity: 'legend' },
  { id: 'relic_gold', name: '黄金の羅針盤', desc: 'フロア踏破時の賞金が 1.5 倍になる。', rarity: 'common' },
];

export interface RogueFloorDef {
  floor: number;
  isBoss: boolean;
  label: string;
  weather: WeatherId;
  enemyParty: PartyMember[];
  aiLevel: number;
  rewardGold: number;
}

export interface RogueRunState {
  active: boolean;
  floor: number;
  seed: number;
  relics: string[];
  pendingChoices: string[];
}

const WEATHERS: WeatherId[] = ['sunny', 'rain', 'snow', 'sandstorm', 'wind', 'fog'];
const NORMAL_POOL = [
  'bakedanu', 'hiitachi', 'namihashi', 'tsumujidori', 'watagumo', 'numapyon', 'hikarimai',
  'kamakko', 'kanoko', 'moushishi', 'dontsuku', 'pokapii', 'kiraseki', 'samidare',
  'fubukimashira', 'furappe', 'tsuraragi', 'dokugasa', 'birikura', 'bonbori', 'tekage',
];
const BOSS_POOL = ['moushishi', 'iouseki', 'runemask', 'kintsugi', 'tsukigane', 'ginsetsu', 'enzan', 'kagamimori', 'amakakeru', 'unryu', 'hoshiryu', 'ryuugane'];

export function createRogueRun(seed = 104729): RogueRunState {
  return { active: true, floor: 1, seed, relics: [], pendingChoices: [] };
}

export function generateRogueFloor(floor: number, seed: number): RogueFloorDef {
  const isBoss = floor % 3 === 0;
  const lv = Math.min(95, 18 + floor * 5);
  const weather = WEATHERS[hash2(floor, seed, 19) % WEATHERS.length];
  const pool = isBoss ? BOSS_POOL : NORMAL_POOL;
  const count = isBoss ? 1 : Math.min(3, 1 + Math.floor(floor / 2));
  const enemyParty: PartyMember[] = [];
  for (let i = 0; i < count; i++) {
    const pick = pool[hash2(floor * 11 + i, seed, 73) % pool.length];
    const sp = SPECIES[pick] ? pick : 'bakedanu';
    enemyParty.push({ species: sp, level: isBoss ? lv + 4 : lv, boss: isBoss || undefined });
  }
  return {
    floor,
    isBoss,
    label: isBoss ? `深層 ${floor}F ヌシの試練` : `遺跡 ${floor}F`,
    weather,
    enemyParty,
    aiLevel: Math.min(3, 1 + Math.floor(floor / 3)),
    rewardGold: (isBoss ? 1800 : 650) + floor * 180,
  };
}

export function pickRelicChoices(owned: string[], seed: number): string[] {
  const ownedSet = new Set(owned);
  const avail = ROGUE_RELICS.filter((r) => !ownedSet.has(r.id));
  if (avail.length === 0) return [];
  const want = Math.min(3, avail.length);
  const out: string[] = [];
  let k = 0;
  while (out.length < want && k < 80) {
    const idx = hash2(seed, k++, 313) % avail.length;
    const id = avail[idx].id;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

const WEATHER_JP: Record<string, string> = {
  sunny: 'はれ', rain: 'あめ', snow: 'ゆき', sandstorm: 'すなあらし', wind: 'そよかぜ', fog: 'きり',
};

export type RogueNodeKind = 'battle' | 'elite' | 'camp' | 'merchant';

export interface RogueFloorChoice {
  kind: RogueNodeKind;
  title: string;
  desc: string;
  rewardHint: string;
}

export interface RogueSynergy {
  id: string;
  name: string;
  desc: string;
  need: string[];
}

export const ROGUE_SYNERGIES: RogueSynergy[] = [
  { id: 'syn_destroyer', name: '剛砕の共鳴', desc: '攻撃と体勢削りがさらに +15%', need: ['relic_atk', 'relic_poise'] },
  { id: 'syn_fortress', name: '不落の星城', desc: '被ダメ軽減 +10% & 再生強化', need: ['relic_def', 'relic_regen'] },
  { id: 'syn_phantom', name: '星影の舞', desc: '急所率 +8% & 回避回復 +15%', need: ['relic_crit', 'relic_dodge'] },
];

export function activeSynergies(owned: string[]): RogueSynergy[] {
  const s = new Set(owned);
  return ROGUE_SYNERGIES.filter((syn) => syn.need.every((id) => s.has(id)));
}

export function generateFloorChoices(floor: number, seed: number): RogueFloorChoice[] {
  if (floor % 3 === 0) {
    return [{ kind: 'elite', title: `深層 ${floor}F ヌシの試練`, desc: '強力なヌシとの決戦。勝利で大量賞金＆レリック！', rewardHint: 'ヌシ討伐報酬' }];
  }
  const r = hash2(floor, seed, 887) % 3;
  const second: RogueFloorChoice = r === 0
    ? { kind: 'camp', title: '星灯のキャンプ', desc: '手持ち全員の HP を全回復して先へ進む。', rewardHint: '全員全回復' }
    : r === 1
      ? { kind: 'merchant', title: '旅の星晶商人', desc: '600円でレリックを 1 つ購入できる。', rewardHint: '600円 / レリック' }
      : { kind: 'elite', title: '強敵・精鋭の部屋', desc: '通常より強い相手に挑む。勝利で賞金 1.6 倍！', rewardHint: '賞金 1.6 倍' };
  const third: RogueFloorChoice = r === 1
    ? { kind: 'camp', title: '星灯のキャンプ', desc: '手持ち全員の HP を全回復して先へ進む。', rewardHint: '全員全回復' }
    : { kind: 'merchant', title: '旅の星晶商人', desc: '600円でレリックを 1 つ購入できる。', rewardHint: '600円 / レリック' };
  return [
    { kind: 'battle', title: `遺跡 ${floor}F 通常戦`, desc: '標準の階層戦。勝利で 3 択レリック。', rewardHint: 'レリック 3 択' },
    second,
    third,
  ];
}

export function relicById(id: string): RogueRelic | undefined {
  return ROGUE_RELICS.find((r) => r.id === id);
}

/** ローグライク遺跡ハブモーダル（ブラウザ環境のみ） */
export function openRogueHub(ctx: {
  bestFloor: number;
  run: RogueRunState;
  onStartFloor: (floor: RogueFloorDef, kind?: RogueNodeKind) => void;
  onPickRelic: (relicId: string) => void;
  onReset: () => void;
  onClose?: () => void;
}): void {
  if (typeof document === 'undefined') return;
  const old = document.getElementById('rogue-modal');
  if (old) old.remove();
  const wrap = document.createElement('div');
  wrap.id = 'rogue-modal';
  wrap.className = 'gm-modal-backdrop';
  const cur = generateRogueFloor(ctx.run.floor, ctx.run.seed);
  const ownedHtml = ctx.run.relics.length
    ? ctx.run.relics.map((id) => {
        const r = relicById(id);
        return r ? `<span class="gm-chip">${r.name}</span>` : '';
      }).join('')
    : '<span class="gm-muted">なし（階層クリアで獲得）</span>';
  const syns = activeSynergies(ctx.run.relics);
  const synHtml = syns.length
    ? `<div class="gm-chips">${syns.map((sy) => `<span class="gm-chip">★${sy.name}</span>`).join('')}</div>`
    : '';
  const choices = generateFloorChoices(ctx.run.floor, ctx.run.seed);

  let bodyHtml = '';
  if (ctx.run.pendingChoices.length > 0) {
    bodyHtml = `<p>階層クリア！ レリックを 1 つ選んでください。</p><div class="gm-card-grid">` +
      ctx.run.pendingChoices.map((id) => {
        const r = relicById(id)!;
        return `<button class="gm-card" data-relic="${r.id}"><strong>${r.name}</strong><small>${r.rarity.toUpperCase()}</small><p>${r.desc}</p></button>`;
      }).join('') + `</div>`;
  } else {
    const branchHtml = choices.map((c) => `
      <button class="gm-card" data-node="${c.kind}">
        <strong>${c.title}</strong>
        <small>${c.rewardHint}</small>
        <p>${c.desc}</p>
      </button>`).join('');
    bodyHtml = `
      <div class="gm-row"><span>最高到達: <b>${ctx.bestFloor}F</b></span><span>現在階層: <b>${cur.floor}F（${WEATHER_JP[cur.weather] ?? cur.weather}）</b></span></div>
      <div class="gm-chips">${ownedHtml}</div>
      ${synHtml}
      <div class="gm-card-grid">${branchHtml}</div>
      <div class="gm-actions">
        <button class="gm-btn primary" data-act="go">${cur.isBoss ? 'ヌシ戦に挑む' : `${cur.floor}F へ出撃`}</button>
        <button class="gm-btn" data-act="reset">最初からやり直す</button>
        <button class="gm-btn" data-act="close">閉じる</button>
      </div>`;
  }

  wrap.innerHTML = `<div class="gm-modal"><h3>星晶ローグライク遺跡</h3>${bodyHtml}</div>`;
  document.body.appendChild(wrap);
  const cleanup = (): void => {
    window.removeEventListener('keydown', onKey);
    wrap.remove();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.code === 'Escape') { e.stopPropagation(); cleanup(); ctx.onClose?.(); }
  };
  window.addEventListener('keydown', onKey);
  wrap.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest('button');
    if (!el) return;
    const rid = el.getAttribute('data-relic');
    if (rid) { cleanup(); ctx.onPickRelic(rid); return; }
    const nk = el.getAttribute('data-node') as RogueNodeKind | null;
    if (nk) {
      cleanup();
      const def = nk === 'elite' && !cur.isBoss
        ? { ...cur, label: `精鋭 ${cur.floor}F`, aiLevel: Math.min(3, cur.aiLevel + 1), rewardGold: Math.round(cur.rewardGold * 1.6), enemyParty: cur.enemyParty.map((m) => ({ ...m, level: m.level + 3 })) }
        : cur;
      ctx.onStartFloor(def, nk);
      return;
    }
    const act = el.getAttribute('data-act');
    if (act === 'go') { cleanup(); ctx.onStartFloor(cur, cur.isBoss ? 'elite' : 'battle'); }
    else if (act === 'reset') { cleanup(); ctx.onReset(); }
    else if (act === 'close') { cleanup(); ctx.onClose?.(); }
  });
}
