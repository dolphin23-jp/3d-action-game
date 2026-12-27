/**
 * 計算（sim）の 状態の 型。描画にも DOM にも 依存しない。
 */
import type { AbilityId } from './abilities';
import type { ActionMove, BoostKey, NatureId, SpeciesDef, Stats, StatusId } from './defs';
import type { Rng } from './math';
import type { TypeId } from './types';

/** ボタン（ビット）。プレイヤーも AI も 同じ 形の 入力を 出す（DESIGN §4.18・§5） */
export const BTN = {
  ATTACK: 1,
  DODGE: 2,
  M1: 4,
  M2: 8,
  M3: 16,
  M4: 32,
  SWAP1: 64,
  SWAP2: 128,
  /** 探索中: モンスターの 操作に 切りかえる／もどる */
  STANCE: 256,
  /** カプセルを 投げる */
  BALL: 512,
  /** 探索：ジャンプ・滑空・飛行上昇 */
  JUMP: 1024,
  /** 探索：飛行下降 */
  DESCEND: 2048,
  /** 星晶リンク（3体連携クロスバースト） */
  LINK: 4096,
  /** アシスト召喚／ヌシ戦2体共闘 */
  ASSIST: 8192,
  /** 全モンスター標準のガード／ジャストガード */
  GUARD: 16384,
} as const;

export type WeatherId = 'sunny' | 'rain' | 'snow' | 'sandstorm' | 'wind' | 'fog';

export const MOVE_BTNS = [BTN.M1, BTN.M2, BTN.M3, BTN.M4] as const;

/** 1 ステップぶんの 入力 */
export interface InputFrame {
  /** 移動の 向きと 強さ（世界の X・Z。長さ 0〜1） */
  mx: number;
  mz: number;
  /** 押されている ボタン */
  buttons: number;
  /** 狙っている 相手の id（いなければ -1） */
  target: number;
}

export const ZERO_INPUT: InputFrame = { mx: 0, mz: 0, buttons: 0, target: -1 };

export type ActorState = 'idle' | 'attack' | 'dodge' | 'stagger' | 'break' | 'enter' | 'faint' | 'bench';

/** 出している 攻撃 1 回ぶん */
export interface AttackInst {
  id: number;
  move: ActionMove;
  /** 技の 枠（0〜3）。通常攻撃は -1、交代わざは -2 */
  slot: number;
  /** 攻撃の 向き */
  dx: number;
  dz: number;
  /** 狙った 場所（spot） */
  ax: number;
  az: number;
  /** すでに 当たった（または 避けられた）相手 */
  hit: number[];
}

export interface AiMem {
  rng: Rng;
  level: number;
  wait: number;
  strafe: number;
  strafeT: number;
  /** すでに 反応を きめた 攻撃の id */
  seenThreat: number;
  /** 回避を予約しているか（strafeT と分離） */
  dodgePlan?: boolean;
  homeX: number;
  homeZ: number;
  wanderX: number;
  wanderZ: number;
  wanderT: number;
}

export interface BossPartState {
  name: string;
  hp: number;
  maxHp: number;
  broken: boolean;
  sealedSlot: number;
}

export interface Hazard {
  id: number;
  side: number;
  owner: number;
  kind: 'poison' | 'rock' | 'ice' | 'web';
  x: number;
  z: number;
  radius: number;
  left: number;
  hitIds: number[];
}

export interface FieldZone {
  id: number;
  side: number;
  kind: 'electric' | 'grass' | 'mist' | 'psychic';
  x: number;
  z: number;
  radius: number;
  left: number;
}

