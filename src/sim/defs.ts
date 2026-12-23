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
  /** レベルで 覚える 技（[レベル, 技]。レベルの 小さい 順）。進化の 前後で 同じ 表を 使う */
  learn: readonly (readonly [number, string])[];
  /** 捕まえやすさ（1〜255。前作と 同じ 値） */
  catchRate: number;
  /** 倒した ときの 経験値の もと */
  expYield: number;
  growth: Growth;
  /** 進化（この レベルに なると、戦いの あとで 進化する） */
  evo?: { to: string; level: number };
}

export type Growth = 'fast' | 'medium_fast' | 'medium_slow' | 'slow' | 'erratic';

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
  // ── P1 で 足した 技（名前は 前作から。形と 時間は この 作品の もの） ──
  subashiko_attack: M({
    id: 'subashiko_attack', name: 'すばしこアタック', type: 'normal', category: 'physical', power: 40,
    startup: 10, active: 8, recovery: 18, cancelFrom: 8, cooldown: 200,
    shape: { kind: 'dash', dist: 6.5, width: 1.0 }, poise: 10,
  }),
  mamori_kamae: M({
    id: 'mamori_kamae', name: 'まもりのかまえ', type: 'normal', category: 'status', power: 0,
    startup: 20, active: 1, recovery: 10, cooldown: 1200,
    shape: { kind: 'self' }, poise: 0,
    effects: [{ kind: 'boost', who: 'self', stat: 'def', stages: 1 }, { kind: 'boost', who: 'self', stat: 'spd', stages: 1 }],
  }),
  donguri_hou: M({
    id: 'donguri_hou', name: 'どんぐりほう', type: 'grass', category: 'physical', power: 80,
    startup: 30, active: 1, recovery: 26, cooldown: 480,
    shape: { kind: 'shot', speed: 26, radius: 0.7, range: 20 }, poise: 24,
  }),
  hibana_tsubute: M({
    id: 'hibana_tsubute', name: 'ひばなのつぶて', type: 'fire', category: 'special', power: 40,
    startup: 16, active: 1, recovery: 18, cancelFrom: 8, cooldown: 210,
    shape: { kind: 'shot', speed: 20, radius: 0.35, range: 16, count: 2, spreadDeg: 10 }, poise: 6,
    effects: [{ kind: 'status', status: 'brn', build: 15 }],
  }),
  moeru_kakeashi: M({
    id: 'moeru_kakeashi', name: 'もえるかけあし', type: 'fire', category: 'physical', power: 50,
    startup: 14, active: 10, recovery: 20, cancelFrom: 10, cooldown: 300,
    shape: { kind: 'dash', dist: 6.5, width: 1.1 }, poise: 12,
    effects: [{ kind: 'boost', who: 'self', stat: 'spe', stages: 1 }],
  }),
  kaen_kobushi: M({
    id: 'kaen_kobushi', name: 'かえんのこぶし', type: 'fire', category: 'physical', power: 75,
    startup: 18, active: 5, recovery: 24, cancelFrom: 14, cooldown: 360,
    shape: { kind: 'arc', range: 3.0, halfDeg: 55 }, stepIn: 1.8, poise: 22,
    effects: [{ kind: 'status', status: 'brn', build: 30 }],
  }),
  nukunuku: M({
    id: 'nukunuku', name: 'ぬくぬく', type: 'fire', category: 'status', power: 0,
    startup: 30, active: 1, recovery: 20, cooldown: 1500,
    shape: { kind: 'self' }, poise: 0, effects: [{ kind: 'heal', frac: 0.25 }],
  }),
  shibuki_dash: M({
    id: 'shibuki_dash', name: 'しぶきダッシュ', type: 'water', category: 'physical', power: 40,
    startup: 10, active: 8, recovery: 18, cancelFrom: 8, cooldown: 200,
    shape: { kind: 'dash', dist: 6.0, width: 1.0 }, poise: 10,
  }),
  uzumaki_hadou: M({
    id: 'uzumaki_hadou', name: 'うずまきはどう', type: 'water', category: 'special', power: 70,
    startup: 34, active: 4, recovery: 22, cooldown: 420,
    shape: { kind: 'spot', radius: 3.0, range: 15 }, poise: 20,
  }),
  pachipachi_inazuma: M({
    id: 'pachipachi_inazuma', name: 'ぱちぱちいなずま', type: 'electric', category: 'special', power: 40,
    startup: 18, active: 1, recovery: 18, cancelFrom: 8, cooldown: 200,
    shape: { kind: 'shot', speed: 24, radius: 0.32, range: 17 }, poise: 6,
    effects: [{ kind: 'status', status: 'par', build: 15 }],
  }),
  biribiri_punch: M({
    id: 'biribiri_punch', name: 'びりびりパンチ', type: 'electric', category: 'physical', power: 75,
    startup: 18, active: 5, recovery: 24, cancelFrom: 14, cooldown: 360,
    shape: { kind: 'arc', range: 3.0, halfDeg: 55 }, stepIn: 1.8, poise: 22,
    effects: [{ kind: 'status', status: 'par', build: 30 }],
  }),
  shunkan_jab: M({
    id: 'shunkan_jab', name: 'しゅんかんジャブ', type: 'fighting', category: 'physical', power: 40,
    startup: 8, active: 4, recovery: 14, cancelFrom: 6, cooldown: 180,
    shape: { kind: 'arc', range: 2.4, halfDeg: 50 }, stepIn: 1.6, poise: 12,
  }),
  chonchon_geri: M({
    id: 'chonchon_geri', name: 'ちょんちょんげり', type: 'fighting', category: 'physical', power: 60,
    startup: 14, active: 6, recovery: 20, cancelFrom: 10, cooldown: 280,
    shape: { kind: 'arc', range: 3.0, halfDeg: 80 }, stepIn: 2.2, poise: 20,
  }),
  oshidashi: M({
    id: 'oshidashi', name: 'おしだし', type: 'fighting', category: 'physical', power: 80,
    startup: 30, active: 12, recovery: 34, cooldown: 480,
    shape: { kind: 'dash', dist: 8, width: 1.8 }, poise: 30, armor: true,
  }),
  tsumujikaze: M({
    id: 'tsumujikaze', name: 'つむじかぜ', type: 'flying', category: 'special', power: 40,
    startup: 16, active: 1, recovery: 18, cancelFrom: 8, cooldown: 200,
    shape: { kind: 'shot', speed: 19, radius: 0.5, range: 16 }, poise: 8,
  }),
  kogarashi_yaiba: M({
    id: 'kogarashi_yaiba', name: 'こがらしのやいば', type: 'flying', category: 'special', power: 75,
    startup: 30, active: 6, recovery: 26, cooldown: 480,
    shape: { kind: 'beam', length: 11, width: 1.6 }, poise: 22,
  }),
  kajikaji: M({
    id: 'kajikaji', name: 'かじかじ', type: 'bug', category: 'physical', power: 40,
    startup: 14, active: 4, recovery: 18, cancelFrom: 8, cooldown: 200,
    shape: { kind: 'arc', range: 2.2, halfDeg: 60 }, stepIn: 1.6, poise: 10,
  }),
  hari_ame: M({
    id: 'hari_ame', name: 'はりのあめ', type: 'bug', category: 'physical', power: 35,
    startup: 20, active: 1, recovery: 22, cooldown: 300,
    shape: { kind: 'shot', speed: 25, radius: 0.3, range: 17, count: 5, spreadDeg: 9 }, poise: 6,
  }),
  yurayura_kousen: M({
    id: 'yurayura_kousen', name: 'ゆらゆらこうせん', type: 'bug', category: 'special', power: 75,
    startup: 34, active: 6, recovery: 26, cooldown: 480,
    shape: { kind: 'beam', length: 12, width: 1.4 }, poise: 20,
  }),
  ishikoro_nage: M({
    id: 'ishikoro_nage', name: 'いしころなげ', type: 'rock', category: 'physical', power: 50,
    startup: 24, active: 1, recovery: 22, cooldown: 240,
    shape: { kind: 'shot', speed: 20, radius: 0.45, range: 15 }, poise: 12,
  }),
  doronko_tackle: M({
    id: 'doronko_tackle', name: 'どろんこタックル', type: 'ground', category: 'physical', power: 50,
    startup: 24, active: 10, recovery: 26, cooldown: 280,
    shape: { kind: 'dash', dist: 5.5, width: 1.2 }, poise: 14,
  }),
  doshin_doshin: M({
    id: 'doshin_doshin', name: 'どしんどしん', type: 'ground', category: 'physical', power: 75,
    startup: 36, active: 5, recovery: 30, cooldown: 480,
    shape: { kind: 'ring', radius: 4.6 }, poise: 26, armor: true,
  }),
  yuragi_nenpa: M({
    id: 'yuragi_nenpa', name: 'ゆらぎのねんぱ', type: 'psychic', category: 'special', power: 50,
    startup: 30, active: 4, recovery: 22, cooldown: 300,
    shape: { kind: 'spot', radius: 2.4, range: 15 }, poise: 12,
  }),
  rune_hikari: M({
    id: 'rune_hikari', name: 'ルーンのひかり', type: 'psychic', category: 'special', power: 70,
    startup: 40, active: 6, recovery: 28, cooldown: 480,
    shape: { kind: 'beam', length: 13, width: 1.5 }, poise: 20,
    effects: [{ kind: 'boost', who: 'foe', stat: 'spd', stages: -1 }],
  }),
  gabutto_hitokami: M({
    id: 'gabutto_hitokami', name: 'がぶっとひとかみ', type: 'dark', category: 'physical', power: 60,
    startup: 14, active: 4, recovery: 20, cancelFrom: 12, cooldown: 260,
    shape: { kind: 'arc', range: 2.6, halfDeg: 55 }, stepIn: 2.0, poise: 18,
  }),
  yami_uchi: M({
    id: 'yami_uchi', name: 'やみうち', type: 'dark', category: 'physical', power: 80,
    startup: 20, active: 10, recovery: 28, cancelFrom: 16, cooldown: 480,
    shape: { kind: 'dash', dist: 9, width: 1.5 }, poise: 26, armor: true,
  }),
  kurogane_tsume: M({
    id: 'kurogane_tsume', name: 'くろがねのつめ', type: 'steel', category: 'physical', power: 55,
    startup: 12, active: 4, recovery: 18, cancelFrom: 10, cooldown: 240,
    shape: { kind: 'arc', range: 2.8, halfDeg: 65 }, stepIn: 1.6, poise: 14,
  }),
  hagane_issen: M({
    id: 'hagane_issen', name: 'はがねいっせん', type: 'steel', category: 'physical', power: 85,
    startup: 24, active: 10, recovery: 30, cancelFrom: 18, cooldown: 540,
    shape: { kind: 'dash', dist: 10, width: 1.6 }, poise: 28, armor: true,
  }),
  hohoemi_kaze: M({
    id: 'hohoemi_kaze', name: 'ほほえみのかぜ', type: 'fairy', category: 'special', power: 40,
    startup: 16, active: 1, recovery: 18, cancelFrom: 8, cooldown: 220,
    shape: { kind: 'shot', speed: 18, radius: 0.45, range: 16, count: 3, spreadDeg: 16 }, poise: 6,
  }),
  hana_fubuki: M({
    id: 'hana_fubuki', name: 'はなふぶき', type: 'fairy', category: 'special', power: 80,
    startup: 30, active: 5, recovery: 26, cooldown: 540,
    shape: { kind: 'ring', radius: 5.0 }, poise: 24,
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

type Learn = readonly (readonly [number, string])[];

/** 進化の 系統ごとの「レベルで 覚える 技」 */
const L: Record<string, Learn> = {
  ponha: [[1, 'happa_tobashi'], [7, 'tsuru_nagi'], [13, 'komorebi'], [18, 'nekko_tsuki'], [26, 'gabutto_hitokami'], [36, 'yami_uchi'], [42, 'donguri_hou']],
  hokuchi: [[1, 'hinoko_bashiri'], [7, 'moeru_kakeashi'], [13, 'isami_mai'], [18, 'hidaruma_tackle'], [24, 'honoo_no_wa'], [36, 'hagane_issen'], [42, 'kaen_kobushi']],
  pachahashi: [[1, 'awa_dama'], [7, 'mizukiri_yaiba'], [13, 'shibuki_dash'], [18, 'oonami_zabun'], [26, 'suiryuu_hou'], [36, 'rakurai'], [42, 'uzumaki_hadou']],
  kororin: [[1, 'zutsuki_dash'], [8, 'subashiko_attack'], [16, 'isami_mai'], [24, 'moushin']],
  tsumujidori: [[1, 'tsumujikaze'], [6, 'zutsuki_dash'], [12, 'kaze_kiri'], [20, 'subashiko_attack'], [28, 'isami_mai'], [32, 'kogarashi_yaiba']],
  watabo: [[1, 'happa_tobashi'], [8, 'hohoemi_kaze'], [14, 'komorebi'], [18, 'nekko_tsuki'], [30, 'hana_fubuki'], [38, 'donguri_hou']],
  numapyon: [[1, 'mizu_haji'], [8, 'doronko_tackle'], [14, 'awa_dama'], [20, 'shunkan_jab'], [24, 'oshidashi'], [32, 'oonami_zabun']],
  chikari: [[1, 'pachipachi_inazuma'], [7, 'kajikaji'], [13, 'ikazuchi_ya'], [20, 'hari_ame'], [24, 'yurayura_kousen'], [30, 'rakurai']],
  kamakko: [[1, 'kajikaji'], [6, 'zutsuki_dash'], [12, 'kama_giri'], [18, 'shunkan_jab'], [24, 'isami_mai'], [28, 'chonchon_geri'], [34, 'hari_ame']],
  kanoko: [[1, 'tsuno_tsuki'], [8, 'happa_tobashi'], [15, 'komorebi'], [22, 'tsuru_nagi'], [30, 'moushin'], [36, 'donguri_hou']],
  urinbo: [[1, 'zutsuki_dash'], [8, 'doronko_tackle'], [15, 'kiba_age'], [22, 'jinari_dama'], [28, 'moushin'], [34, 'daichi_unari']],
  dontsuku: [[1, 'pachipachi_inazuma'], [8, 'zutsuki_dash'], [14, 'ikazuchi_ya'], [20, 'rakurai'], [26, 'biribiri_punch'], [30, 'oshidashi'], [36, 'doshin_doshin']],
  pokapii: [[1, 'hibana_tsubute'], [8, 'zutsuki_dash'], [14, 'hi_no_tama'], [22, 'honoo_no_wa'], [28, 'nukunuku'], [34, 'kaen_kobushi']],
  jariko: [[1, 'ishikoro_nage'], [8, 'zutsuki_dash'], [15, 'iwa_otoshi'], [22, 'mamori_kamae'], [28, 'doshin_doshin']],
  runemask: [[1, 'nen_dama'], [1, 'iwa_otoshi'], [20, 'yuragi_nenpa'], [28, 'rune_hikari'], [34, 'mamori_kamae']],
};

type Row = [id: string, name: string, types: TypeId[], base: SpeciesDef['base'], size: SizeClass, shape: BodyShape,
  style: 'melee' | 'ranged', line: string, catchRate: number, expYield: number, growth: Growth, evo?: [string, number]];

/** 種族値・タイプ・捕まえやすさ・経験値は 前作と 同じ。大きさと 体型は 納品された モデルに 合わせた */
const ROWS: Row[] = [
  // 最初の 3 匹
  ['ponha', 'ポンハ', ['grass'], [50, 52, 48, 60, 55, 45], 'S', 'biped', 'melee', 'ponha', 45, 62, 'medium_slow', ['bakedanu', 16]],
  ['bakedanu', 'バケダヌ', ['grass'], [65, 72, 63, 75, 70, 60], 'M', 'biped', 'melee', 'ponha', 45, 142, 'medium_slow', ['oobake', 36]],
  ['oobake', 'オオバケ', ['grass', 'dark'], [82, 114, 76, 104, 76, 78], 'L', 'biped', 'melee', 'ponha', 45, 265, 'medium_slow'],
  ['hokuchi', 'ホクチ', ['fire'], [44, 58, 42, 55, 45, 65], 'S', 'biped', 'melee', 'hokuchi', 45, 62, 'medium_slow', ['hiitachi', 16]],
  ['hiitachi', 'ヒイタチ', ['fire'], [58, 80, 55, 68, 58, 86], 'M', 'quadruped', 'melee', 'hokuchi', 45, 142, 'medium_slow', ['hibanagiri', 36]],
  ['hibanagiri', 'ヒバナギリ', ['fire', 'steel'], [76, 122, 82, 80, 68, 102], 'M', 'biped', 'melee', 'hokuchi', 45, 265, 'medium_slow'],
  ['pachahashi', 'パチャハシ', ['water'], [50, 48, 52, 58, 56, 45], 'S', 'bird', 'ranged', 'pachahashi', 45, 62, 'medium_slow', ['namihashi', 16]],
  ['namihashi', 'ナミハシ', ['water'], [65, 62, 68, 78, 72, 60], 'M', 'bird', 'ranged', 'pachahashi', 45, 142, 'medium_slow', ['narukamo', 36]],
  ['narukamo', 'ナルカモ', ['water', 'electric'], [88, 65, 84, 118, 95, 80], 'L', 'bird', 'ranged', 'pachahashi', 45, 265, 'medium_slow'],
  // 野に いる もの
  ['kororin', 'コロリン', ['normal'], [50, 48, 42, 35, 42, 68], 'S', 'blob', 'melee', 'kororin', 255, 52, 'medium_fast'],
  ['tsumujidori', 'ツムジドリ', ['normal', 'flying'], [62, 70, 58, 50, 52, 98], 'M', 'bird', 'melee', 'tsumujidori', 120, 122, 'medium_slow', ['kazamidori', 32]],
  ['kazamidori', 'カザミドリ', ['normal', 'flying'], [68, 108, 64, 52, 76, 127], 'M', 'bird', 'melee', 'tsumujidori', 45, 230, 'medium_slow'],
  ['watabo', 'ワタボウシ', ['grass'], [55, 40, 50, 60, 60, 25], 'S', 'biped', 'ranged', 'watabo', 235, 56, 'medium_fast', ['watagumo', 18]],
  ['watagumo', 'ワタグモ', ['grass', 'fairy'], [65, 50, 65, 80, 80, 65], 'S', 'biped', 'ranged', 'watabo', 120, 130, 'medium_fast', ['watahime', 34]],
  ['watahime', 'ワタヒメ', ['grass', 'fairy'], [92, 48, 84, 106, 122, 58], 'M', 'biped', 'ranged', 'watabo', 45, 225, 'medium_fast'],
  ['numapyon', 'ヌマピョン', ['water'], [55, 55, 50, 45, 40, 45], 'S', 'quadruped', 'ranged', 'numapyon', 200, 56, 'medium_slow', ['sumougaeru', 24]],
  ['sumougaeru', 'スモウガエル', ['water', 'fighting'], [108, 118, 92, 42, 75, 60], 'M', 'biped', 'melee', 'numapyon', 45, 220, 'medium_slow'],
  ['chikari', 'チカリ', ['bug', 'electric'], [45, 40, 45, 60, 50, 50], 'S', 'floater', 'ranged', 'chikari', 190, 56, 'erratic', ['hikarimai', 22]],
  ['hikarimai', 'ヒカリマイ', ['bug', 'electric'], [60, 45, 55, 122, 91, 132], 'M', 'biped', 'ranged', 'chikari', 45, 220, 'erratic'],
  ['kamakko', 'カマッコ', ['bug'], [55, 70, 45, 30, 40, 60], 'M', 'biped', 'melee', 'kamakko', 180, 58, 'medium_fast', ['kamakenpou', 28]],
  ['kamakenpou', 'カマケンポウ', ['bug', 'fighting'], [64, 130, 70, 42, 74, 120], 'M', 'biped', 'melee', 'kamakko', 45, 225, 'medium_fast'],
  ['kanoko', 'カノコ', ['grass'], [55, 55, 50, 45, 45, 40], 'M', 'quadruped', 'melee', 'kanoko', 190, 56, 'medium_fast', ['nishikimori', 30]],
  ['nishikimori', 'ニシキモリ', ['grass', 'normal'], [96, 118, 86, 55, 85, 65], 'L', 'quadruped', 'melee', 'kanoko', 45, 225, 'medium_fast'],
  ['urinbo', 'ウリンボ', ['normal'], [55, 65, 50, 30, 40, 60], 'S', 'quadruped', 'melee', 'urinbo', 190, 58, 'medium_fast', ['moushishi', 28]],
  ['moushishi', 'モウシシ', ['normal', 'ground'], [104, 132, 92, 36, 62, 79], 'XL', 'quadruped', 'melee', 'urinbo', 45, 225, 'medium_fast'],
  ['dontsuku', 'ドンツク', ['electric'], [55, 55, 45, 55, 40, 40], 'M', 'biped', 'ranged', 'dontsuku', 190, 56, 'medium_fast', ['naridaiko', 30]],
  ['naridaiko', 'ナリダイコ', ['electric', 'fighting'], [100, 130, 90, 90, 75, 30], 'L', 'biped', 'melee', 'dontsuku', 45, 220, 'medium_fast'],
  ['pokapii', 'ポカピー', ['fire'], [65, 50, 55, 45, 50, 35], 'S', 'quadruped', 'melee', 'pokapii', 190, 58, 'medium_fast', ['yuagari', 34]],
  ['yuagari', 'ユアガリ', ['fire', 'normal'], [145, 75, 82, 85, 93, 25], 'L', 'quadruped', 'melee', 'pokapii', 45, 225, 'medium_fast'],
  ['jariko', 'ジャリコ', ['rock'], [50, 60, 70, 25, 35, 40], 'S', 'blob', 'melee', 'jariko', 200, 55, 'medium_slow'],
  ['runemask', 'ルーンマスク', ['rock', 'psychic'], [72, 90, 128, 100, 100, 20], 'M', 'floater', 'ranged', 'runemask', 45, 185, 'slow'],
];

export const SPECIES: Record<string, SpeciesDef> = {};
for (const [id, name, types, base, size, shape, attackStyle, line, catchRate, expYield, growth, evo] of ROWS) {
  SPECIES[id] = { id, name, types, base, size, shape, attackStyle, learn: L[line], catchRate, expYield, growth, evo: evo ? { to: evo[0], level: evo[1] } : undefined };
}

/** その レベルで 使える 技（覚えた 順の、新しい 4 つ） */
export function movesAtLevel(s: SpeciesDef, level: number): string[] {
  const known = knownMoves(s, level);
  return known.slice(Math.max(0, known.length - 4));
}

/** その レベルまでに 覚える 技（古い 順） */
export function knownMoves(s: SpeciesDef, level: number): string[] {
  const out: string[] = [];
  for (const [lv, id] of s.learn) if (lv <= level && !out.includes(id)) out.push(id);
  return out;
}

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

// ── 成長（前作の src/data/growth.ts と 同じ 式。端末で 結果が 変わる 関数は 使わない） ──

export const MAX_LEVEL = 100;

/** レベル n に 必要な 累計の 経験値 */
export function expForLevel(g: Growth, n: number): number {
  if (n <= 1) return 0;
  const n3 = n * n * n;
  switch (g) {
    case 'fast': return Math.floor((4 * n3) / 5);
    case 'medium_fast': return n3;
    case 'medium_slow': return Math.max(0, Math.floor((6 * n3) / 5 - 15 * n * n + 100 * n - 140));
    case 'slow': return Math.floor((5 * n3) / 4);
    case 'erratic':
      if (n <= 50) return Math.floor((n3 * (100 - n)) / 50);
      if (n <= 68) return Math.floor((n3 * (150 - n)) / 100);
      if (n <= 98) return Math.floor((n3 * Math.floor((1911 - 10 * n) / 3)) / 500);
      return Math.floor((n3 * (160 - n)) / 100);
  }
}

/** 倒した 相手 1 匹ぶんの 経験値（レベルの 差で 増減する）。share: 場に 出ていない 仲間は 0.5 */
export function expGain(base: number, foeLv: number, myLv: number, share: number): number {
  const r = (2 * foeLv + 10) / (foeLv + myLv + 10);
  const exp = Math.floor(((base * foeLv) / 5) * r * r * Math.sqrt(r)) + 1;
  return Math.max(1, Math.floor(exp * share));
}

/**
 * 捕まる 見こみ（0〜1）。前作の 式（a の 値 → ゆれの 判定）を、ゆれ 3 回に した もの。
 * a = (3最大HP − 2HP) × 捕まえやすさ × カプセル ÷ 3最大HP × 状態 × ブレイク（DESIGN §4.21）
 */
export function catchValue(catchRate: number, hp: number, maxHp: number, ball: number, status: boolean, broken: boolean, behind: boolean): number {
  let a = ((3 * maxHp - 2 * hp) * catchRate * ball) / (3 * maxHp);
  if (status) a *= 1.5;
  if (broken) a *= 2.5;
  if (behind) a *= 1.5;
  return a;
}

/** ゆれ 1 回を 通る 見こみ（a/255 の 3/16 乗。平方根だけで 求める） */
export function shakeChance(a: number): number {
  if (a >= 255) return 1;
  if (a <= 0) return 0;
  const x = a / 255;
  // x^(3/16) = (x^3)^(1/16)
  return Math.sqrt(Math.sqrt(Math.sqrt(Math.sqrt(x * x * x))));
}
