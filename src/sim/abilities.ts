/**
 * アクション特化「特性（アビリティ）」システム（全 32 種）。
 * 描画・DOM に依存せず、すべて決定論的（src/sim/math.ts のみ）に動作する。
 */
import type { BodyShape } from './defs';
import { hash2 } from './math';
import type { TypeId } from './types';

export type AbilityId =
  | 'intimidate' | 'drought' | 'drizzle' | 'snow_warning' | 'sand_stream'
  | 'electric_surge' | 'grassy_surge' | 'quick_entry'
  | 'counter_soul' | 'refresh_tag' | 'momentum_tag' | 'regenerator'
  | 'break_rush' | 'iron_stance' | 'sturdy'
  | 'blaze_heart' | 'torrent_heart' | 'overgrow_heart'
  | 'tough_claws' | 'sniper_eye' | 'technician' | 'adaptability'
  | 'thick_fat' | 'levitate' | 'volt_absorb' | 'water_absorb' | 'flash_fire'
  | 'static_body' | 'flame_body' | 'poison_point'
  | 'swift_swim' | 'chlorophyll';

export interface AbilityDef {
  id: AbilityId;
  name: string;
  desc: string;
  kind: 'entry' | 'tag' | 'poise' | 'offense' | 'defense' | 'contact' | 'weather';
}