export interface Actor {
  id: number;
  side: number;
  /** 手持ちの 中の 位置 */
  slot: number;
  species: SpeciesDef;
  /** とくせい（32種） */
  ability?: AbilityId;
  level: number;
  /** 累計の 経験値（主人公の 手持ちだけ 意味を もつ） */
  exp: number;
  stats: Stats;
  /** 努力値（各最大252、合計510） */
  evs?: Partial<Stats>;
  /** 技マシン等で追加習得した技 */
  extraMoves?: string[];
  types: readonly TypeId[];
  moves: ActionMove[];
  basic: ActionMove[];
  swapMove: ActionMove;
  radius: number;
  /** 移動の 速さ（m/秒） */
  speed: number;
  /** クールダウンの 進みの 速さ */
  cdRate: number;
  boss: boolean;
  /** ヌシの部位破壊状態 */
  bossPart?: BossPartState;
  /** 色違い（野生 1/128 のレア個体。見た目が輝き図鑑にも記録） */
  shiny?: boolean;
  /** せいかく（+10%/-10% 能力補正） */
  nature?: NatureId;
  /** もちもの（バトル効果を発揮） */
  heldItem?: string;
  /** きあいのタスキ発動済みフラグ */
  sashUsed?: boolean;
  /** こだわり系で固定された技スロット */
  lockedMoveSlot?: number;
  /** じゃくてんほけん等のきのみ消費済みフラグ */
  berryUsed?: boolean;
  /** がんじょう発動済みフラグ */
  sturdyUsed?: boolean;
  /** もらいび発動中フラグ */
  flashFire?: boolean;
  /** なかよし度（0〜100：キャンプふれあいや勝利で上昇し、急所・状態異常回復・根性発動の恩恵） */
  bond: number;
  /** なかよし根性（HP 1 耐え）発動済みフラグ */
  bondUsed?: boolean;
  /** ガード構え残りフレーム */
  guardFrames?: number;
  /** ジャストガード受付残りフレーム */
  justGuardWindow?: number;
  /** アシスト／ヌシ共闘の臨時味方フラグ */
  isAlly?: boolean;
  /** アシスト味方の残り滞在フレーム（-1 なら手動切替まで維持） */
  assistTimer?: number;
  /** 進化ロック（true ならレベル条件を満たしても進化しない） */
  evoLock?: boolean;
  /** お気に入り保護フラグ */
  favorite?: boolean;
  /** 夜の温厚野生モンスターの睡眠状態 */
  nightSleeping?: boolean;

  maxHp: number;
  hp: number;
  maxPoise: number;
  poise: number;
  poiseDelay: number;
  breakResist: number;

  x: number;
  z: number;
  /** 向き（長さ 1） */
  fx: number;
  fz: number;
  /** いまの 移動の 強さ（0〜1。描画用） */
  moving: number;

  onField: boolean;
  fainted: boolean;
  state: ActorState;
  /** いまの 状態に なってからの フレーム */
  t: number;
  attack: AttackInst | null;
  /** 通常攻撃の 何段目まで 出したか */
  combo: number;
  cd: number[];
  dodges: number;
  dodgeRegen: number;
  /** 回避の 向き */
  ddx: number;
  ddz: number;
  invul: number;
  staggerImmune: number;
  /** ジャスト回避後の カウンター受付フレーム（> 0 で 次の攻撃 +22% / 体勢削り +35%） */
  counterT: number;

  boosts: Record<BoostKey, number>;
  boostT: Record<BoostKey, number>;
  status: StatusId | null;
  statusT: number;
  statusResist: number;
  buildup: Record<StatusId, number>;

  input: InputFrame;
  prevButtons: number;
  pressed: number;
  /** 先行うけつけの ボタン */
  buf: number;
  bufT: number;

  // 野生・ボス
  engaged: boolean;
  group: number;
  behavior: 'territorial' | 'docile';
  returning: boolean;
  respawnT: number;
  enraged?: boolean;
  ai: AiMem | null;
}

export interface Side {
  id: number;
  mode: 'tag' | 'herd';
  ctrl: 'player' | 'ai';
  aiLevel: number;
  /** 手持ち（actor の id） */
  party: number[];
  /** タッグ枠（party の 中の 位置。3 つまで） */
  tag: number[];
  /** 場に 出ている タッグ枠の 位置（tag の 中の 位置） */
  active: number;
  swapCd: number;
  /** 倒れてから 次が 出るまでの 待ち */
  faintT: number;
  defeated: boolean;
  /** 星晶リンクゲージ（0〜100） */
  linkGauge?: number;
  /** 連続ヒット数 */
  comboHits?: number;
  /** 連続ヒット維持残りフレーム */
  comboTimer?: number;
  /** アシスト召喚クールダウン */
  assistCd?: number;
  /** 現在場に召喚されているアシスト味方 Actor id（いなければ -1） */
  allyActorId?: number;
}

export interface Shot {
  id: number;
  owner: number;
  side: number;
  inst: AttackInst;
  x: number;
  z: number;
  dx: number;
  dz: number;
  speed: number;
  radius: number;
  left: number;
}

