/**
 * 種族と技の データ（パイロット用の 少数）。
 * 種族値・タイプ・名前は 前作（Samplegame/src/data/species.ts）から 引き継ぐ。
 * 技は アクション用の 情報（発生・持続・硬直・当たりの形・クールダウン・体勢の削り）を 持つ（DESIGN §4.6）。
 */
import type { TypeId } from './types';

export type StatKey = 'hp' | 'atk' | 'def' | 'spa' | 'spd' | 'spe';
export type BoostKey = 'atk' | 'def' | 'spa' | 'spd' | 'spe';
export type Stats = Record<StatKey, number>;
export type StatusId = 'brn' | 'psn' | 'par';

export type SizeClass = 'S' | 'M' | 'L' | 'XL';
/** 体型の 類型（仮モデルの 形と 動きに 使う。ART_PIPELINE §5.4） */
export type BodyShape = 'biped' | 'quadruped' | 'bird' | 'serpent' | 'floater' | 'blob';

export type HitShape =
  /** 前方の 扇形（近接） */
  | { kind: 'arc'; range: number; halfDeg: number }
  /** 自分が 突っこむ */
  | { kind: 'dash'; dist: number; width: number }
  /** 弾 */
  | { kind: 'shot'; speed: number; radius: number; range: number; count?: number; spreadDeg?: number }
  /** 前方の 直線 */
  | { kind: 'beam'; length: number; width: number }
  /** 自分の まわりの 円 */
  | { kind: 'ring'; radius: number }
  /** 狙った 場所の 円 */
  | { kind: 'spot'; radius: number; range: number }
  /** 当たり判定なし（自分に かける） */
  | { kind: 'self' };

export type MoveEffect =
  | { kind: 'boost'; who: 'self' | 'foe'; stat: BoostKey; stages: number }
  | { kind: 'heal'; frac: number }
  | { kind: 'status'; status: StatusId; build: number };

export interface ActionMove {
  id: string;
  name: string;
  type: TypeId;
  category: 'physical' | 'special' | 'status';
  power: number;
  /** 発生までの フレーム（この間に 予兆が 出る） */
  startup: number;
  /** 当たり判定が 出ている フレーム */
  active: number;
  /** 硬直の フレーム */
  recovery: number;
  /** 硬直の うち、ここから 先は 回避・技で 切り上げられる */
  cancelFrom?: number;
  /** クールダウン（フレーム）。通常攻撃は 0 */
  cooldown: number;
  shape: HitShape;
  /** 発生の あいだに 前へ 踏みこむ 距離（m） */
  stepIn?: number;
  /** 体勢ゲージを 削る 量 */
  poise: number;
  /** 出している あいだ のけぞらない */
  armor?: boolean;
  effects?: MoveEffect[];
  /** 通常攻撃の 何段目か（1〜3）。技は 0 */
  combo?: number;
}

export interface SpeciesDef {
  id: string;
  name: string;
  types: TypeId[];
  /** HP・こうげき・ぼうぎょ・とくこう・とくぼう・すばやさ */
  base: [number, number, number, number, number, number];
  size: SizeClass;
  shape: BodyShape;
  attackStyle: 'melee' | 'ranged';
  moves: string[];
  boss?: boolean;
}

const M = (m: ActionMove): ActionMove => m;