export const ABILITY_DEFS: Record<AbilityId, AbilityDef> = {
  intimidate:     { id: 'intimidate',     name: '威圧の構え',     desc: '場に出たとき周囲の敵のこうげきを下げる。',               kind: 'entry' },
  drought:        { id: 'drought',        name: '日照りの心',     desc: '場に出たとき30秒間「はれ」にする。',                     kind: 'entry' },
  drizzle:        { id: 'drizzle',        name: '恵みの雨雲',     desc: '場に出たとき30秒間「あめ」にする。',                     kind: 'entry' },
  snow_warning:   { id: 'snow_warning',   name: '粉雪の呼び声',   desc: '場に出たとき30秒間「ゆき」にする。',                     kind: 'entry' },
  sand_stream:    { id: 'sand_stream',    name: '砂塵の起こり',   desc: '場に出たとき30秒間「すなあらし」にする。',               kind: 'entry' },
  electric_surge: { id: 'electric_surge', name: '帯電陣地',       desc: '場に出たとき足元にエレキフィールドを展開。',             kind: 'entry' },
  grassy_surge:   { id: 'grassy_surge',   name: '若草の芽吹き',   desc: '場に出たとき足元にグラスフィールドを展開。',             kind: 'entry' },
  quick_entry:    { id: 'quick_entry',    name: '疾風登場',       desc: '場に出た直後、すばやさが1段階上がる。',                  kind: 'entry' },
  counter_soul:   { id: 'counter_soul',   name: '反撃の魂',       desc: 'ジャスト交代成功時、交代わざ威力1.4倍＆リンク+10。',     kind: 'tag' },
  refresh_tag:    { id: 'refresh_tag',    name: '気合の一息',     desc: 'ジャスト交代成功時、HPを最大値の14%回復。',              kind: 'tag' },
  momentum_tag:   { id: 'momentum_tag',   name: '連携の勢い',     desc: 'ジャスト交代成功時、全技のクールダウンを1.5秒短縮。',    kind: 'tag' },
  regenerator:    { id: 'regenerator',    name: '再生の力',       desc: '控えに下がるとき最大HPの16%を回復。',                    kind: 'tag' },
  break_rush:     { id: 'break_rush',     name: '追撃の勢い',     desc: '相手をブレイクさせると味方の交代待ちが即回復。',         kind: 'poise' },
  iron_stance:    { id: 'iron_stance',    name: '鉄壁の体幹',     desc: '体勢ゲージの削られ方が25%軽減される。',                  kind: 'poise' },
  sturdy:         { id: 'sturdy',         name: '不屈の芯',       desc: 'HP満タン近くからの一撃を1度だけHP1で耐える。',           kind: 'poise' },
  blaze_heart:    { id: 'blaze_heart',    name: '燃え上がる心',   desc: 'HP 1/3以下のときほのお技の威力1.35倍。',                 kind: 'offense' },
  torrent_heart:  { id: 'torrent_heart',  name: '湧き上がる奔流', desc: 'HP 1/3以下のときみず技の威力1.35倍。',                   kind: 'offense' },
  overgrow_heart: { id: 'overgrow_heart', name: '芽吹く生命力',   desc: 'HP 1/3以下のときくさ技の威力1.35倍。',                   kind: 'offense' },
  tough_claws:    { id: 'tough_claws',    name: '剛爪の一撃',     desc: '近接技（弧・突進）の威力1.2倍。',                        kind: 'offense' },
  sniper_eye:     { id: 'sniper_eye',     name: '鋭き眼差し',     desc: '急所時のダメージ倍率がさらに+25%上昇。',                 kind: 'offense' },
  technician:     { id: 'technician',     name: '技巧派',         desc: '威力50以下の技と通常攻撃が1.25倍に強化。',               kind: 'offense' },
  adaptability:   { id: 'adaptability',   name: '自在の適応',     desc: 'タイプ一致ボーナスが1.5倍→1.75倍に上昇。',               kind: 'offense' },
  thick_fat:      { id: 'thick_fat',      name: '厚き護り',       desc: 'ほのお・こおり技のダメージを35%軽減。',                  kind: 'defense' },
  levitate:       { id: 'levitate',       name: '宙舞う体',       desc: 'じめんタイプの攻撃と設置岩を無効化する。',               kind: 'defense' },
  volt_absorb:    { id: 'volt_absorb',    name: '蓄電吸収',       desc: 'でんき技を無効化しHPを12%回復する。',                    kind: 'defense' },
  water_absorb:   { id: 'water_absorb',   name: '貯水吸収',       desc: 'みず技を無効化しHPを12%回復する。',                      kind: 'defense' },
  flash_fire:     { id: 'flash_fire',     name: '炎の吸収',       desc: 'ほのお技を無効化し自身のほのお技が1.25倍になる。',       kind: 'defense' },
  static_body:    { id: 'static_body',    name: '帯電の肌',       desc: '近接攻撃を受けると相手にまひを35蓄積。',                 kind: 'contact' },
  flame_body:     { id: 'flame_body',     name: '灼熱の体',       desc: '近接攻撃を受けると相手にやけどを35蓄積。',               kind: 'contact' },
  poison_point:   { id: 'poison_point',   name: '毒棘の殻',       desc: '近接攻撃を受けると相手にどくを35蓄積。',                 kind: 'contact' },
  swift_swim:     { id: 'swift_swim',     name: '激流の脚',       desc: '「あめ」のとき移動・CD回復が+18%上昇。',                 kind: 'weather' },
  chlorophyll:    { id: 'chlorophyll',    name: '陽光の葉',       desc: '「はれ」のとき移動・CD回復が+18%上昇。',                 kind: 'weather' },
};

export const ABILITY_IDS: AbilityId[] = Object.keys(ABILITY_DEFS) as AbilityId[];