/** 投げた カプセル（飛んでいる → ゆれている → 捕まえた／出てきた） */
export interface Ball {
  id: number;
  target: number;
  x: number;
  z: number;
  phase: 'fly' | 'shake';
  /** いまの 段階に なってからの フレーム */
  t: number;
  /** 飛ぶ フレーム数 */
  dur: number;
  /** 始まりの 位置（描画用） */
  sx: number;
  sz: number;
  /** ゆれた 回数 */
  shakes: number;
  /** 1 回の ゆれを 通る 見こみ */
  chance: number;
  bonus: number;
}

export interface Trainer {
  x: number;
  z: number;
  fx: number;
  fz: number;
  moving: number;
  /** 地面からの 相対高度（m。ジャンプ・滑空・飛行） */
  alt: number;
  /** 垂直速度（m/s） */
  vy: number;
  /** 水平速度（m/s。モンスターごとの慣性・乗り心地） */
  vx: number;
  vz: number;
  /** 滑空中フラグ */
  gliding: boolean;
  /** 飛行中フラグ */
  flying: boolean;
  /** 水面上にいるか */
  onWater: boolean;
  /** 旋回バンク角（-1〜+1。描画用） */
  bank: number;
  /** しゃがみ・しのび足中（徒歩時：敵の索敵半径を大幅縮小＆捕獲ボーナス） */
  crouching: boolean;
  /** 背の高い草むらに隠れている（ステルス隠密中） */
  inGrass: boolean;
}

export type AiTactic = 'aggressive' | 'defensive' | 'conserve';

export interface Npc {
  id: number;
  name: string;
  x: number;
  z: number;
  side: number;
  defeated: boolean;
  /** 近づくと 勝負を しかけてくる（false なら 話しかけて 始める） */
  auto: boolean;
  key: string;
}

/** 当たりそうな 攻撃（ジャスト交代の 判定と、AI の 回避に 使う） */
export interface Threat {
  id: number;
  type: TypeId;
  /** 当たるまでの フレーム */
  frames: number;
  /** 攻撃が 始まってからの フレーム（AI の 反応の 遅れに 使う） */
  age: number;
}

export type SimEvent =
  | { t: 'attack'; id: number; slot: number; move: string }
  | { t: 'hit'; from: number; to: number; dmg: number; eff: number; crit: boolean; x: number; z: number; type: TypeId; combo?: string }
  | { t: 'immune'; to: number }
  | { t: 'dodge'; id: number; just: boolean }
  | { t: 'spot'; x: number; z: number; radius: number; type: TypeId }
  | { t: 'ring'; x: number; z: number; radius: number; type: TypeId }
  | { t: 'break'; id: number }
  | { t: 'sash'; id: number }
  | { t: 'bond'; id: number; kind: 'crit' | 'cure' | 'endure' }
  | { t: 'faint'; id: number }
  | { t: 'swap'; side: number; from: number; to: number; just: boolean; misread: boolean }
  | { t: 'status'; id: number; status: StatusId }
  | { t: 'boost'; id: number; stat: BoostKey; stages: number }
  | { t: 'heal'; id: number; amount: number }
  | { t: 'engage'; id: number }
  | { t: 'mode'; mode: 'explore' | 'battle' }
  | { t: 'npcBattle'; npc: number }
  | { t: 'npcWin'; npc: number }
  | { t: 'whiteout' }
  | { t: 'rest' }
  | { t: 'exp'; id: number; amount: number }
  | { t: 'levelup'; id: number; level: number }
  | { t: 'learn'; id: number; move: string; equipped: boolean }
  | { t: 'evolve'; id: number; from: string; to: string }
  | { t: 'ballThrow'; ball: number; target: number }
  | { t: 'ballIn'; ball: number; target: number; behind?: boolean; stealth?: boolean }
  | { t: 'ballShake'; ball: number; n: number }
  | { t: 'ballBreak'; ball: number; target: number }
  | { t: 'ballRefuse'; reason: 'none' | 'trainer' | 'boss' | 'far' }
  | { t: 'caught'; id: number; species: string; level: number; boxed: boolean; shiny?: boolean; boss?: boolean }
  | { t: 'enrage'; id: number }
  | { t: 'ability'; id: number; ability: AbilityId; label: string }
  | { t: 'guard'; id: number; just: boolean }
  | { t: 'partBreak'; id: number; part: string; sealedMove?: string }
  | { t: 'linkBurst'; side: number; dmg: number; x: number; z: number; members: string[] }
  | { t: 'rideCharge'; id: number; to: number }
  | { t: 'hazard'; kind: 'poison' | 'rock' | 'ice' | 'web'; x: number; z: number; radius: number }
  | { t: 'fieldZone'; kind: 'electric' | 'grass' | 'mist' | 'psychic'; x: number; z: number; radius: number }
  | { t: 'weather'; weather: WeatherId }
  | { t: 'assist'; id: number; species: string }
  | { t: 'rideJump'; x: number; z: number; kind: 'foot' | 'land' | 'water' | 'glide' | 'fly' }
  | { t: 'rideChange'; species: string | null }
  | { t: 'over'; winner: number };

