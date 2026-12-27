/**
 * 種族と技の データ（パイロット用の 少数）。
 * 種族値・タイプ・名前は 前作（Samplegame/src/data/species.ts）から 引き継ぐ。
 * 技は アクション用の 情報（発生・持続・硬直・当たりの形・クールダウン・体勢の削り）を 持つ（DESIGN §4.6）。
 */
import type { TypeId } from './types';
import { PHASE2_SPECIES } from './species_phase2';
import { abilityOf, type AbilityId } from './abilities';

export type StatKey = 'hp' | 'atk' | 'def' | 'spa' | 'spd' | 'spe';
export type BoostKey = 'atk' | 'def' | 'spa' | 'spd' | 'spe';
export type Stats = Record<StatKey, number>;
export type StatusId = 'brn' | 'psn' | 'par' | 'frz' | 'slp' | 'cnf';
export type MoveWeatherId = 'sunny' | 'rain' | 'snow' | 'sandstorm' | 'wind' | 'fog';

export const EV_MAX_STAT = 252;
export const EV_MAX_TOTAL = 510;

export type NatureId =
  | 'sunao' | 'ijippari' | 'hikaeme' | 'youki' | 'okubyou'
  | 'wanpaku' | 'odayaka' | 'yuukan' | 'reisei' | 'zubu'
  | 'ganbariya' | 'sabishigari' | 'tereya' | 'yangisama' | 'kimagure'
  | 'notenki' | 'majime' | 'shinchou' | 'sekkachi' | 'mujaki'
  | 'ukkari' | 'otonashii' | 'nonki' | 'namaiki' | 'ottori';

export interface NatureDef {
  id: NatureId;
  name: string;
  up?: BoostKey;
  down?: BoostKey;
}

export const NATURES: Record<NatureId, NatureDef> = {
  // ── 既存の 10 種 ──
  sunao:       { id: 'sunao',       name: 'すなお' },
  ijippari:    { id: 'ijippari',    name: 'いじっぱり', up: 'atk', down: 'spa' },
  hikaeme:     { id: 'hikaeme',     name: 'ひかえめ',   up: 'spa', down: 'atk' },
  youki:       { id: 'youki',       name: 'ようき',     up: 'spe', down: 'spa' },
  okubyou:     { id: 'okubyou',     name: 'おくびょう', up: 'spe', down: 'atk' },
  wanpaku:     { id: 'wanpaku',     name: 'わんぱく',   up: 'def', down: 'spa' },
  odayaka:     { id: 'odayaka',     name: 'おだやか',   up: 'spd', down: 'atk' },
  yuukan:      { id: 'yuukan',      name: 'ゆうかん',   up: 'atk', down: 'spe' },
  reisei:      { id: 'reisei',      name: 'れいせい',   up: 'spa', down: 'spe' },
  zubu:        { id: 'zubu',        name: 'ずぶとい',   up: 'def', down: 'atk' },
  // ── 追加の 15 種（全 25 性格完備） ──
  ganbariya:   { id: 'ganbariya',   name: 'がんばりや' },
  sabishigari: { id: 'sabishigari', name: 'さみしがり', up: 'atk', down: 'def' },
  tereya:      { id: 'tereya',      name: 'てれや' },
  yangisama:   { id: 'yangisama',   name: 'やんちゃ',   up: 'atk', down: 'spd' },
  kimagure:    { id: 'kimagure',    name: 'きまぐれ' },
  notenki:     { id: 'notenki',     name: 'のうてんき', up: 'def', down: 'spd' },
  majime:      { id: 'majime',      name: 'まじめ' },
  shinchou:    { id: 'shinchou',    name: 'しんちょう', up: 'spd', down: 'spa' },
  sekkachi:    { id: 'sekkachi',    name: 'せっかち',   up: 'spe', down: 'def' },
  mujaki:      { id: 'mujaki',      name: 'むじゃき',   up: 'spe', down: 'spd' },
  ukkari:      { id: 'ukkari',      name: 'うっかりや', up: 'spa', down: 'spd' },
  otonashii:   { id: 'otonashii',   name: 'おとなしい', up: 'spd', down: 'def' },
  nonki:       { id: 'nonki',       name: 'のんき',     up: 'def', down: 'spe' },
  namaiki:     { id: 'namaiki',     name: 'なまいき',   up: 'spd', down: 'spe' },
  ottori:      { id: 'ottori',      name: 'おっとり',   up: 'spa', down: 'def' },
};
export const NATURE_IDS: NatureId[] = Object.keys(NATURES) as NatureId[];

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
  /** ガード（先頭 14F 以内に受けるとジャストガードで体勢を削り返す） */
  | { kind: 'guard'; frames: number }
  /** 地面設置トラップ（踏んだ相手や交代登場にダメージ＆状態蓄積） */
  | { kind: 'trap'; radius: number; duration: number; trapKind: 'poison' | 'rock' | 'ice' | 'web' }
  /** 円形フィールド陣地（範囲内にいる間だけ威力・回復・耐性が変化） */
  | { kind: 'field'; radius: number; duration: number; fieldKind: 'electric' | 'grass' | 'mist' | 'psychic' }
  /** 当たり判定なし（自分に かける） */
  | { kind: 'self' };

export type MoveEffect =
  | { kind: 'boost'; who: 'self' | 'foe'; stat: BoostKey; stages: number }
  | { kind: 'heal'; frac: number }
  | { kind: 'status'; status: StatusId; build: number }
  | { kind: 'weather'; weather: MoveWeatherId; frames?: number };

export interface ActionMove {
  id: string;
  name: string;
  /** 技の分かりやすい日本語説明 */
  desc?: string;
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
  /** ガード不可（ジャストガードまたは回避で対処） */
  unblockable?: boolean;
}

export type RideKind = 'land' | 'water' | 'glide' | 'fly';

export interface RideProfile {
  kind: RideKind;
  /** 移動速度倍率（徒歩基準 1.0） */
  speed: number;
  /** 加速・旋回のキレ（0.08=重厚慣性 〜 0.28=キビキビ小回り） */
  handling: number;
  /** ジャンプ初速（m/s） */
  jumpVel: number;
  /** 滑空時の最大降下速度（m/s） */
  glideFall?: number;
  /** 滑空・飛行時の空中スピード倍率 */
  airSpeed?: number;
  /** 飛行時の最大地上高（m） */
  maxAlt?: number;
  /** 飛行時の上昇・下降速度（m/s） */
  climbSpeed?: number;
  /** 水上移動可能か */
  water?: boolean;
  /** 騎乗シートの高さ・前後オフセット（m） */
  seatY: number;
  seatZ: number;
  /** 乗り心地の説明 */
  feel: string;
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
  /** 乗れるモンスターのライド性能と乗り心地 */
  ride?: RideProfile;
  /** アクション特化特性（32種） */
  ability?: AbilityId;
}

export type Growth = 'fast' | 'medium_fast' | 'medium_slow' | 'slow' | 'erratic';

const M = (m: ActionMove): ActionMove => m;