/** 代表種族・御三家・伝説の固有特性マッピング */
const EXPLICIT_ABILITY: Record<string, AbilityId> = {
  ponha: 'overgrow_heart', bakedanu: 'overgrow_heart', oobake: 'counter_soul',
  hokuchi: 'blaze_heart', hiitachi: 'blaze_heart', hibanagiri: 'tough_claws',
  pachahashi: 'torrent_heart', namihashi: 'torrent_heart', narukamo: 'electric_surge',
  kororin: 'thick_fat', nebukuro: 'regenerator',
  chunpi: 'quick_entry', tsumujidori: 'quick_entry', kazamidori: 'momentum_tag',
  watabo: 'grassy_surge', watagumo: 'regenerator', watahime: 'refresh_tag',
  numapyon: 'water_absorb', sumougaeru: 'iron_stance',
  samidare: 'drizzle',
  chikari: 'static_body', hikarimai: 'volt_absorb',
  kamakko: 'technician', kamakenpou: 'sniper_eye',
  kanoko: 'chlorophyll', nishikimori: 'grassy_surge',
  urinbo: 'intimidate', moushishi: 'iron_stance',
  dontsuku: 'static_body', naridaiko: 'break_rush',
  pokapii: 'flame_body', yuagari: 'regenerator',
  jariko: 'sturdy', kiraseki: 'sturdy', iouseki: 'poison_point',
  runemask: 'levitate',
  fubukimashira: 'tough_claws', furappe: 'snow_warning', tsuraragi: 'sniper_eye',
  shiroganezuru: 'snow_warning', ginsetsu: 'snow_warning',
  dokugasa: 'poison_point', birikura: 'volt_absorb', dengasa: 'static_body',
  yunohana: 'flame_body', bonbori: 'flash_fire', yomiakari: 'flash_fire',
  tsukigane: 'iron_stance', karamusha: 'counter_soul', oboromusha: 'counter_soul',
  tekage: 'quick_entry', kageegitsune: 'adaptability', kagegatana: 'sniper_eye',
  kintsugi: 'regenerator',
  kumotatsu: 'intimidate', unryu: 'adaptability',
  enzan: 'drought', kagamimori: 'iron_stance', amakakeru: 'momentum_tag',
  ryuugane: 'tough_claws', hoshiryu: 'adaptability',
  tsuchinomiya: 'sand_stream', kakehashi: 'break_rush',
};

function strHash(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** 全 294 種に決定論的かつ生態に合った特性を割り当てる */
export function abilityOf(sp: { id: string; types: TypeId[]; base: [number, number, number, number, number, number]; shape: BodyShape; attackStyle: 'melee' | 'ranged' }): AbilityId {
  const exp = EXPLICIT_ABILITY[sp.id];
  if (exp) return exp;
  const h = hash2(strHash(sp.id) & 0xffff, (strHash(sp.id) >>> 16) & 0xffff, 421);
  const t0 = sp.types[0];
  const has = (t: TypeId): boolean => sp.types.includes(t);
  const pool: AbilityId[] = [];

  if (sp.shape === 'floater' || (has('flying') && t0 !== 'water')) pool.push('levitate');
  if (has('fire')) pool.push('flame_body', 'flash_fire', 'blaze_heart', 'drought');
  if (has('water')) pool.push('water_absorb', 'swift_swim', 'torrent_heart', 'drizzle');
  if (has('grass')) pool.push('chlorophyll', 'overgrow_heart', 'grassy_surge', 'regenerator');
  if (has('electric')) pool.push('volt_absorb', 'static_body', 'electric_surge');
  if (has('ice')) pool.push('snow_warning', 'thick_fat');
  if (has('rock') || has('steel')) pool.push('sturdy', 'iron_stance');
  if (has('ground')) pool.push('sand_stream', 'iron_stance');
  if (has('poison')) pool.push('poison_point', 'regenerator');
  if (has('fighting') || has('dark')) pool.push('intimidate', 'counter_soul', 'break_rush');
  if (has('dragon')) pool.push('adaptability', 'tough_claws', 'intimidate');
  if (has('fairy') || has('psychic') || has('ghost')) pool.push('refresh_tag', 'momentum_tag', 'levitate');
  if (has('bug')) pool.push('technician', 'quick_entry');
  if (sp.attackStyle === 'melee' && sp.base[1] >= 80) pool.push('tough_claws');
  if (sp.base[5] >= 95) pool.push('quick_entry', 'momentum_tag');
  if (sp.base[0] >= 95 || sp.base[2] >= 95) pool.push('thick_fat', 'regenerator');
  if (pool.length === 0) pool.push('technician', 'adaptability', 'counter_soul', 'sniper_eye');

  return pool[h % pool.length];
}