/** 地面（歩ける 場所と 障害物）。地形の 生成は src/world/ */
export interface Ground {
  walkable(x: number, z: number): boolean;
  /** 水上ライド時に 水上も含めて 歩けるか（省略時は walkable と同じ） */
  waterWalkable?(x: number, z: number): boolean;
  /** 滑空・飛行時に 崖や水の上も 飛べるか（ゾーン境界内のみ true） */
  flyWalkable?(x: number, z: number): boolean;
  /** 水面上かどうか（波しぶき・水上ライド判定用） */
  isWater?(x: number, z: number): boolean;
  /** 草むら隠密エリアかどうか（ステルス捕獲・索敵低下） */
  tallGrassAt?(x: number, z: number): boolean;
  /** 円の 障害物から 押し出す（p を 書きかえる） */
  pushOut(p: { x: number; z: number }, r: number): void;
}

export interface PartyMember {
  species: string;
  level: number;
  /** 累計の 経験値（なければ、その レベルに ちょうど なった ところ） */
  exp?: number;
  /** 使う 技（なければ、レベルで 覚えた 新しい 4 つ） */
  moves?: string[];
  /** 残りの HP の 割合（0〜1。なければ 満タン） */
  hpFrac?: number;
  /** ヌシ（HP と 体勢が 多く、のけぞらない） */
  boss?: boolean;
  /** 色違い個体 */
  shiny?: boolean;
  /** せいかく */
  nature?: NatureId;
  /** 努力値（各最大252、合計510） */
  evs?: Partial<Stats>;
  /** 技マシン等で覚えた追加技ID */
  extraMoves?: string[];
  /** もちもの（アイテム id） */
  heldItem?: string;
  /** なかよし度（0〜100） */
  bond?: number;
  /** 進化ロック（true なら進化しない） */
  evoLock?: boolean;
  /** お気に入り保護フラグ */
  favorite?: boolean;
}

export interface WildSpawn {
  species: string;
  level: number;
  x: number;
  z: number;
  group: number;
  behavior: 'territorial' | 'docile';
  boss?: boolean;
  moves?: string[];
}

export interface NpcDef {
  name: string;
  x: number;
  z: number;
  party: PartyMember[];
  aiLevel: number;
  /** セーブで 見分ける 名前（ゾーンの 中で 重ならない） */
  key?: string;
  /** false なら、近づいても 勝負に ならない（話しかけて 始める） */
  auto?: boolean;
  /** すでに 勝っている */
  defeated?: boolean;
}

export interface FieldConfig {
  /** たき火（近づくと 休む）。町には ない */
  camp?: { x: number; z: number };
  /** 始まる 場所（なければ たき火の そば） */
  start?: { x: number; z: number; fx?: number; fz?: number };
  /** 手持ちが 全滅した ときに もどる 場所（なければ たき火、それも なければ 始まる 場所） */
  home?: { x: number; z: number };
  wild: WildSpawn[];
  npcs: NpcDef[];
}

export interface WorldConfig {
  seed: number;
  ground: Ground;
  player: PartyMember[];
  /** 'player' なら 入力で 動かす。数なら その 段階の AI */
  playerCtrl: 'player' | number;
  /** フィールド（探索つき） */
  field?: FieldConfig;
  /** カプセルの 数と、捕まえやすさの 倍率 */
  balls?: number;
  ballBonus?: number;
  /** ステルス特化カプセル装備中 */
  stealthBall?: boolean;
  /** ひかるおまもり所持（色違い率 4 倍） */
  shinyCharm?: boolean;
  /** 1 対 1 の 試合（画面なしの 計測など） */
  foe?: { party: PartyMember[]; aiLevel: number };
  /** バイオームの 天候（属性威力補正） */
  weather?: WeatherId;
  /** ローグライク用レリックID一覧 */
  relics?: string[];
  /** 夜の度合い（0=昼〜1=真夜中。生態変化に使用） */
  nightFrac?: number;
}
