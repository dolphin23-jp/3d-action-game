/**
 * 手ざわりを きめる 数値（すべて 仮。パイロットで 触って 決めなおす。DESIGN §4）。
 * 時間は フレーム（1 秒 = 60）。
 */
export const HZ = 60;

export const TUNE = {
  /** 体力係数 k（最大 HP に 掛ける。DESIGN §4.8） */
  hpK: 3,
  /** ヌシの HP に さらに 掛ける */
  bossHpK: 2.5,
  /** 1 ターン = 6 秒 の 換算（DESIGN §4.3） */
  turnFrames: 360,

  // 移動
  baseSpeed: 5.4, // m/秒（すばやさ ふつうの 種族）
  trainerSpeed: 6.2,
  speedMin: 0.82, speedMax: 1.2, // すばやさによる 移動の 幅
  cdRateMin: 0.87, cdRateMax: 1.15, // すばやさによる クールダウンの 進みの 幅

  // 回避
  dodgeFrames: 22,
  dodgeInvul: 12,
  dodgeDist: 4.4,
  dodgeCharges: 2,
  dodgeRegen: 150,
  justDodgeCdCut: 60,

  // 交代
  swapCd: 360,
  swapEnterFrames: 10,
  justSwapWindow: 15, // 当たりの 何フレーム前までを「ちょうど」と みなすか
  justSwapInvul: 40,
  faintSwapFrames: 50,

  // 体勢
  poiseRegenDelay: 180,
  poiseRegenPerSec: 0.14, // 最大値に 対する 割合
  breakFrames: 240,
  breakFramesBoss: 180,
  breakResistFrames: 600,
  breakResistMul: 0.5,

  // のけぞり
  staggerFrames: 16,
  staggerImmune: 50,
  staggerPoise: 10, // これ以上の 削りの 技で のけぞる

  // 能力ランク・状態
  boostFrames: 1200,
  statusThreshold: 100,
  statusFrames: 1500,
  statusResistFrames: 900,

  // 入力の 先行うけつけ
  bufferFrames: 10,

  // 急所
  critChance: 1 / 24,
  critMul: 1.5,
  stab: 1.5,

  // 探索
  aggroRadius: 10,
  leashRadius: 38,
  followDist: 2.6,
  regenOutOfBattlePerSec: 0.04,
  respawnFrames: 60 * 75,
} as const;