export const MOVES: Record<string, ActionMove> = {
  // ── くさ ──
  happa_tobashi: M({
    id: 'happa_tobashi', name: 'はっぱとばし', type: 'grass', category: 'special', power: 40,
    startup: 12, active: 1, recovery: 16, cancelFrom: 8, cooldown: 240,
    shape: { kind: 'shot', speed: 21, radius: 0.35, range: 18, count: 3, spreadDeg: 13 }, poise: 6,
  }),
  tsuru_nagi: M({
    id: 'tsuru_nagi', name: 'つるなぎ', type: 'grass', category: 'physical', power: 60,
    startup: 14, active: 5, recovery: 22, cancelFrom: 12, cooldown: 300,
    shape: { kind: 'arc', range: 3.4, halfDeg: 75 }, stepIn: 1.2, poise: 16,
  }),
  nekko_tsuki: M({
    id: 'nekko_tsuki', name: 'ねっこつき', type: 'grass', category: 'special', power: 70,
    startup: 36, active: 4, recovery: 14, cooldown: 480,
    shape: { kind: 'spot', radius: 2.6, range: 14 }, poise: 22,
  }),
  komorebi: M({
    id: 'komorebi', name: 'こもれび', type: 'grass', category: 'status', power: 0,
    startup: 30, active: 1, recovery: 20, cooldown: 1500,
    shape: { kind: 'self' }, poise: 0, effects: [{ kind: 'heal', frac: 0.25 }],
  }),
  tsuno_tsuki: M({
    id: 'tsuno_tsuki', name: 'つのつき', type: 'grass', category: 'physical', power: 50,
    startup: 28, active: 10, recovery: 28, cooldown: 300,
    shape: { kind: 'dash', dist: 6, width: 1.1 }, poise: 14,
  }),
  // ── ほのお ──
  hidaruma_tackle: M({
    id: 'hidaruma_tackle', name: 'ひだるまタックル', type: 'fire', category: 'physical', power: 70,
    startup: 16, active: 12, recovery: 26, cancelFrom: 14, cooldown: 420,
    shape: { kind: 'dash', dist: 7.5, width: 1.3 }, poise: 20, armor: true,
    effects: [{ kind: 'status', status: 'brn', build: 35 }],
  }),
  hinoko_bashiri: M({
    id: 'hinoko_bashiri', name: 'ひのこばしり', type: 'fire', category: 'special', power: 40,
    startup: 9, active: 1, recovery: 14, cancelFrom: 6, cooldown: 180,
    shape: { kind: 'shot', speed: 27, radius: 0.35, range: 18 }, poise: 6,
    effects: [{ kind: 'status', status: 'brn', build: 20 }],
  }),
  honoo_no_wa: M({
    id: 'honoo_no_wa', name: 'ほのおのわ', type: 'fire', category: 'special', power: 60,
    startup: 20, active: 4, recovery: 22, cancelFrom: 12, cooldown: 420,
    shape: { kind: 'ring', radius: 3.8 }, poise: 16,
  }),
  isami_mai: M({
    id: 'isami_mai', name: 'いさみまい', type: 'normal', category: 'status', power: 0,
    startup: 24, active: 1, recovery: 10, cooldown: 1200,
    shape: { kind: 'self' }, poise: 0,
    effects: [{ kind: 'boost', who: 'self', stat: 'atk', stages: 1 }, { kind: 'boost', who: 'self', stat: 'spe', stages: 1 }],
  }),
  hi_no_tama: M({
    id: 'hi_no_tama', name: 'ひのたま', type: 'fire', category: 'special', power: 50,
    startup: 42, active: 4, recovery: 26, cooldown: 330,
    shape: { kind: 'spot', radius: 2.3, range: 13 }, poise: 12,
  }),
  // ── みず ──
  mizukiri_yaiba: M({
    id: 'mizukiri_yaiba', name: 'みずきりやいば', type: 'water', category: 'physical', power: 55,
    startup: 11, active: 4, recovery: 18, cancelFrom: 10, cooldown: 240,
    shape: { kind: 'arc', range: 3.0, halfDeg: 65 }, stepIn: 1.4, poise: 14,
  }),
  suiryuu_hou: M({
    id: 'suiryuu_hou', name: 'すいりゅうほう', type: 'water', category: 'special', power: 85,
    startup: 40, active: 8, recovery: 30, cooldown: 600,
    shape: { kind: 'beam', length: 13, width: 1.7 }, poise: 26,
  }),
  oonami_zabun: M({
    id: 'oonami_zabun', name: 'おおなみざぶん', type: 'water', category: 'special', power: 60,
    startup: 24, active: 4, recovery: 24, cancelFrom: 14, cooldown: 480,
    shape: { kind: 'ring', radius: 4.2 }, poise: 18,
  }),
  awa_dama: M({
    id: 'awa_dama', name: 'あわだま', type: 'water', category: 'special', power: 40,
    startup: 10, active: 1, recovery: 14, cancelFrom: 6, cooldown: 200,
    shape: { kind: 'shot', speed: 13, radius: 0.6, range: 16 }, poise: 8,
    effects: [{ kind: 'boost', who: 'foe', stat: 'spe', stages: -1 }],
  }),
  mizu_haji: M({
    id: 'mizu_haji', name: 'みずはじき', type: 'water', category: 'special', power: 40,
    startup: 26, active: 1, recovery: 24, cooldown: 240,
    shape: { kind: 'shot', speed: 17, radius: 0.45, range: 15 }, poise: 8,
  }),
  // ── ノーマル ──
  zutsuki_dash: M({
    id: 'zutsuki_dash', name: 'ずつきダッシュ', type: 'normal', category: 'physical', power: 45,
    startup: 26, active: 10, recovery: 30, cooldown: 270,
    shape: { kind: 'dash', dist: 5.5, width: 1.0 }, poise: 12,
  }),
  moushin: M({
    id: 'moushin', name: 'もうしん', type: 'normal', category: 'physical', power: 85,
    startup: 44, active: 16, recovery: 50, cooldown: 480,
    shape: { kind: 'dash', dist: 13, width: 2.0 }, poise: 30, armor: true,
  }),
  kiba_age: M({
    id: 'kiba_age', name: 'きばあげ', type: 'normal', category: 'physical', power: 60,
    startup: 24, active: 5, recovery: 30, cooldown: 200,
    shape: { kind: 'arc', range: 3.6, halfDeg: 70 }, poise: 18, armor: true,
  }),
  // ── じめん ──
  daichi_unari: M({
    id: 'daichi_unari', name: 'だいちうなり', type: 'ground', category: 'physical', power: 80,
    startup: 56, active: 5, recovery: 44, cooldown: 600,
    shape: { kind: 'ring', radius: 6.5 }, poise: 32, armor: true,
  }),
  jinari_dama: M({
    id: 'jinari_dama', name: 'じなりだま', type: 'ground', category: 'physical', power: 65,
    startup: 46, active: 4, recovery: 30, cooldown: 360,
    shape: { kind: 'spot', radius: 3.0, range: 16 }, poise: 20, armor: true,
  }),
  // ── でんき ──
  ikazuchi_ya: M({
    id: 'ikazuchi_ya', name: 'いかずちや', type: 'electric', category: 'special', power: 40,
    startup: 24, active: 1, recovery: 20, cooldown: 210,
    shape: { kind: 'shot', speed: 30, radius: 0.3, range: 20 }, poise: 6,
    effects: [{ kind: 'status', status: 'par', build: 25 }],
  }),
  rakurai: M({
    id: 'rakurai', name: 'らくらい', type: 'electric', category: 'special', power: 65,
    startup: 40, active: 4, recovery: 24, cooldown: 420,
    shape: { kind: 'spot', radius: 2.4, range: 15 }, poise: 18,
    effects: [{ kind: 'status', status: 'par', build: 35 }],
  }),
  // ── むし・ひこう・いわ ──
  kama_giri: M({
    id: 'kama_giri', name: 'かまぎり', type: 'bug', category: 'physical', power: 55,
    startup: 20, active: 4, recovery: 22, cooldown: 220,
    shape: { kind: 'arc', range: 2.8, halfDeg: 70 }, stepIn: 2.0, poise: 14,
  }),
  kaze_kiri: M({
    id: 'kaze_kiri', name: 'かぜきり', type: 'flying', category: 'physical', power: 55,
    startup: 20, active: 4, recovery: 20, cooldown: 220,
    shape: { kind: 'arc', range: 3.0, halfDeg: 70 }, stepIn: 2.4, poise: 14,
  }),
  nen_dama: M({
    id: 'nen_dama', name: 'ねんだま', type: 'psychic', category: 'special', power: 45,
    startup: 28, active: 1, recovery: 22, cooldown: 240,
    shape: { kind: 'shot', speed: 22, radius: 0.4, range: 20 }, poise: 8,
  }),
  iwa_otoshi: M({
    id: 'iwa_otoshi', name: 'いわおとし', type: 'rock', category: 'physical', power: 60,
    startup: 44, active: 4, recovery: 28, cooldown: 360,
    shape: { kind: 'spot', radius: 2.4, range: 12 }, poise: 20,
  }),
};