export const MOVES: Record<string, ActionMove> = {
  // ── くさ ──
  happa_tobashi: M({
    id: 'happa_tobashi', name: 'はっぱとばし', type: 'grass', category: 'special', power: 44,
    startup: 11, active: 1, recovery: 15, cancelFrom: 8, cooldown: 195,
    shape: { kind: 'shot', speed: 22, radius: 0.38, range: 18, count: 3, spreadDeg: 8 }, poise: 7,
  }),
  tsuru_nagi: M({
    id: 'tsuru_nagi', name: 'つるなぎ', type: 'grass', category: 'physical', power: 60,
    startup: 12, active: 5, recovery: 20, cancelFrom: 11, cooldown: 240,
    shape: { kind: 'arc', range: 3.4, halfDeg: 75 }, stepIn: 1.2, poise: 16,
  }),
  nekko_tsuki: M({
    id: 'nekko_tsuki', name: 'ねっこつき', type: 'grass', category: 'special', power: 70,
    startup: 36, active: 4, recovery: 14, cooldown: 480,
    shape: { kind: 'spot', radius: 2.6, range: 14 }, poise: 22,
  }),
  komorebi: M({
    id: 'komorebi', name: 'こもれび', type: 'grass', category: 'status', power: 0,
    startup: 26, active: 1, recovery: 16, cooldown: 1080,
    shape: { kind: 'self' }, poise: 0, effects: [{ kind: 'heal', frac: 0.3 }, { kind: 'boost', who: 'self', stat: 'spa', stages: 1 }],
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
    shape: { kind: 'ring', radius: 6.5 }, poise: 32, armor: true, unblockable: true,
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
  // ── こおり ──
  kouri_tsubute: M({
    id: 'kouri_tsubute', name: 'こおりのつぶて', type: 'ice', category: 'physical', power: 45,
    startup: 12, active: 1, recovery: 16, cancelFrom: 7, cooldown: 200,
    shape: { kind: 'shot', speed: 26, radius: 0.35, range: 17, count: 2, spreadDeg: 8 }, poise: 8,
  }),
  tsurara_otoshi: M({
    id: 'tsurara_otoshi', name: 'つららおとし', type: 'ice', category: 'physical', power: 75,
    startup: 26, active: 4, recovery: 24, cooldown: 380,
    shape: { kind: 'spot', radius: 2.5, range: 14 }, poise: 22,
  }),
  kogoeru_kaze: M({
    id: 'kogoeru_kaze', name: 'こごえるかぜ', type: 'ice', category: 'special', power: 55,
    startup: 18, active: 4, recovery: 20, cancelFrom: 10, cooldown: 280,
    shape: { kind: 'ring', radius: 4.0 }, poise: 14,
    effects: [{ kind: 'boost', who: 'foe', stat: 'spe', stages: -1 }],
  }),
  reitou_kousen: M({
    id: 'reitou_kousen', name: 'れいとうこうせん', type: 'ice', category: 'special', power: 85,
    startup: 34, active: 8, recovery: 28, cooldown: 540,
    shape: { kind: 'beam', length: 14, width: 1.6 }, poise: 26,
  }),
  fubuki_arashi: M({
    id: 'fubuki_arashi', name: 'ふぶきあらし', type: 'ice', category: 'special', power: 95,
    startup: 38, active: 5, recovery: 30, cooldown: 660,
    shape: { kind: 'ring', radius: 5.6 }, poise: 30, armor: true,
  }),
  // ── どく ──
  doku_hari: M({
    id: 'doku_hari', name: 'どくばり', type: 'poison', category: 'physical', power: 40,
    startup: 12, active: 1, recovery: 16, cancelFrom: 7, cooldown: 190,
    shape: { kind: 'shot', speed: 24, radius: 0.3, range: 17, count: 3, spreadDeg: 11 }, poise: 6,
    effects: [{ kind: 'status', status: 'psn', build: 25 }],
  }),
  doku_kiri: M({
    id: 'doku_kiri', name: 'どくぎり', type: 'poison', category: 'special', power: 55,
    startup: 22, active: 4, recovery: 20, cancelFrom: 12, cooldown: 320,
    shape: { kind: 'ring', radius: 4.2 }, poise: 14,
    effects: [{ kind: 'status', status: 'psn', build: 40 }],
  }),
  hedoro_dama: M({
    id: 'hedoro_dama', name: 'ヘドロだま', type: 'poison', category: 'special', power: 80,
    startup: 28, active: 4, recovery: 24, cooldown: 440,
    shape: { kind: 'spot', radius: 2.8, range: 15 }, poise: 22,
    effects: [{ kind: 'status', status: 'psn', build: 45 }],
  }),
  // ── ゴースト ──
  onibi_mai: M({
    id: 'onibi_mai', name: 'おにびまい', type: 'ghost', category: 'special', power: 45,
    startup: 16, active: 1, recovery: 18, cancelFrom: 8, cooldown: 220,
    shape: { kind: 'shot', speed: 19, radius: 0.42, range: 17, count: 2, spreadDeg: 14 }, poise: 8,
    effects: [{ kind: 'status', status: 'brn', build: 22 }],
  }),
  kage_dama: M({
    id: 'kage_dama', name: 'かげだま', type: 'ghost', category: 'special', power: 75,
    startup: 26, active: 1, recovery: 22, cooldown: 380,
    shape: { kind: 'shot', speed: 23, radius: 0.62, range: 19 }, poise: 20,
    effects: [{ kind: 'boost', who: 'foe', stat: 'spd', stages: -1 }],
  }),
  reikon_giri: M({
    id: 'reikon_giri', name: 'れいこんぎり', type: 'ghost', category: 'physical', power: 75,
    startup: 16, active: 5, recovery: 22, cancelFrom: 12, cooldown: 340,
    shape: { kind: 'arc', range: 3.3, halfDeg: 75 }, stepIn: 2.0, poise: 22,
  }),
  yomi_no_kane: M({
    id: 'yomi_no_kane', name: 'よみのかね', type: 'ghost', category: 'special', power: 85,
    startup: 34, active: 5, recovery: 28, cooldown: 540,
    shape: { kind: 'ring', radius: 5.2 }, poise: 26, armor: true,
  }),
  // ── ドラゴン ──
  ryuu_no_tsume: M({
    id: 'ryuu_no_tsume', name: 'りゅうのつめ', type: 'dragon', category: 'physical', power: 65,
    startup: 14, active: 5, recovery: 20, cancelFrom: 10, cooldown: 280,
    shape: { kind: 'arc', range: 3.4, halfDeg: 70 }, stepIn: 1.8, poise: 18,
  }),
  ryuu_no_ibuki: M({
    id: 'ryuu_no_ibuki', name: 'りゅうのいぶき', type: 'dragon', category: 'special', power: 70,
    startup: 28, active: 7, recovery: 24, cooldown: 420,
    shape: { kind: 'beam', length: 12.5, width: 1.6 }, poise: 20,
    effects: [{ kind: 'status', status: 'par', build: 25 }],
  }),
  ryuu_tosshin: M({
    id: 'ryuu_tosshin', name: 'りゅうとっしん', type: 'dragon', category: 'physical', power: 90,
    startup: 28, active: 12, recovery: 32, cooldown: 540,
    shape: { kind: 'dash', dist: 11, width: 1.8 }, poise: 30, armor: true, unblockable: true,
  }),
  hoshi_ryuusei: M({
    id: 'hoshi_ryuusei', name: 'ほしりゅうせい', type: 'dragon', category: 'special', power: 98,
    startup: 40, active: 5, recovery: 32, cooldown: 680,
    shape: { kind: 'spot', radius: 3.6, range: 17 }, poise: 34, armor: true, unblockable: true,
  }),
  // ── はがね・いわ・あく・フェアリー強化 ──
  kagami_kousen: M({
    id: 'kagami_kousen', name: 'かがみこうせん', type: 'steel', category: 'special', power: 80,
    startup: 30, active: 7, recovery: 26, cooldown: 480,
    shape: { kind: 'beam', length: 13.5, width: 1.5 }, poise: 24,
    effects: [{ kind: 'boost', who: 'foe', stat: 'spd', stages: -1 }],
  }),
  ganseki_hou: M({
    id: 'ganseki_hou', name: 'がんせきほう', type: 'rock', category: 'physical', power: 90,
    startup: 36, active: 1, recovery: 30, cooldown: 540,
    shape: { kind: 'shot', speed: 24, radius: 0.78, range: 19 }, poise: 30, armor: true, unblockable: true,
  }),
  kuro_hadou: M({
    id: 'kuro_hadou', name: 'くろいはどう', type: 'dark', category: 'special', power: 75,
    startup: 24, active: 5, recovery: 22, cooldown: 420,
    shape: { kind: 'ring', radius: 4.5 }, poise: 22,
  }),
  hikari_no_wa: M({
    id: 'hikari_no_wa', name: 'ひかりのわ', type: 'fairy', category: 'special', power: 70,
    startup: 24, active: 4, recovery: 22, cancelFrom: 12, cooldown: 380,
    shape: { kind: 'spot', radius: 2.8, range: 15 }, poise: 20,
  }),
  // ── ガード・カウンター技（先頭 14F でジャストガード） ──
  mamori_tate: M({
    id: 'mamori_tate', name: 'まもりのたて', desc: '短い間攻撃を受け止める。直前に受けると相手の体勢を大削り。',
    type: 'normal', category: 'status', power: 0,
    startup: 2, active: 42, recovery: 12, cancelFrom: 6, cooldown: 360,
    shape: { kind: 'guard', frames: 42 }, poise: 0,
  }),
  mikiri_gaeshi: M({
    id: 'mikiri_gaeshi', name: 'みきりがえし', desc: '見切りの構え。ジャストガード成功で強烈な反撃態勢に。',
    type: 'fighting', category: 'status', power: 0,
    startup: 2, active: 36, recovery: 10, cancelFrom: 5, cooldown: 320,
    shape: { kind: 'guard', frames: 36 }, poise: 0,
    effects: [{ kind: 'boost', who: 'self', stat: 'atk', stages: 1 }],
  }),
  teppeki_guard: M({
    id: 'teppeki_guard', name: 'てっぺきガード', desc: '鋼の防壁で身を守りながらぼうぎょを高める。',
    type: 'steel', category: 'status', power: 0,
    startup: 3, active: 46, recovery: 14, cancelFrom: 8, cooldown: 480,
    shape: { kind: 'guard', frames: 46 }, poise: 0,
    effects: [{ kind: 'boost', who: 'self', stat: 'def', stages: 1 }],
  }),
  // ── 設置トラップ技 ──
  doku_bishi: M({
    id: 'doku_bishi', name: 'どくびし', desc: '地面に毒の棘を撒く。踏んだ相手や交代登場にどくを蓄積。',
    type: 'poison', category: 'status', power: 0,
    startup: 14, active: 4, recovery: 16, cancelFrom: 8, cooldown: 660,
    shape: { kind: 'trap', radius: 3.2, duration: 960, trapKind: 'poison' }, poise: 0,
  }),
  iwa_wana: M({
    id: 'iwa_wana', name: 'いわのわな', desc: '尖った岩片を敷く。踏んだ相手や交代で出た相手にダメージ。',
    type: 'rock', category: 'status', power: 0,
    startup: 16, active: 4, recovery: 16, cancelFrom: 8, cooldown: 720,
    shape: { kind: 'trap', radius: 3.4, duration: 1080, trapKind: 'rock' }, poise: 0,
  }),
  kouri_wana: M({
    id: 'kouri_wana', name: 'こおりのわな', desc: '冷気の罠を仕掛ける。踏んだ相手にこおりを蓄積し足止め。',
    type: 'ice', category: 'status', power: 0,
    startup: 15, active: 4, recovery: 16, cancelFrom: 8, cooldown: 680,
    shape: { kind: 'trap', radius: 3.2, duration: 960, trapKind: 'ice' }, poise: 0,
  }),
  denji_net: M({
    id: 'denji_net', name: 'でんじネット', desc: '帯電した網を張る。踏んだ相手の素早さを下げまひ蓄積。',
    type: 'electric', category: 'status', power: 0,
    startup: 14, active: 4, recovery: 16, cancelFrom: 8, cooldown: 680,
    shape: { kind: 'trap', radius: 3.4, duration: 960, trapKind: 'web' }, poise: 0,
  }),
  // ── 円形フィールド陣地技 ──
  eleki_field: M({
    id: 'eleki_field', name: 'エレキフィールド', desc: '足元に電気の陣を展開。範囲内のでんき技威力1.25倍＆眠り無効。',
    type: 'electric', category: 'status', power: 0,
    startup: 16, active: 4, recovery: 16, cancelFrom: 8, cooldown: 960,
    shape: { kind: 'field', radius: 6.5, duration: 1200, fieldKind: 'electric' }, poise: 0,
  }),
  grass_field: M({
    id: 'grass_field', name: 'グラスフィールド', desc: '足元に若草の陣を展開。範囲内のくさ技1.25倍＆少しずつ回復。',
    type: 'grass', category: 'status', power: 0,
    startup: 16, active: 4, recovery: 16, cancelFrom: 8, cooldown: 960,
    shape: { kind: 'field', radius: 6.5, duration: 1200, fieldKind: 'grass' }, poise: 0,
  }),
  mist_field: M({
    id: 'mist_field', name: 'ミストフィールド', desc: '足元に妖精の霧を展開。範囲内で状態異常を防ぎドラゴン半減。',
    type: 'fairy', category: 'status', power: 0,
    startup: 16, active: 4, recovery: 16, cancelFrom: 8, cooldown: 960,
    shape: { kind: 'field', radius: 6.5, duration: 1200, fieldKind: 'mist' }, poise: 0,
  }),
  psycho_field: M({
    id: 'psycho_field', name: 'サイコフィールド', desc: '足元に念の陣を展開。範囲内のエスパー技1.25倍＆のけぞり軽減。',
    type: 'psychic', category: 'status', power: 0,
    startup: 16, active: 4, recovery: 16, cancelFrom: 8, cooldown: 960,
    shape: { kind: 'field', radius: 6.5, duration: 1200, fieldKind: 'psychic' }, poise: 0,
  }),
  // ── 天候書き換え技（30 秒間） ──
  nihonbare: M({
    id: 'nihonbare', name: 'にほんばれ', desc: '30秒間「はれ」にする。ほのお技強化・陽光コンボを自在に。',
    type: 'fire', category: 'status', power: 0,
    startup: 16, active: 1, recovery: 14, cancelFrom: 8, cooldown: 1080,
    shape: { kind: 'self' }, poise: 0,
    effects: [{ kind: 'weather', weather: 'sunny', frames: 1800 }],
  }),
  amagoi: M({
    id: 'amagoi', name: 'あまごい', desc: '30秒間「あめ」にする。みず技強化＆豪雨雷撃コンボを狙える。',
    type: 'water', category: 'status', power: 0,
    startup: 16, active: 1, recovery: 14, cancelFrom: 8, cooldown: 1080,
    shape: { kind: 'self' }, poise: 0,
    effects: [{ kind: 'weather', weather: 'rain', frames: 1800 }],
  }),
  fubuki_yobi: M({
    id: 'fubuki_yobi', name: 'ふぶきよび', desc: '30秒間「ゆき」にする。こおり防御↑＆氷雪粉砕コンボが発動。',
    type: 'ice', category: 'status', power: 0,
    startup: 16, active: 1, recovery: 14, cancelFrom: 8, cooldown: 1080,
    shape: { kind: 'self' }, poise: 0,
    effects: [{ kind: 'weather', weather: 'snow', frames: 1800 }],
  }),
  suna_okoshi: M({
    id: 'suna_okoshi', name: 'すなおこし', desc: '30秒間「すなあらし」にする。いわ・じめん強化＆砂塵粉砕コンボ。',
    type: 'ground', category: 'status', power: 0,
    startup: 16, active: 1, recovery: 14, cancelFrom: 8, cooldown: 1080,
    shape: { kind: 'self' }, poise: 0,
    effects: [{ kind: 'weather', weather: 'sandstorm', frames: 1800 }],
  }),
  kiri_yobi: M({
    id: 'kiri_yobi', name: 'きりよび', desc: '30秒間「きり」にする。ゴースト・あく技の威力がアップ。',
    type: 'ghost', category: 'status', power: 0,
    startup: 16, active: 1, recovery: 14, cancelFrom: 8, cooldown: 1080,
    shape: { kind: 'self' }, poise: 0,
    effects: [{ kind: 'weather', weather: 'fog', frames: 1800 }],
  }),
  // ── 新状態異常（こおり・ねむり・こんらん）＆バリエーション拡張技 ──
  kouri_ibuki: M({
    id: 'kouri_ibuki', name: 'こおりのいぶき', desc: '凍えるブレスでこおりを蓄積。凍結中は体勢削り2倍＆炎で融解爆発。',
    type: 'ice', category: 'special', power: 58,
    startup: 18, active: 5, recovery: 20, cancelFrom: 10, cooldown: 320,
    shape: { kind: 'beam', length: 10.5, width: 1.5 }, poise: 14,
    effects: [{ kind: 'status', status: 'frz', build: 52 }],
  }),
  zettaireido_ha: M({
    id: 'zettaireido_ha', name: 'ぜったいれいどは', desc: '極低温の衝撃波。大きくこおりを蓄積し大ダメージを与える。',
    type: 'ice', category: 'special', power: 88,
    startup: 32, active: 5, recovery: 28, cooldown: 620,
    shape: { kind: 'spot', radius: 3.1, range: 15 }, poise: 26, armor: true,
    effects: [{ kind: 'status', status: 'frz', build: 70 }],
  }),
  nemuri_uta: M({
    id: 'nemuri_uta', name: 'ねむりのうた', desc: '不思議な旋律で周囲の相手を眠らせる。眠った相手への初撃は1.35倍。',
    type: 'fairy', category: 'status', power: 0,
    startup: 22, active: 5, recovery: 18, cancelFrom: 10, cooldown: 660,
    shape: { kind: 'ring', radius: 5.2 }, poise: 10,
    effects: [{ kind: 'status', status: 'slp', build: 80 }],
  }),
  nemuri_gona: M({
    id: 'nemuri_gona', name: 'ねむりごな', desc: '甘い胞子を撒いてねむりを蓄積させる。',
    type: 'grass', category: 'status', power: 0,
    startup: 18, active: 4, recovery: 16, cancelFrom: 8, cooldown: 600,
    shape: { kind: 'spot', radius: 3.0, range: 12 }, poise: 6,
    effects: [{ kind: 'status', status: 'slp', build: 75 }],
  }),
  ayashii_hikari: M({
    id: 'ayashii_hikari', name: 'あやしいひかり', desc: '妖しい光球を放ち、相手をこんらんさせて動きを乱す。',
    type: 'ghost', category: 'special', power: 35,
    startup: 14, active: 1, recovery: 16, cancelFrom: 8, cooldown: 340,
    shape: { kind: 'shot', speed: 22, radius: 0.5, range: 17 }, poise: 8,
    effects: [{ kind: 'status', status: 'cnf', build: 70 }],
  }),
  mou_doku: M({
    id: 'mou_doku', name: 'もうどくしぶき', desc: '濃い毒霧を浴びせて一気にどく状態へ追い込む。',
    type: 'poison', category: 'special', power: 42,
    startup: 16, active: 4, recovery: 18, cancelFrom: 9, cooldown: 400,
    shape: { kind: 'spot', radius: 2.8, range: 14 }, poise: 10,
    effects: [{ kind: 'status', status: 'psn', build: 85 }],
  }),
  yume_kui: M({
    id: 'yume_kui', name: 'ゆめくいのはどう', desc: '夢を喰らう念波。自分のHPも少し回復する。',
    type: 'psychic', category: 'special', power: 72,
    startup: 22, active: 5, recovery: 22, cancelFrom: 12, cooldown: 460,
    shape: { kind: 'beam', length: 11.5, width: 1.5 }, poise: 18,
    effects: [{ kind: 'heal', frac: 0.18 }],
  }),
  // ── 高速・テクニカル・各属性バリエーション技 ──
  denkou_ishi: M({
    id: 'denkou_ishi', name: 'でんこういっせん', desc: '電光石火の先制踏み込み斬り。発生が非常に速い。',
    type: 'normal', category: 'physical', power: 40,
    startup: 6, active: 6, recovery: 14, cancelFrom: 6, cooldown: 190,
    shape: { kind: 'dash', dist: 6.2, width: 1.0 }, poise: 12,
  }),
  kaen_uzumaki: M({
    id: 'kaen_uzumaki', name: 'かえんうずまき', desc: '灼熱の渦を放つ3連火球。やけど蓄積が高い。',
    type: 'fire', category: 'special', power: 46,
    startup: 16, active: 1, recovery: 18, cancelFrom: 9, cooldown: 320,
    shape: { kind: 'shot', speed: 24, radius: 0.42, range: 18, count: 3, spreadDeg: 14 }, poise: 9,
    effects: [{ kind: 'status', status: 'brn', build: 28 }],
  }),
  mizu_tataki: M({
    id: 'mizu_tataki', name: 'みずのたたき', desc: '激流でなぎ払う強打。相手のこうげきを少し下げる。',
    type: 'water', category: 'physical', power: 72,
    startup: 16, active: 5, recovery: 22, cancelFrom: 12, cooldown: 340,
    shape: { kind: 'arc', range: 3.3, halfDeg: 75 }, stepIn: 1.6, poise: 20,
    effects: [{ kind: 'boost', who: 'foe', stat: 'atk', stages: -1 }],
  }),
  kusa_ranbu: M({
    id: 'kusa_ranbu', name: 'くさのらんぶ', desc: '鋭い葉を5連射して体勢とHPを同時に削る。',
    type: 'grass', category: 'physical', power: 36,
    startup: 14, active: 1, recovery: 18, cancelFrom: 9, cooldown: 300,
    shape: { kind: 'shot', speed: 26, radius: 0.34, range: 17, count: 5, spreadDeg: 11 }, poise: 7,
  }),
  inazuma_giri: M({
    id: 'inazuma_giri', name: 'いなずまぎり', desc: '雷速で突き抜ける一撃。まひ蓄積と高いブレイク力。',
    type: 'electric', category: 'physical', power: 74,
    startup: 12, active: 8, recovery: 22, cancelFrom: 12, cooldown: 380,
    shape: { kind: 'dash', dist: 8.5, width: 1.4 }, poise: 22,
    effects: [{ kind: 'status', status: 'par', build: 32 }],
  }),
  kaze_ranbu: M({
    id: 'kaze_ranbu', name: 'かぜのらんぶ', desc: '嵐の渦を周囲に起こし、自分の素早さを上げる。',
    type: 'flying', category: 'special', power: 62,
    startup: 20, active: 5, recovery: 20, cancelFrom: 11, cooldown: 360,
    shape: { kind: 'ring', radius: 4.3 }, poise: 16,
    effects: [{ kind: 'boost', who: 'self', stat: 'spe', stages: 1 }],
  }),
  shinsoku_geri: M({
    id: 'shinsoku_geri', name: 'しんそくげり', desc: '目を奪う高速突進蹴り。体勢を大きく削る。',
    type: 'fighting', category: 'physical', power: 78,
    startup: 10, active: 8, recovery: 24, cancelFrom: 12, cooldown: 400,
    shape: { kind: 'dash', dist: 9.0, width: 1.4 }, poise: 28,
  }),
  iwakudaki: M({
    id: 'iwakudaki', name: 'いわくだき', desc: '装甲ごと砕く一撃。相手のぼうぎょを1段階下げる。',
    type: 'fighting', category: 'physical', power: 58,
    startup: 14, active: 4, recovery: 18, cancelFrom: 10, cooldown: 280,
    shape: { kind: 'arc', range: 2.9, halfDeg: 65 }, stepIn: 1.8, poise: 24,
    effects: [{ kind: 'boost', who: 'foe', stat: 'def', stages: -1 }],
  }),
  mushikui_kiba: M({
    id: 'mushikui_kiba', name: 'むしくいきば', desc: '鋭い顎で噛みつきながら体力を吸い取る。',
    type: 'bug', category: 'physical', power: 65,
    startup: 13, active: 5, recovery: 20, cancelFrom: 10, cooldown: 340,
    shape: { kind: 'arc', range: 2.8, halfDeg: 62 }, stepIn: 1.8, poise: 16,
    effects: [{ kind: 'heal', frac: 0.14 }],
  }),
  daichi_kousen: M({
    id: 'daichi_kousen', name: 'だいちのうねり', desc: '地中を走る砂岩の衝撃線。離れた敵を撃ち抜く。',
    type: 'ground', category: 'special', power: 78,
    startup: 26, active: 6, recovery: 24, cooldown: 440,
    shape: { kind: 'beam', length: 12.5, width: 1.9 }, poise: 24,
    effects: [{ kind: 'boost', who: 'foe', stat: 'spd', stages: -1 }],
  }),
  ganban_otoshi: M({
    id: 'ganban_otoshi', name: 'がんばんおとし', desc: '巨岩を落とす広範囲打撃。高い体勢削りを持つ。',
    type: 'rock', category: 'physical', power: 82,
    startup: 30, active: 5, recovery: 26, cooldown: 480,
    shape: { kind: 'ring', radius: 4.8 }, poise: 30, armor: true,
  }),
  yami_tsume: M({
    id: 'yami_tsume', name: 'やみのつめ', desc: '影を纏った鋭い連続斬撃。こんらんを少し蓄積。',
    type: 'dark', category: 'physical', power: 68,
    startup: 11, active: 5, recovery: 18, cancelFrom: 10, cooldown: 290,
    shape: { kind: 'arc', range: 3.1, halfDeg: 72 }, stepIn: 2.0, poise: 18,
    effects: [{ kind: 'status', status: 'cnf', build: 25 }],
  }),
  seishin_yaiba: M({
    id: 'seishin_yaiba', name: 'せいしんのやいば', desc: '研ぎ澄ました念の斬撃。特殊と物理の隙を突く。',
    type: 'psychic', category: 'physical', power: 74,
    startup: 14, active: 5, recovery: 20, cancelFrom: 11, cooldown: 340,
    shape: { kind: 'arc', range: 3.2, halfDeg: 70 }, stepIn: 1.8, poise: 20,
  }),
  tetsu_kabe: M({
    id: 'tetsu_kabe', name: 'てつかべタックル', desc: '鋼の盾で突貫する。ぼうぎょ上昇＆のけぞり無効。',
    type: 'steel', category: 'physical', power: 68,
    startup: 18, active: 10, recovery: 24, cancelFrom: 12, cooldown: 400,
    shape: { kind: 'dash', dist: 7.2, width: 1.5 }, poise: 24, armor: true,
    effects: [{ kind: 'boost', who: 'self', stat: 'def', stages: 1 }],
  }),
  reikon_wave: M({
    id: 'reikon_wave', name: 'れいこんのはどう', desc: '青白い霊光の貫通ビーム。こんらんを蓄積する。',
    type: 'ghost', category: 'special', power: 76,
    startup: 24, active: 7, recovery: 24, cooldown: 440,
    shape: { kind: 'beam', length: 12.5, width: 1.6 }, poise: 20,
    effects: [{ kind: 'status', status: 'cnf', build: 30 }],
  }),
  star_shower: M({
    id: 'star_shower', name: 'ほしくずのあめ', desc: '無数の星の光を降らせる妖精属性の広範囲攻撃。',
    type: 'fairy', category: 'special', power: 84,
    startup: 28, active: 5, recovery: 24, cooldown: 520,
    shape: { kind: 'spot', radius: 3.2, range: 16 }, poise: 24,
  }),
  ryuu_mai: M({
    id: 'ryuu_mai', name: 'りゅうのまい', desc: '竜の鼓動でこうげきとすばやさを高める奥義。',
    type: 'dragon', category: 'status', power: 0,
    startup: 22, active: 1, recovery: 12, cooldown: 1140,
    shape: { kind: 'self' }, poise: 0,
    effects: [{ kind: 'boost', who: 'self', stat: 'atk', stages: 1 }, { kind: 'boost', who: 'self', stat: 'spe', stages: 1 }],
  }),
  ryuu_ou_ha: M({
    id: 'ryuu_ou_ha', name: 'りゅうおうのはどう', desc: '大地を震わせる竜王の衝撃波。',
    type: 'dragon', category: 'special', power: 88,
    startup: 28, active: 6, recovery: 26, cooldown: 540,
    shape: { kind: 'ring', radius: 5.3 }, poise: 28, armor: true,
  }),
  doku_no_tsume: M({
    id: 'doku_no_tsume', name: 'どくのつめ', desc: '毒を塗った爪で切り裂く素早い近接技。',
    type: 'poison', category: 'physical', power: 66,
    startup: 11, active: 4, recovery: 18, cancelFrom: 10, cooldown: 280,
    shape: { kind: 'arc', range: 2.9, halfDeg: 68 }, stepIn: 1.8, poise: 16,
    effects: [{ kind: 'status', status: 'psn', build: 35 }],
  }),
  kagami_uchi: M({
    id: 'kagami_uchi', name: 'かがみうち', desc: '光速の反射斬り。相手のとくこうを1段階下げる。',
    type: 'steel', category: 'special', power: 64,
    startup: 14, active: 4, recovery: 18, cancelFrom: 10, cooldown: 320,
    shape: { kind: 'arc', range: 3.1, halfDeg: 80 }, stepIn: 1.5, poise: 16,
    effects: [{ kind: 'boost', who: 'foe', stat: 'spa', stages: -1 }],
  }),
  hi_no_arashi: M({
    id: 'hi_no_arashi', name: 'ひのあらし', desc: '周囲を業火の渦で焼き払う豪快な炎の大技。',
    type: 'fire', category: 'special', power: 92,
    startup: 32, active: 6, recovery: 28, cooldown: 600,
    shape: { kind: 'ring', radius: 5.4 }, poise: 28, armor: true,
    effects: [{ kind: 'status', status: 'brn', build: 45 }],
  }),
  kaminari_no_ya: M({
    id: 'kaminari_no_ya', name: 'かみなりのはしら', desc: '天空から巨大な雷柱を落とし大ダメージ＆まひ蓄積。',
    type: 'electric', category: 'special', power: 92,
    startup: 34, active: 5, recovery: 28, cooldown: 600,
    shape: { kind: 'spot', radius: 3.0, range: 16 }, poise: 28, armor: true,
    effects: [{ kind: 'status', status: 'par', build: 48 }],
  }),
  tsunami_ha: M({
    id: 'tsunami_ha', name: 'おおなみのうねり', desc: '大迫力の津波を周囲に放ち群れを一掃する。',
    type: 'water', category: 'special', power: 90,
    startup: 30, active: 6, recovery: 28, cooldown: 580,
    shape: { kind: 'ring', radius: 5.5 }, poise: 28, armor: true,
  }),
  shinen_kiri: M({
    id: 'shinen_kiri', name: 'しんえんぎり', desc: '暗黒の刃を放つ遠距離貫通斬撃。',
    type: 'dark', category: 'special', power: 82,
    startup: 24, active: 6, recovery: 24, cooldown: 480,
    shape: { kind: 'beam', length: 13.0, width: 1.7 }, poise: 22,
  }),
  kou_ri_dash: M({
    id: 'kou_ri_dash', name: 'ひょうけつとっしん', desc: '氷の鎧を纏って突進し、こおりを蓄積させる。',
    type: 'ice', category: 'physical', power: 76,
    startup: 16, active: 10, recovery: 24, cancelFrom: 12, cooldown: 420,
    shape: { kind: 'dash', dist: 8.5, width: 1.5 }, poise: 24, armor: true,
    effects: [{ kind: 'status', status: 'frz', build: 38 }],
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

/** 技の分かりやすい説明文（desc がなければ形・効果から自動生成） */
export function moveDescription(m: ActionMove): string {
  if (m.desc) return m.desc;
  const sh = m.shape;
  const head =
    sh.kind === 'arc' ? `前方の近接攻撃（射程 ${sh.range.toFixed(1)}m）。` :
    sh.kind === 'dash' ? `前へ踏みこむ突進攻撃（距離 ${sh.dist.toFixed(1)}m）。` :
    sh.kind === 'shot' ? `${(sh.count ?? 1) > 1 ? `${sh.count} 発の` : ''}飛び道具を放つ（射程 ${sh.range}m）。` :
    sh.kind === 'beam' ? `前方を貫く直線攻撃（長さ ${sh.length}m）。` :
    sh.kind === 'ring' ? `周囲を巻きこむ範囲攻撃（半径 ${sh.radius}m）。` :
    sh.kind === 'spot' ? `狙った地点に落とす範囲攻撃（射程 ${sh.range}m）。` :
    sh.kind === 'guard' ? `攻撃を防ぐ構え（先頭 14F はジャストガード）。` :
    sh.kind === 'trap' ? `足元にトラップを設置し踏んだ相手を弱体化する。` :
    sh.kind === 'field' ? `範囲内の味方・属性を強化する陣地を展開する。` :
    '自分自身を強化・回復する補助技。';
  const extras: string[] = [];
  for (const ef of m.effects ?? []) {
    if (ef.kind === 'heal') extras.push(`HP ${Math.round(ef.frac * 100)}% 回復`);
    else if (ef.kind === 'status') {
      const label = ef.status === 'brn' ? 'やけど' : ef.status === 'psn' ? 'どく' : ef.status === 'par' ? 'まひ' : ef.status === 'frz' ? 'こおり' : ef.status === 'slp' ? 'ねむり' : 'こんらん';
      extras.push(`${label}蓄積 +${ef.build}`);
    } else if (ef.kind === 'boost') {
      const stat = ef.stat === 'atk' ? '攻撃' : ef.stat === 'def' ? '防御' : ef.stat === 'spa' ? '特攻' : ef.stat === 'spd' ? '特防' : '素早さ';
      extras.push(`${ef.who === 'self' ? '自分' : '相手'}の${stat}${ef.stages > 0 ? `+${ef.stages}` : ef.stages}`);
    } else if (ef.kind === 'weather') {
      const wl = ef.weather === 'sunny' ? 'はれ' : ef.weather === 'rain' ? 'あめ' : ef.weather === 'snow' ? 'ゆき' : ef.weather === 'sandstorm' ? 'すなあらし' : ef.weather === 'wind' ? 'かぜ' : 'きり';
      extras.push(`天候を「${wl}」に変化`);
    }
  }
  if (m.armor) extras.push('ひるまない');
  return extras.length ? `${head} ${extras.join('／')}。` : head;
}

/** 交代わざ（ジャスト交代に 成功した とき 自動で 出る。種族タイプ・体型で 6 つの型に分かれる） */
export function swapMoveOf(s: SpeciesDef): ActionMove {
  const type = s.types[0];
  const phys = s.base[1] >= s.base[3];
  const cat: 'physical' | 'special' = phys ? 'physical' : 'special';
  // 型1: 守護オーラ（防御・特防が高い耐久型）
  if (s.base[2] + s.base[4] >= s.base[1] + s.base[3] + 24) {
    return {
      id: 'swap_counter_guard', name: 'しゅごのはどう', type, category: cat, power: 36,
      startup: 5, active: 5, recovery: 14, cancelFrom: 6, cooldown: 0,
      shape: { kind: 'ring', radius: 3.6 }, poise: 26, armor: true,
      effects: [{ kind: 'boost', who: 'self', stat: 'def', stages: 1 }, { kind: 'boost', who: 'self', stat: 'spd', stages: 1 }],
    };
  }
  // 型2: 癒やしの風（妖精・草・水の回復支援型）
  if (s.types.includes('fairy') || (s.types.includes('grass') && s.base[4] >= 80)) {
    return {
      id: 'swap_counter_heal', name: 'いやしのかぜ', type, category: 'special', power: 34,
      startup: 5, active: 5, recovery: 14, cancelFrom: 6, cooldown: 0,
      shape: { kind: 'ring', radius: 3.8 }, poise: 24, armor: true,
      effects: [{ kind: 'heal', frac: 0.14 }],
    };
  }
  // 型3: 貫通ビーム（高特攻・竜・超・電・氷など）
  if (!phys && s.base[3] >= 95 && s.attackStyle === 'ranged') {
    return {
      id: 'swap_counter_beam', name: 'せんこうレーザー', type, category: 'special', power: 48,
      startup: 6, active: 5, recovery: 15, cancelFrom: 6, cooldown: 0,
      shape: { kind: 'beam', length: 9.5, width: 1.5 }, poise: 30, armor: true,
    };
  }
  // 型4: 3連牽制ショット（遠距離・敏捷型）
  if (s.attackStyle === 'ranged') {
    return {
      id: 'swap_counter_shot', name: 'れんしゃけんせい', type, category: cat, power: 24,
      startup: 5, active: 2, recovery: 14, cancelFrom: 5, cooldown: 0,
      shape: { kind: 'shot', speed: 27, radius: 0.42, range: 15, count: 3, spreadDeg: 18 }, poise: 16, armor: true,
    };
  }
  // 型5: 突進ブレイカー（高速物理・獣・鳥・格闘など）
  if (s.base[5] >= 82 || s.shape === 'quadruped' || s.shape === 'bird') {
    return {
      id: 'swap_counter_dash', name: 'とっしんブレイク', type, category: 'physical', power: 50,
      startup: 5, active: 7, recovery: 14, cancelFrom: 6, cooldown: 0,
      shape: { kind: 'dash', dist: 6.5, width: 1.4 }, poise: 36, armor: true,
    };
  }
  // 型6: 衝撃波リング（バランス・重量級近接）
  return {
    id: 'swap_counter', name: 'しょうげきは', type, category: cat, power: 45,
    startup: 5, active: 5, recovery: 16, cancelFrom: 6, cooldown: 0,
    shape: { kind: 'ring', radius: 3.6 }, poise: 34, armor: true,
  };
}

/** ヌシ・伝説ボスの部位破壊データ（破壊すると封印技が1つ使えなくなり体勢が大きく削れる） */
export interface BossPartDef {
  name: string;
  hpFrac: number;
  sealedSlot: number;
}
export const BOSS_PARTS: Record<string, BossPartDef> = {
  moushishi:     { name: '剛角', hpFrac: 0.28, sealedSlot: 2 },
  iouseki:       { name: '硫黄結晶', hpFrac: 0.28, sealedSlot: 2 },
  runemask:      { name: '古代仮面', hpFrac: 0.30, sealedSlot: 2 },
  kintsugi:      { name: '金継ぎ核', hpFrac: 0.30, sealedSlot: 2 },
  tsukigane:     { name: '鐘の紋章', hpFrac: 0.30, sealedSlot: 2 },
  ginsetsu:      { name: '銀雪の尾', hpFrac: 0.26, sealedSlot: 3 },
  enzan:         { name: '溶岩甲殻', hpFrac: 0.28, sealedSlot: 3 },
  kagamimori:    { name: '鏡盾の翼', hpFrac: 0.28, sealedSlot: 3 },
  amakakeru:     { name: '星天の翼', hpFrac: 0.28, sealedSlot: 3 },
  unryu:         { name: '雲珠の角', hpFrac: 0.26, sealedSlot: 3 },
  hoshiryu:      { name: '星晶の翼', hpFrac: 0.26, sealedSlot: 3 },
  ryuugane:      { name: '鋼竜の甲', hpFrac: 0.28, sealedSlot: 3 },
};
export function bossPartFor(speciesId: string): BossPartDef {
  return BOSS_PARTS[speciesId] ?? { name: 'ヌシの殻', hpFrac: 0.28, sealedSlot: 2 };
}

type Learn = readonly (readonly [number, string])[];

/** 進化の 系統ごとの「レベルで 覚える 技」 */
const L: Record<string, Learn> = {
  ponha: [[1, 'happa_tobashi'], [7, 'tsuru_nagi'], [13, 'komorebi'], [16, 'gabutto_hitokami'], [20, 'nekko_tsuki'], [32, 'yami_uchi'], [40, 'donguri_hou']],
  hokuchi: [[1, 'hinoko_bashiri'], [7, 'moeru_kakeashi'], [13, 'isami_mai'], [18, 'hidaruma_tackle'], [24, 'honoo_no_wa'], [36, 'hagane_issen'], [42, 'kaen_kobushi']],
  pachahashi: [[1, 'awa_dama'], [7, 'mizukiri_yaiba'], [13, 'shibuki_dash'], [18, 'oonami_zabun'], [26, 'suiryuu_hou'], [36, 'rakurai'], [42, 'uzumaki_hadou']],
  kororin: [[1, 'zutsuki_dash'], [8, 'subashiko_attack'], [14, 'gabutto_hitokami'], [18, 'mamori_kamae'], [24, 'moushin'], [32, 'doshin_doshin']],
  tsumujidori: [[1, 'tsumujikaze'], [6, 'zutsuki_dash'], [12, 'kaze_kiri'], [20, 'subashiko_attack'], [28, 'isami_mai'], [32, 'kogarashi_yaiba']],
  watabo: [[1, 'happa_tobashi'], [8, 'hohoemi_kaze'], [14, 'komorebi'], [18, 'nekko_tsuki'], [30, 'hana_fubuki'], [38, 'donguri_hou']],
  numapyon: [[1, 'mizu_haji'], [8, 'doronko_tackle'], [14, 'awa_dama'], [20, 'shunkan_jab'], [24, 'oshidashi'], [32, 'oonami_zabun']],
  chikari: [[1, 'pachipachi_inazuma'], [7, 'kajikaji'], [13, 'ikazuchi_ya'], [20, 'hari_ame'], [24, 'yurayura_kousen'], [30, 'rakurai']],
  kamakko: [[1, 'kajikaji'], [6, 'zutsuki_dash'], [12, 'kama_giri'], [18, 'shunkan_jab'], [24, 'isami_mai'], [28, 'chonchon_geri'], [34, 'hari_ame']],
  kanoko: [[1, 'tsuno_tsuki'], [8, 'happa_tobashi'], [15, 'komorebi'], [22, 'tsuru_nagi'], [30, 'moushin'], [36, 'donguri_hou']],
  urinbo: [[1, 'zutsuki_dash'], [8, 'doronko_tackle'], [15, 'kiba_age'], [22, 'jinari_dama'], [28, 'moushin'], [34, 'daichi_unari']],
  dontsuku: [[1, 'pachipachi_inazuma'], [8, 'zutsuki_dash'], [14, 'ikazuchi_ya'], [20, 'rakurai'], [26, 'biribiri_punch'], [30, 'oshidashi'], [36, 'doshin_doshin']],
  pokapii: [[1, 'hibana_tsubute'], [8, 'zutsuki_dash'], [14, 'hi_no_tama'], [22, 'honoo_no_wa'], [28, 'nukunuku'], [34, 'kaen_kobushi']],
  jariko: [[1, 'ishikoro_nage'], [8, 'doku_hari'], [15, 'iwa_otoshi'], [22, 'mamori_kamae'], [28, 'doshin_doshin'], [34, 'hedoro_dama'], [40, 'ganseki_hou']],
  runemask: [[1, 'nen_dama'], [1, 'iwa_otoshi'], [20, 'yuragi_nenpa'], [28, 'rune_hikari'], [34, 'mamori_kamae']],
  // ── P3 / P4 新系統 ──
  samidare: [[1, 'awa_dama'], [8, 'happa_tobashi'], [15, 'mizukiri_yaiba'], [22, 'komorebi'], [28, 'uzumaki_hadou'], [36, 'suiryuu_hou']],
  fubukimashira: [[1, 'kouri_tsubute'], [8, 'shunkan_jab'], [15, 'chonchon_geri'], [22, 'tsurara_otoshi'], [30, 'oshidashi'], [38, 'fubuki_arashi']],
  furappe: [[1, 'hohoemi_kaze'], [8, 'kogoeru_kaze'], [16, 'hikari_no_wa'], [24, 'reitou_kousen'], [32, 'hana_fubuki'], [40, 'fubuki_arashi']],
  tsuraragi: [[1, 'kouri_tsubute'], [8, 'kurogane_tsume'], [16, 'tsurara_otoshi'], [24, 'isami_mai'], [32, 'hagane_issen'], [40, 'reitou_kousen']],
  ginsetsu: [[1, 'kogoeru_kaze'], [10, 'yuragi_nenpa'], [20, 'reitou_kousen'], [30, 'rune_hikari'], [38, 'fubuki_arashi']],
  dokugasa: [[1, 'doku_hari'], [8, 'happa_tobashi'], [16, 'doku_kiri'], [22, 'komorebi'], [28, 'nekko_tsuki'], [34, 'hedoro_dama']],
  birikura: [[1, 'pachipachi_inazuma'], [7, 'doku_hari'], [14, 'doku_kiri'], [20, 'ikazuchi_ya'], [26, 'hedoro_dama'], [34, 'rakurai']],
  yunohana: [[1, 'hibana_tsubute'], [8, 'doku_kiri'], [16, 'hi_no_tama'], [24, 'nukunuku'], [30, 'hedoro_dama'], [36, 'honoo_no_wa']],
  bonbori: [[1, 'hinoko_bashiri'], [7, 'onibi_mai'], [14, 'hi_no_tama'], [20, 'kage_dama'], [28, 'honoo_no_wa'], [36, 'yomi_no_kane']],
  tsukigane: [[1, 'kurogane_tsume'], [10, 'onibi_mai'], [18, 'mamori_kamae'], [24, 'kagami_kousen'], [32, 'yomi_no_kane'], [40, 'hagane_issen']],
  karamusha: [[1, 'shunkan_jab'], [8, 'reikon_giri'], [16, 'chonchon_geri'], [24, 'isami_mai'], [32, 'yami_uchi'], [40, 'oshidashi']],
  tekage: [[1, 'gabutto_hitokami'], [8, 'onibi_mai'], [15, 'kage_dama'], [22, 'kuro_hadou'], [30, 'yami_uchi'], [38, 'yomi_no_kane']],
  kintsugi: [[1, 'nen_dama'], [8, 'doronko_tackle'], [16, 'yuragi_nenpa'], [24, 'jinari_dama'], [32, 'rune_hikari'], [40, 'daichi_unari']],
  kumotatsu: [[1, 'ryuu_no_tsume'], [10, 'hohoemi_kaze'], [18, 'ryuu_no_ibuki'], [26, 'hikari_no_wa'], [34, 'ryuu_tosshin'], [42, 'hoshi_ryuusei']],
  enzan: [[1, 'kaen_kobushi'], [10, 'jinari_dama'], [20, 'hidaruma_tackle'], [30, 'daichi_unari'], [40, 'honoo_no_wa']],
  kagamimori: [[1, 'kurogane_tsume'], [10, 'hikari_no_wa'], [20, 'mamori_kamae'], [28, 'kagami_kousen'], [36, 'hagane_issen'], [44, 'hana_fubuki']],
  amakakeru: [[1, 'kaze_kiri'], [12, 'ryuu_no_ibuki'], [22, 'kogarashi_yaiba'], [34, 'ryuu_tosshin'], [44, 'hoshi_ryuusei']],
  ryuugane: [[1, 'kurogane_tsume'], [10, 'ryuu_no_tsume'], [20, 'kagami_kousen'], [30, 'hagane_issen'], [40, 'ryuu_tosshin']],
  hoshiryu: [[1, 'nen_dama'], [10, 'ryuu_no_ibuki'], [20, 'rune_hikari'], [32, 'hoshi_ryuusei'], [42, 'hikari_no_wa']],
  kagegatana: [[1, 'kurogane_tsume'], [10, 'gabutto_hitokami'], [18, 'reikon_giri'], [26, 'yami_uchi'], [34, 'hagane_issen']],
  shiroganezuru: [[1, 'kouri_tsubute'], [10, 'kaze_kiri'], [18, 'kogoeru_kaze'], [26, 'kogarashi_yaiba'], [34, 'reitou_kousen'], [42, 'fubuki_arashi']],
};

/** 特定のモンスターに乗れるライド性能（種族ごとに速度・小回り・跳躍・水上・滑空・飛行の乗り心地が異なる） */
const RIDES: Record<string, RideProfile> = {
  // ── 陸上ライド（ダッシュ内包・種族ごとの乗り心地） ──
  hiitachi:     { kind: 'land',  speed: 1.85, handling: 0.24, jumpVel: 8.2,  seatY: 0.92, seatZ: -0.08, feel: '軽快な俊足・小回り抜群' },
  kanoko:       { kind: 'land',  speed: 1.65, handling: 0.22, jumpVel: 9.2,  seatY: 0.95, seatZ: -0.06, feel: '跳躍力に優れた軽やかステップ' },
  nishikimori:  { kind: 'land',  speed: 1.95, handling: 0.18, jumpVel: 10.2, seatY: 1.38, seatZ: -0.10, feel: '森を駆ける大跳躍の王' },
  moushishi:    { kind: 'land',  speed: 2.15, handling: 0.10, jumpVel: 7.4,  seatY: 1.65, seatZ: -0.12, feel: '圧倒的突進力・重厚なドリフト感' },
  yuagari:      { kind: 'land',  speed: 1.50, handling: 0.14, jumpVel: 6.8,  seatY: 1.25, seatZ: -0.10, feel: 'ぽかぽか揺れる癒やしの乗り心地' },
  kageegitsune: { kind: 'land',  speed: 2.10, handling: 0.28, jumpVel: 9.8,  seatY: 0.95, seatZ: -0.08, feel: '影を駆ける超敏捷ステップ' },
  fubukimashira:{ kind: 'land',  speed: 1.80, handling: 0.20, jumpVel: 11.0, seatY: 1.35, seatZ: -0.15, feel: '雪山を跳び越える大ジャンプ' },
  nebukuro:     { kind: 'land',  speed: 1.45, handling: 0.12, jumpVel: 6.6,  seatY: 1.35, seatZ: -0.12, feel: 'ふかふか安定・ゆったり移動' },
  ginsetsu:     { kind: 'land',  speed: 2.25, handling: 0.26, jumpVel: 10.8, seatY: 1.60, seatZ: -0.12, feel: '銀雪を滑る神速の白狐' },
  enzan:        { kind: 'land',  speed: 2.10, handling: 0.11, jumpVel: 9.5,  seatY: 1.75, seatZ: -0.12, feel: '大地を揺らす豪快な重戦車' },
  kagamimori:   { kind: 'land',  speed: 1.90, handling: 0.18, jumpVel: 9.6,  seatY: 1.68, seatZ: -0.12, feel: '鏡光を纏う気品ある歩み' },
  // ── 水上ライド（陸も移動でき、そのまま池・海・川を疾走） ──
  namihashi:    { kind: 'water', speed: 1.65, handling: 0.22, jumpVel: 7.6,  water: true, seatY: 0.92, seatZ: -0.08, feel: '波を切る軽快な水上ライド' },
  narukamo:     { kind: 'water', speed: 2.05, handling: 0.24, jumpVel: 8.6,  water: true, seatY: 1.32, seatZ: -0.10, feel: '雷光のように水面を疾走' },
  sumougaeru:   { kind: 'water', speed: 1.70, handling: 0.18, jumpVel: 10.5, water: true, seatY: 0.98, seatZ: -0.10, feel: '水陸両用・大跳躍の水上ライド' },
  samidare:     { kind: 'water', speed: 1.85, handling: 0.25, jumpVel: 8.4,  water: true, seatY: 1.00, seatZ: -0.08, feel: '水面を滑るしなやかな泳ぎ' },
  // ── 滑空ライド（ジャンプから長押しで風に乗って大滑空） ──
  tsumujidori:  { kind: 'glide', speed: 1.75, handling: 0.24, jumpVel: 9.8,  glideFall: 1.8, airSpeed: 1.25, seatY: 0.95, seatZ: -0.06, feel: 'ジャンプから風に乗る軽快グライド' },
  kazamidori:   { kind: 'glide', speed: 2.10, handling: 0.26, jumpVel: 11.2, glideFall: 1.3, airSpeed: 1.45, seatY: 1.02, seatZ: -0.08, feel: '疾風のごとき高速ロンググライド' },
  hikarimai:    { kind: 'glide', speed: 1.90, handling: 0.28, jumpVel: 10.0, glideFall: 1.5, airSpeed: 1.30, seatY: 0.96, seatZ: -0.08, feel: '光を散らしてふわりと滑空' },
  watahime:     { kind: 'glide', speed: 1.55, handling: 0.22, jumpVel: 9.5,  glideFall: 1.0, airSpeed: 1.15, seatY: 1.02, seatZ: -0.08, feel: '綿毛のように極めて緩やかな浮遊滑空' },
  kumotatsu:    { kind: 'glide', speed: 1.80, handling: 0.20, jumpVel: 10.5, glideFall: 1.4, airSpeed: 1.35, seatY: 1.02, seatZ: -0.08, feel: '雲を掴むような滑らかな滑空' },
  // ── 飛行ライド（上昇・下降自在！崖も海も飛び越える大空飛行） ──
  shiroganezuru:{ kind: 'fly',   speed: 2.00, handling: 0.22, jumpVel: 9.5,  glideFall: 1.2, airSpeed: 1.35, maxAlt: 14, climbSpeed: 6.5, water: true, seatY: 1.32, seatZ: -0.10, feel: '銀翼で凍空を舞う優雅な飛行' },
  ryuugane:     { kind: 'fly',   speed: 2.05, handling: 0.16, jumpVel: 9.0,  glideFall: 1.5, airSpeed: 1.40, maxAlt: 15, climbSpeed: 6.0, water: true, seatY: 1.38, seatZ: -0.12, feel: '鋼鉄の翼で力強く大空を貫く飛行' },
  hoshiryu:     { kind: 'fly',   speed: 2.15, handling: 0.24, jumpVel: 10.0, glideFall: 1.0, airSpeed: 1.45, maxAlt: 18, climbSpeed: 7.5, water: true, seatY: 1.38, seatZ: -0.10, feel: '星屑を纏い自在に舞う天翔飛行' },
  unryu:        { kind: 'fly',   speed: 2.10, handling: 0.20, jumpVel: 10.0, glideFall: 1.0, airSpeed: 1.40, maxAlt: 18, climbSpeed: 7.2, water: true, seatY: 1.62, seatZ: -0.12, feel: '雲海をうねり泳ぐ幻想的な大飛行' },
  amakakeru:    { kind: 'fly',   speed: 2.35, handling: 0.26, jumpVel: 11.5, glideFall: 0.8, airSpeed: 1.60, maxAlt: 22, climbSpeed: 9.0, water: true, seatY: 1.72, seatZ: -0.12, feel: '最速・最高高度を誇る伝説の大空飛行' },
};

type Row = [id: string, name: string, types: TypeId[], base: SpeciesDef['base'], size: SizeClass, shape: BodyShape,
  style: 'melee' | 'ranged', line: string, catchRate: number, expYield: number, growth: Growth, evo?: [string, number]];

/** 種族値・タイプ・捕まえやすさ・経験値は 前作と 同じ。大きさと 体型は 納品された モデルに 合わせた */
const ROWS: Row[] = [
  // 最初の 3 匹
  ['ponha', 'ポンハ', ['grass'], [50, 52, 48, 60, 55, 45], 'S', 'biped', 'melee', 'ponha', 45, 62, 'medium_slow', ['bakedanu', 16]],
  ['bakedanu', 'バケダヌ', ['grass'], [66, 78, 64, 78, 70, 66], 'M', 'biped', 'melee', 'ponha', 45, 142, 'medium_slow', ['oobake', 36]],
  ['oobake', 'オオバケ', ['grass', 'dark'], [82, 114, 76, 104, 76, 78], 'L', 'biped', 'melee', 'ponha', 45, 265, 'medium_slow'],
  ['hokuchi', 'ホクチ', ['fire'], [44, 58, 42, 55, 45, 65], 'S', 'biped', 'melee', 'hokuchi', 45, 62, 'medium_slow', ['hiitachi', 16]],
  ['hiitachi', 'ヒイタチ', ['fire'], [58, 80, 55, 68, 58, 86], 'M', 'quadruped', 'melee', 'hokuchi', 45, 142, 'medium_slow', ['hibanagiri', 36]],
  ['hibanagiri', 'ヒバナギリ', ['fire', 'steel'], [76, 122, 82, 80, 68, 102], 'M', 'biped', 'melee', 'hokuchi', 45, 265, 'medium_slow'],
  ['pachahashi', 'パチャハシ', ['water'], [50, 48, 52, 58, 56, 45], 'S', 'bird', 'ranged', 'pachahashi', 45, 62, 'medium_slow', ['namihashi', 16]],
  ['namihashi', 'ナミハシ', ['water'], [65, 62, 68, 78, 72, 60], 'M', 'bird', 'ranged', 'pachahashi', 45, 142, 'medium_slow', ['narukamo', 36]],
  ['narukamo', 'ナルカモ', ['water', 'electric'], [88, 65, 84, 118, 95, 80], 'L', 'bird', 'ranged', 'pachahashi', 45, 265, 'medium_slow'],
  // 野に いる もの（そうげん・みなと）
  ['kororin', 'コロリン', ['normal'], [50, 48, 42, 35, 42, 68], 'S', 'blob', 'melee', 'kororin', 255, 52, 'medium_fast', ['nebukuro', 18]],
  ['nebukuro', 'ネブクロ', ['normal'], [140, 74, 68, 36, 92, 40], 'L', 'biped', 'melee', 'kororin', 45, 220, 'medium_fast'],
  ['chunpi', 'チュンピ', ['normal', 'flying'], [40, 45, 40, 35, 35, 60], 'S', 'bird', 'melee', 'tsumujidori', 255, 50, 'medium_slow', ['tsumujidori', 14]],
  ['tsumujidori', 'ツムジドリ', ['normal', 'flying'], [62, 70, 58, 50, 52, 98], 'M', 'bird', 'melee', 'tsumujidori', 120, 122, 'medium_slow', ['kazamidori', 32]],
  ['kazamidori', 'カザミドリ', ['normal', 'flying'], [68, 108, 64, 52, 76, 127], 'M', 'bird', 'melee', 'tsumujidori', 45, 230, 'medium_slow'],
  ['watabo', 'ワタボウシ', ['grass'], [55, 40, 50, 60, 60, 25], 'S', 'biped', 'ranged', 'watabo', 235, 56, 'medium_fast', ['watagumo', 18]],
  ['watagumo', 'ワタグモ', ['grass', 'fairy'], [65, 50, 65, 80, 80, 65], 'S', 'biped', 'ranged', 'watabo', 120, 130, 'medium_fast', ['watahime', 34]],
  ['watahime', 'ワタヒメ', ['grass', 'fairy'], [92, 48, 84, 106, 122, 58], 'M', 'biped', 'ranged', 'watabo', 45, 225, 'medium_fast'],
  ['numapyon', 'ヌマピョン', ['water'], [55, 55, 50, 45, 40, 45], 'S', 'quadruped', 'ranged', 'numapyon', 200, 56, 'medium_slow', ['sumougaeru', 24]],
  ['sumougaeru', 'スモウガエル', ['water', 'fighting'], [108, 118, 92, 42, 75, 60], 'M', 'biped', 'melee', 'numapyon', 45, 220, 'medium_slow'],
  ['samidare', 'サミダレ', ['water', 'grass'], [78, 72, 74, 108, 96, 86], 'M', 'biped', 'ranged', 'samidare', 75, 195, 'medium_fast'],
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
  ['jariko', 'ジャリコ', ['rock'], [50, 60, 70, 25, 35, 40], 'S', 'blob', 'melee', 'jariko', 200, 55, 'medium_slow', ['kiraseki', 22]],
  ['kiraseki', 'キラセキ', ['rock'], [65, 85, 100, 50, 60, 50], 'M', 'biped', 'melee', 'jariko', 120, 135, 'medium_slow', ['iouseki', 36]],
  ['iouseki', 'イオウセキ', ['rock', 'poison'], [92, 114, 124, 78, 86, 46], 'L', 'biped', 'melee', 'jariko', 45, 240, 'medium_slow'],
  ['runemask', 'ルーンマスク', ['rock', 'psychic'], [72, 90, 128, 100, 100, 20], 'M', 'floater', 'ranged', 'runemask', 45, 185, 'slow'],
  // ── ゆきやま・ちくりん・どく・ゴースト・あく ──
  ['fubukimashira', 'フブキマシラ', ['ice', 'fighting'], [92, 132, 82, 42, 70, 92], 'L', 'biped', 'melee', 'fubukimashira', 45, 225, 'medium_slow'],
  ['furappe', 'フラッペ', ['ice', 'fairy'], [76, 48, 72, 124, 105, 80], 'M', 'floater', 'ranged', 'furappe', 45, 225, 'fast'],
  ['tsuraragi', 'ツララギ', ['ice', 'steel'], [68, 126, 108, 42, 66, 95], 'M', 'biped', 'melee', 'tsuraragi', 60, 180, 'medium_slow'],
  ['shiroganezuru', 'シロガネヅル', ['ice', 'flying'], [82, 72, 76, 118, 96, 112], 'L', 'bird', 'ranged', 'shiroganezuru', 45, 240, 'medium_slow'],
  ['dokugasa', 'ドクガサ', ['grass', 'poison'], [118, 76, 98, 86, 102, 25], 'M', 'biped', 'ranged', 'dokugasa', 45, 220, 'medium_fast'],
  ['birikura', 'ビリクラ', ['electric', 'poison'], [45, 35, 40, 65, 55, 50], 'S', 'floater', 'ranged', 'birikura', 190, 56, 'medium_fast', ['dengasa', 24]],
  ['dengasa', 'デンガサ', ['electric', 'poison'], [76, 48, 74, 122, 107, 78], 'M', 'floater', 'ranged', 'birikura', 45, 220, 'medium_fast'],
  ['yunohana', 'ユノハナ', ['fire', 'poison'], [88, 50, 88, 114, 95, 70], 'M', 'biped', 'ranged', 'yunohana', 75, 180, 'medium_fast'],
  ['bonbori', 'ボンボリ', ['ghost', 'fire'], [45, 30, 45, 70, 55, 45], 'S', 'floater', 'ranged', 'bonbori', 190, 56, 'medium_slow', ['yomiakari', 26]],
  ['yomiakari', 'ヨミアカリ', ['ghost', 'fire'], [66, 45, 70, 134, 95, 100], 'M', 'floater', 'ranged', 'bonbori', 45, 225, 'medium_slow'],
  ['tsukigane', 'ツキガネ', ['steel', 'ghost'], [98, 88, 145, 58, 101, 20], 'M', 'floater', 'melee', 'tsukigane', 45, 185, 'slow'],
  ['karamusha', 'カラムシャ', ['ghost', 'fighting'], [60, 100, 90, 50, 65, 55], 'M', 'biped', 'melee', 'karamusha', 45, 144, 'slow', ['oboromusha', 34]],
  ['oboromusha', 'オボロムシャ', ['ghost', 'fighting'], [88, 132, 98, 72, 98, 112], 'L', 'biped', 'melee', 'karamusha', 45, 270, 'slow'],
  ['tekage', 'テカゲ', ['dark'], [45, 55, 40, 55, 45, 60], 'S', 'quadruped', 'melee', 'tekage', 190, 58, 'medium_fast', ['kageegitsune', 24]],
  ['kageegitsune', 'カゲエギツネ', ['dark', 'ghost'], [62, 55, 58, 124, 81, 120], 'M', 'quadruped', 'ranged', 'tekage', 45, 225, 'medium_fast'],
  ['kagegatana', 'カゲガタナ', ['dark', 'steel'], [74, 128, 86, 62, 74, 116], 'M', 'biped', 'melee', 'kagegatana', 45, 240, 'medium_slow'],
  ['kintsugi', 'キンツギ', ['ground', 'psychic'], [95, 72, 125, 98, 90, 25], 'M', 'blob', 'ranged', 'kintsugi', 45, 185, 'slow'],
  // ── ドラゴン・ヌシ・でんせつ級 ──
  ['kumotatsu', 'クモタツ', ['dragon'], [65, 90, 70, 75, 65, 55], 'M', 'quadruped', 'melee', 'kumotatsu', 45, 144, 'slow', ['unryu', 42]],
  ['unryu', 'ウンリュウ', ['dragon', 'fairy'], [98, 124, 90, 108, 92, 88], 'XL', 'serpent', 'ranged', 'kumotatsu', 45, 270, 'slow'],
  ['ryuugane', 'リュウガネ', ['dragon', 'steel'], [96, 126, 118, 86, 84, 70], 'L', 'bird', 'melee', 'ryuugane', 30, 270, 'slow'],
  ['hoshiryu', 'ホシリュウ', ['dragon', 'psychic'], [90, 82, 84, 134, 106, 94], 'L', 'bird', 'ranged', 'hoshiryu', 30, 270, 'slow'],
  ['ginsetsu', 'ギンセツ', ['ice', 'psychic'], [82, 58, 78, 136, 124, 102], 'XL', 'quadruped', 'ranged', 'ginsetsu', 15, 300, 'slow'],
  ['enzan', 'エンザン', ['fire', 'ground'], [105, 134, 112, 95, 72, 62], 'XL', 'quadruped', 'melee', 'enzan', 15, 300, 'slow'],
  ['kagamimori', 'カガミモリ', ['steel', 'fairy'], [96, 116, 132, 62, 104, 65], 'XL', 'biped', 'melee', 'kagamimori', 15, 300, 'slow'],
  ['amakakeru', 'アマカケル', ['dragon', 'flying'], [105, 140, 100, 130, 100, 105], 'XL', 'bird', 'ranged', 'amakakeru', 12, 340, 'slow'],
];

function refineRideFeel(sp: SpeciesDef): RideProfile | undefined {
  if (!sp.ride) return undefined;
  const raw = sp.ride.feel ?? '';
  if (!raw.includes('の力強い足取りで駆ける陸上ライド')) return sp.ride;
  const feel =
    sp.ride.kind === 'fly' ? `${sp.name}の翼で大空を自在に舞う飛行ライド` :
    sp.ride.kind === 'glide' ? `${sp.name}と風を切って滑空するライド` :
    sp.ride.kind === 'water' ? `${sp.name}と波間をすいすい進む水上ライド` :
    sp.shape === 'floater' ? `${sp.name}とふわり宙を漂い進む浮遊ライド` :
    sp.shape === 'serpent' ? `${sp.name}と滑らかに地面をうねる疾走ライド` :
    sp.shape === 'bird' ? `${sp.name}の軽やかな羽ばたきで駆けるライド` :
    sp.shape === 'blob' ? `${sp.name}とぽよんと弾んで進む快適ライド` :
    `${sp.name}の頼もしい歩幅で駆ける陸上ライド`;
  return { ...sp.ride, feel };
}

export const SPECIES: Record<string, SpeciesDef> = {};
for (const [id, name, types, base, size, shape, attackStyle, line, catchRate, expYield, growth, evo] of ROWS) {
  const sp: SpeciesDef = {
    id, name, types, base, size, shape, attackStyle, learn: L[line], catchRate, expYield, growth,
    evo: evo ? { to: evo[0], level: evo[1] } : undefined,
    ride: RIDES[id],
  };
  sp.ability = abilityOf(sp);
  SPECIES[id] = sp;
}
for (const raw of PHASE2_SPECIES) {
  if (SPECIES[raw.id]) continue;
  const sp: SpeciesDef = { ...raw, ride: refineRideFeel(raw) };
  sp.ability = abilityOf(sp);
  SPECIES[sp.id] = sp;
}

// ── 未到達 39 技を適性タイプ種族の習得表へ配分（ponha Lv1〜16 は不変） ──
const EXTRA_LEARN_BY_TYPE: [string, string, number][] = [
  ['mikiri_gaeshi', 'fighting', 28],
  ['teppeki_guard', 'steel', 26],
  ['kouri_wana', 'ice', 24],
  ['denji_net', 'electric', 24],
  ['mist_field', 'fairy', 28],
  ['psycho_field', 'psychic', 28],
  ['fubuki_yobi', 'ice', 32],
  ['suna_okoshi', 'rock', 30],
  ['kiri_yobi', 'ghost', 30],
  ['zettaireido_ha', 'ice', 44],
  ['nemuri_gona', 'grass', 22],
  ['ayashii_hikari', 'ghost', 20],
  ['mou_doku', 'poison', 34],
  ['yume_kui', 'psychic', 36],
  ['denkou_ishi', 'normal', 26],
  ['kaen_uzumaki', 'fire', 34],
  ['mizu_tataki', 'water', 32],
  ['kusa_ranbu', 'grass', 38],
  ['inazuma_giri', 'electric', 36],
  ['kaze_ranbu', 'flying', 34],
  ['shinsoku_geri', 'fighting', 38],
  ['iwakudaki', 'fighting', 26],
  ['mushikui_kiba', 'bug', 24],
  ['daichi_kousen', 'ground', 36],
  ['ganban_otoshi', 'rock', 38],
  ['yami_tsume', 'dark', 28],
  ['seishin_yaiba', 'psychic', 38],
  ['tetsu_kabe', 'steel', 36],
  ['reikon_wave', 'ghost', 36],
  ['star_shower', 'fairy', 42],
  ['ryuu_mai', 'dragon', 38],
  ['ryuu_ou_ha', 'dragon', 48],
  ['doku_no_tsume', 'poison', 24],
  ['kagami_uchi', 'steel', 34],
  ['hi_no_arashi', 'fire', 46],
  ['kaminari_no_ya', 'electric', 46],
  ['tsunami_ha', 'water', 46],
  ['shinen_kiri', 'dark', 44],
  ['kou_ri_dash', 'ice', 32],
];
{
  const allSp = Object.values(SPECIES);
  const byType = new Map<string, SpeciesDef[]>();
  for (const sp of allSp) {
    if (sp.id === 'ponha') continue;
    for (const ty of sp.types) {
      const list = byType.get(ty) ?? [];
      list.push(sp);
      byType.set(ty, list);
    }
  }
  for (let i = 0; i < EXTRA_LEARN_BY_TYPE.length; i++) {
    const [mid, ty, lv] = EXTRA_LEARN_BY_TYPE[i];
    if (!MOVES[mid]) continue;
    const pool = byType.get(ty) ?? [];
    if (pool.length === 0) continue;
    // 同じタイプの代表的な種族（最大 5 体）へ配布し、野生・NPC・プレイヤーで出現させる
    const step = Math.max(1, Math.floor(pool.length / 5));
    for (let k = 0; k < pool.length; k += step) {
      const sp = pool[k];
      if (!sp.learn.some(([, id]) => id === mid)) {
        const added: readonly [number, string] = [lv, mid];
        sp.learn = [...sp.learn, added].sort((a, b) => a[0] - b[0]);
      }
      if (k >= step * 4) break;
    }
  }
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

/** 能力値（個体値は 31 あつかい。努力値 evs は省略時 0 で後方互換。性格があれば +10%/-10% 補正） */
export function calcStats(s: SpeciesDef, level: number, nature?: NatureId, evs?: Partial<Stats>): Stats {
  const core = (base: number, ev = 0) => Math.floor(((2 * base + 31 + Math.floor(Math.max(0, Math.min(EV_MAX_STAT, ev)) / 4)) * level) / 100);
  const st: Stats = {
    hp: core(s.base[0], evs?.hp) + level + 10,
    atk: core(s.base[1], evs?.atk) + 5,
    def: core(s.base[2], evs?.def) + 5,
    spa: core(s.base[3], evs?.spa) + 5,
    spd: core(s.base[4], evs?.spd) + 5,
    spe: core(s.base[5], evs?.spe) + 5,
  };
  const n = nature ? NATURES[nature] : undefined;
  if (n?.up && n.down && n.up !== n.down) {
    st[n.up] = Math.floor((st[n.up] * 11) / 10);
    st[n.down] = Math.max(1, Math.floor((st[n.down] * 9) / 10));
  }
  return st;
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
export function catchValue(
  catchRate: number,
  hp: number,
  maxHp: number,
  ball: number,
  status: boolean | StatusId | null,
  broken: boolean,
  behind: boolean,
): number {
  let a = ((3 * maxHp - 2 * hp) * catchRate * ball) / (3 * maxHp);
  if (status === 'slp' || status === 'frz') a *= 2.0;
  else if (status) a *= 1.5;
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
