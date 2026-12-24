import type { NatureId } from '../sim/defs';

/** 道具データ（ショップ・バッグ・宝箱・クラフトで 使用）。UI アイコン（public/textures/ui/item_*.png）と 連携 */
export interface ItemDef {
  id: string;
  name: string;
  desc: string;
  price: number;
  icon: string;
  /** カプセルなら、捕まえやすさの 倍率 */
  ball?: number;
  /** ステルス特化カプセル（背後・草むら・しのび足で 超ボーナス） */
  stealthBall?: boolean;
  /** 回復なら、最大 HP に 対する 割合 */
  heal?: number;
  /** 倒れた 仲間を 起こす */
  revive?: boolean;
  /** モンスターに 持たせて バトル効果を 得る もちもの */
  held?: boolean;
  /** クラフト素材 */
  mat?: boolean;
  /** 性格ミント（使うと 手持ちの せいかくを 変更） */
  mint?: NatureId;
  /** 大切なもの（持っているだけで 効果発動） */
  keyItem?: boolean;
  /** 店に 並ぶ 条件（あかしの 数） */
  needBadge?: number;
}

export interface CraftRecipe {
  id: string;
  out: string;
  count: number;
  cost: Record<string, number>;
  note: string;
}

export const ITEMS: Record<string, ItemDef> = {
  capsule: { id: 'capsule', name: 'カプセル', desc: '野生の モンスターを 捕まえる。弱らせるほど、体勢を くずすほど 入りやすい。', price: 200, icon: 'item_capsule', ball: 1 },
  good_capsule: { id: 'good_capsule', name: 'グッドカプセル', desc: 'ふつうの カプセルより 1.5 倍 捕まえやすい。', price: 600, icon: 'item_super_capsule', ball: 1.5, needBadge: 1 },
  great_capsule: { id: 'great_capsule', name: 'グレートカプセル', desc: 'ふつうの カプセルより 2.2 倍 捕まえやすい 上位カプセル。', price: 1100, icon: 'item_great_capsule', ball: 2.2, needBadge: 1 },
  ultra_capsule: { id: 'ultra_capsule', name: 'ウルトラカプセル', desc: 'ふつうの カプセルより 3.2 倍 捕まえやすい。伝説級にも 挑める。', price: 2000, icon: 'item_ultra_capsule', ball: 3.2, needBadge: 2 },
  stealth_capsule: { id: 'stealth_capsule', name: 'しのびカプセル', desc: '背後や 草むら・しのび足から 投げると 3.8 倍の 超ボーナスを発揮する 隠密カプセル。', price: 1400, icon: 'item_great_capsule', ball: 1.8, stealthBall: true, needBadge: 2 },
  potion: { id: 'potion', name: 'キズぐすり', desc: 'HP を 最大の 40% 回復する。', price: 200, icon: 'item_potion', heal: 0.4 },
  good_potion: { id: 'good_potion', name: 'いいキズぐすり', desc: 'HP を 最大の 80% 回復する。', price: 500, icon: 'item_berry', heal: 0.8, needBadge: 1 },
  elixir: { id: 'elixir', name: 'まんたんのくすり', desc: 'HP を 100% 完全に 回復する 秘薬。', price: 1400, icon: 'item_elixir', heal: 1.0, needBadge: 2 },
  revive: { id: 'revive', name: 'げんきのかけら', desc: '倒れた 仲間を、HP 半分で 起こす。', price: 800, icon: 'item_revive', heal: 0.5, revive: true },

  // ── もちもの（手持ちモンスターに 装備して バトル強化・全 8 種） ──
  power_band: { id: 'power_band', name: 'ちからのハチマキ', desc: '【もちもの】物理わざの ダメージが 1.15 倍に 上がる。', price: 3000, icon: 'badge_volcano', held: true, needBadge: 1 },
  wise_glasses: { id: 'wise_glasses', name: 'ものしりメガネ', desc: '【もちもの】特殊わざの ダメージが 1.15 倍に 上がる。', price: 3000, icon: 'badge_snow', held: true, needBadge: 1 },
  leftovers: { id: 'leftovers', name: 'たべのこし', desc: '【もちもの】戦いの あいだ、3 秒ごとに HP を 少しずつ 回復する。', price: 3600, icon: 'item_berry', held: true, needBadge: 2 },
  focus_charm: { id: 'focus_charm', name: 'きあいのまもり', desc: '【もちもの】受けるダメージを 10% 軽減し、体勢も くずれにくくなる。', price: 3200, icon: 'badge_meadow', held: true, needBadge: 2 },
  swift_feather: { id: 'swift_feather', name: 'はやてのはね', desc: '【もちもの】移動速度が 1.12 倍、技のクールダウン回復が 1.15 倍に なる。', price: 3400, icon: 'badge_sky', held: true, needBadge: 2 },
  focus_sash: { id: 'focus_sash', name: 'きあいのタスキ', desc: '【もちもの】HP 85% 以上から 倒される攻撃を 1 度だけ HP 1 で 耐えぬく。', price: 4500, icon: 'badge_harbor', held: true, needBadge: 3 },
  life_orb: { id: 'life_orb', name: 'いのちのしずく', desc: '【もちもの】全ての攻撃ダメージが 1.25 倍に なる（攻撃時 HP を 6% 消費）。', price: 5000, icon: 'item_sun_stone', held: true, needBadge: 3 },
  amulet_coin: { id: 'amulet_coin', name: 'おまもりこばん', desc: '【もちもの】バトル勝利時の 賞金と けいけんちが 1.3 倍に 増える。', price: 4800, icon: 'item_coin', held: true, needBadge: 2 },

  // ── 性格ミント（手持ちの せいかくを 変更） ──
  mint_brave: { id: 'mint_brave', name: 'いじっぱりミント', desc: '【ミント】手持ちの せいかくを「いじっぱり（こうげき↑・とくこう↓）」に 変える。', price: 2400, icon: 'item_full_heal', mint: 'ijippari', needBadge: 2 },
  mint_modest: { id: 'mint_modest', name: 'ひかえめミント', desc: '【ミント】手持ちの せいかくを「ひかえめ（とくこう↑・こうげき↓）」に 変える。', price: 2400, icon: 'item_full_heal', mint: 'hikaeme', needBadge: 2 },
  mint_timid: { id: 'mint_timid', name: 'おくびょうミント', desc: '【ミント】手持ちの せいかくを「おくびょう（すばやさ↑・こうげき↓）」に 変える。', price: 2400, icon: 'item_full_heal', mint: 'okubyou', needBadge: 2 },
  mint_bold: { id: 'mint_bold', name: 'ずぶといミント', desc: '【ミント】手持ちの せいかくを「ずぶとい（ぼうぎょ↑・こうげき↓）」に 変える。', price: 2400, icon: 'item_full_heal', mint: 'zubu', needBadge: 2 },

  // ── クラフト素材（フィールド採集で 獲得・全 6 種） ──
  mat_herb: { id: 'mat_herb', name: 'やくそうの葉', desc: '【素材】草原や霧の古都で採れる 薬草。回復薬や しのびカプセルの 材料。', price: 60, icon: 'item_full_heal', mat: true },
  mat_berry: { id: 'mat_berry', name: 'あまい木の実', desc: '【素材】香り豊かな木の実。上位回復薬や 性格ミントの 材料。', price: 80, icon: 'item_berry', mat: true },
  mat_ore: { id: 'mat_ore', name: 'せいれい鉱石', desc: '【素材】渓谷や火山で採れる 鉱石。上位カプセルや もちものの 材料。', price: 120, icon: 'item_sun_stone', mat: true },
  mat_crystal: { id: 'mat_crystal', name: 'ひかりの欠片', desc: '【素材】遺跡や雪山・海底洞窟で輝く結晶。秘薬・おまもりの 希少素材。', price: 200, icon: 'item_crystal_shard', mat: true },
  mat_feather: { id: 'mat_feather', name: 'かぜの羽', desc: '【素材】天空塔や渓谷に舞う 軽やかな羽。しのびカプセル・はやてのはねの 材料。', price: 150, icon: 'badge_sky', mat: true },
  mat_shell: { id: 'mat_shell', name: 'しんじゅ貝', desc: '【素材】港や海底洞窟の 美しい貝殻。タスキや ひかるおまもりの 材料。', price: 160, icon: 'badge_harbor', mat: true },

  // ── 大切なもの ──
  shiny_charm: { id: 'shiny_charm', name: 'ひかるおまもり', desc: '【大切なもの】持っているだけで 野生の ★色違いモンスターの 出現率が 4 倍（1/32）に 上がる！', price: 0, icon: 'item_sun_stone', keyItem: true },
};