/** 通常攻撃（近接の 3 連。タイプは 種族の 1 つめ。DESIGN §4.5） */
export function basicMelee(type: TypeId, category: 'physical' | 'special'): ActionMove[] {
  const step = (n: number): ActionMove => ({
    id: `basic_${n}`, name: 'こうげき', type, category, power: n === 3 ? 16 : 10,
    startup: n === 3 ? 10 : 7, active: n === 3 ? 5 : 4, recovery: n === 3 ? 22 : 15, cancelFrom: n === 3 ? 10 : 5,
    cooldown: 0, shape: { kind: 'arc', range: n === 3 ? 2.3 : 2.0, halfDeg: n === 3 ? 75 : 60 },
    stepIn: n === 3 ? 1.1 : 0.8, poise: n === 3 ? 9 : 4, combo: n,
  });
  return [step(1), step(2), step(3)];
}

/** 通常攻撃（弾を 撃つ） */
export function basicRanged(type: TypeId, category: 'physical' | 'special'): ActionMove[] {
  return [{
    id: 'basic_shot', name: 'こうげき', type, category, power: 12,
    startup: 9, active: 1, recovery: 19, cancelFrom: 6, cooldown: 0,
    shape: { kind: 'shot', speed: 23, radius: 0.32, range: 16 }, poise: 4, combo: 1,
  }];
}