export const SHOP = [
  'capsule', 'good_capsule', 'great_capsule', 'ultra_capsule', 'stealth_capsule',
  'potion', 'good_potion', 'elixir', 'revive',
  'power_band', 'wise_glasses', 'leftovers', 'focus_charm', 'swift_feather', 'focus_sash', 'life_orb', 'amulet_coin',
  'mint_brave', 'mint_modest', 'mint_timid', 'mint_bold',
];
export const BALLS = ['capsule', 'good_capsule', 'great_capsule', 'ultra_capsule', 'stealth_capsule'];
export const HEALS = ['potion', 'good_potion', 'elixir'];
export const HELD_ITEMS = ['power_band', 'wise_glasses', 'leftovers', 'focus_charm', 'swift_feather', 'focus_sash', 'life_orb', 'amulet_coin'];
export const MINTS = ['mint_brave', 'mint_modest', 'mint_timid', 'mint_bold'];
export const MATERIALS = ['mat_herb', 'mat_berry', 'mat_ore', 'mat_crystal', 'mat_feather', 'mat_shell'];

export const RECIPES: CraftRecipe[] = [
  { id: 'r_potion', out: 'potion', count: 2, cost: { mat_herb: 2 }, note: '序盤の回復薬を 手軽に量産' },
  { id: 'r_good_potion', out: 'good_potion', count: 2, cost: { mat_herb: 2, mat_berry: 2 }, note: 'HP 80% 回復の上位薬' },
  { id: 'r_elixir', out: 'elixir', count: 1, cost: { mat_herb: 3, mat_crystal: 2 }, note: 'HP 全回復の 秘薬' },
  { id: 'r_good_cap', out: 'good_capsule', count: 3, cost: { mat_ore: 2 }, note: '1.5倍カプセルを 鉱石から生成' },
  { id: 'r_ultra_cap', out: 'ultra_capsule', count: 2, cost: { mat_ore: 3, mat_crystal: 2 }, note: '伝説級にも挑める 最上位カプセル' },
  { id: 'r_stealth_cap', out: 'stealth_capsule', count: 3, cost: { mat_feather: 2, mat_herb: 2, mat_ore: 1 }, note: '背後・草むら・しのび足で 3.8倍の隠密特化' },
  { id: 'r_mint_brave', out: 'mint_brave', count: 1, cost: { mat_berry: 3, mat_crystal: 2 }, note: '物理アタッカー用の 性格ミント' },
  { id: 'r_mint_modest', out: 'mint_modest', count: 1, cost: { mat_berry: 3, mat_shell: 2 }, note: '特殊アタッカー用の 性格ミント' },
  { id: 'r_mint_timid', out: 'mint_timid', count: 1, cost: { mat_berry: 3, mat_feather: 2 }, note: '高速アタッカー用の 性格ミント' },
  { id: 'r_focus_sash', out: 'focus_sash', count: 1, cost: { mat_feather: 3, mat_herb: 3, mat_shell: 2 }, note: '致命傷を HP 1 で耐える 最強タスキ' },
  { id: 'r_life_orb', out: 'life_orb', count: 1, cost: { mat_crystal: 4, mat_ore: 3 }, note: '全ダメージ 1.25 倍の 秘宝' },
  { id: 'r_shiny_charm', out: 'shiny_charm', count: 1, cost: { mat_crystal: 5, mat_shell: 4, mat_feather: 4, mat_ore: 4 }, note: '色違い出現率が 4 倍（1/32）に上がる 究極のおまもり！' },
];