/** 交代わざ（ジャスト交代に 成功した とき 自動で 出る。DESIGN §4.10） */
export function swapMoveOf(s: SpeciesDef): ActionMove {
  return {
    id: 'swap_counter', name: 'こうたいわざ', type: s.types[0],
    category: s.base[1] >= s.base[3] ? 'physical' : 'special', power: 45,
    startup: 5, active: 5, recovery: 16, cancelFrom: 6, cooldown: 0,
    shape: { kind: 'ring', radius: 3.4 }, poise: 34, armor: true,
  };
}

const S = (s: SpeciesDef): SpeciesDef => s;

export const SPECIES: Record<string, SpeciesDef> = {
  // 主人公の 3 体（最初の 3 匹の 2 段階め）
  bakedanu: S({ id: 'bakedanu', name: 'バケダヌ', types: ['grass'], base: [65, 72, 63, 75, 70, 60], size: 'M', shape: 'biped', attackStyle: 'melee', moves: ['tsuru_nagi', 'happa_tobashi', 'nekko_tsuki', 'komorebi'] }),
  hiitachi: S({ id: 'hiitachi', name: 'ヒイタチ', types: ['fire'], base: [58, 80, 55, 68, 58, 86], size: 'M', shape: 'quadruped', attackStyle: 'melee', moves: ['hinoko_bashiri', 'hidaruma_tackle', 'honoo_no_wa', 'isami_mai'] }),
  namihashi: S({ id: 'namihashi', name: 'ナミハシ', types: ['water'], base: [65, 62, 68, 78, 72, 60], size: 'M', shape: 'bird', attackStyle: 'ranged', moves: ['awa_dama', 'mizukiri_yaiba', 'oonami_zabun', 'suiryuu_hou'] }),
  // 野生
  kororin: S({ id: 'kororin', name: 'コロリン', types: ['normal'], base: [50, 48, 42, 35, 42, 68], size: 'S', shape: 'blob', attackStyle: 'melee', moves: ['zutsuki_dash'] }),
  chikari: S({ id: 'chikari', name: 'チカリ', types: ['bug', 'electric'], base: [45, 40, 45, 60, 50, 50], size: 'S', shape: 'floater', attackStyle: 'ranged', moves: ['ikazuchi_ya'] }),
  numapyon: S({ id: 'numapyon', name: 'ヌマピョン', types: ['water'], base: [55, 55, 50, 45, 40, 45], size: 'S', shape: 'quadruped', attackStyle: 'ranged', moves: ['mizu_haji'] }),
  pokapii: S({ id: 'pokapii', name: 'ポカピー', types: ['fire'], base: [65, 50, 55, 45, 50, 35], size: 'S', shape: 'biped', attackStyle: 'melee', moves: ['hi_no_tama'] }),
  kanoko: S({ id: 'kanoko', name: 'カノコ', types: ['grass'], base: [55, 55, 50, 45, 45, 40], size: 'M', shape: 'quadruped', attackStyle: 'melee', moves: ['tsuno_tsuki'] }),
  watabo: S({ id: 'watabo', name: 'ワタボウシ', types: ['grass'], base: [55, 40, 50, 60, 60, 25], size: 'S', shape: 'biped', attackStyle: 'ranged', moves: ['happa_tobashi'] }),
  runemask: S({ id: 'runemask', name: 'ルーンマスク', types: ['rock', 'psychic'], base: [72, 90, 128, 100, 100, 20], size: 'M', shape: 'floater', attackStyle: 'ranged', moves: ['nen_dama', 'iwa_otoshi'] }),
  jariko: S({ id: 'jariko', name: 'ジャリコ', types: ['rock'], base: [50, 60, 70, 25, 35, 40], size: 'S', shape: 'blob', attackStyle: 'melee', moves: ['iwa_otoshi'] }),
  // ヌシ
  moushishi: S({ id: 'moushishi', name: 'モウシシ', types: ['normal', 'ground'], base: [104, 132, 92, 36, 62, 79], size: 'XL', shape: 'quadruped', attackStyle: 'melee', moves: ['kiba_age', 'moushin', 'daichi_unari', 'jinari_dama'], boss: true }),
  // トレーナーの 手持ち
  tsumujidori: S({ id: 'tsumujidori', name: 'ツムジドリ', types: ['normal', 'flying'], base: [62, 70, 58, 50, 52, 98], size: 'M', shape: 'bird', attackStyle: 'melee', moves: ['kaze_kiri', 'zutsuki_dash'] }),
  dontsuku: S({ id: 'dontsuku', name: 'ドンツク', types: ['electric'], base: [55, 55, 45, 55, 40, 40], size: 'M', shape: 'biped', attackStyle: 'ranged', moves: ['ikazuchi_ya', 'rakurai'] }),
  kamakko: S({ id: 'kamakko', name: 'カマッコ', types: ['bug'], base: [55, 70, 45, 30, 40, 60], size: 'M', shape: 'biped', attackStyle: 'melee', moves: ['kama_giri', 'zutsuki_dash'] }),
};

export const SIZE_RADIUS: Record<SizeClass, number> = { S: 0.42, M: 0.55, L: 0.8, XL: 1.25 };
export const SIZE_HEIGHT: Record<SizeClass, number> = { S: 0.8, M: 1.25, L: 1.9, XL: 2.6 };
export const SIZE_POISE: Record<SizeClass, number> = { S: 36, M: 60, L: 90, XL: 150 };

/** 能力値（個体値は 31 あつかい、努力値 0、性格の 補正なし。前作の 式） */
export function calcStats(s: SpeciesDef, level: number): Stats {
  const core = (base: number) => Math.floor(((2 * base + 31) * level) / 100);
  return {
    hp: core(s.base[0]) + level + 10,
    atk: core(s.base[1]) + 5,
    def: core(s.base[2]) + 5,
    spa: core(s.base[3]) + 5,
    spd: core(s.base[4]) + 5,
    spe: core(s.base[5]) + 5,
  };
}
