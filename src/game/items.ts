/** 道具データ（ショップ・バッグ・宝箱で 使用）。UI アイコン（public/textures/ui/item_*.png）と 連携 */
export interface ItemDef {
  id: string;
  name: string;
  desc: string;
  price: number;
  icon: string;
  /** カプセルなら、捕まえやすさの 倍率 */
  ball?: number;
  /** 回復なら、最大 HP に 対する 割合 */
  heal?: number;
  /** 倒れた 仲間を 起こす */
  revive?: boolean;
  /** モンスターに 持たせて バトル効果を 得る もちもの */
  held?: boolean;
  /** 店に 並ぶ 条件（あかしの 数） */
  needBadge?: number;
}

export const ITEMS: Record<string, ItemDef> = {
  capsule: { id: 'capsule', name: 'カプセル', desc: '野生の モンスターを 捕まえる。弱らせるほど、体勢を くずすほど 入りやすい。', price: 200, icon: 'item_capsule', ball: 1 },
  good_capsule: { id: 'good_capsule', name: 'グッドカプセル', desc: 'ふつうの カプセルより 1.5 倍 捕まえやすい。', price: 600, icon: 'item_super_capsule', ball: 1.5, needBadge: 1 },
  great_capsule: { id: 'great_capsule', name: 'グレートカプセル', desc: 'ふつうの カプセルより 2.2 倍 捕まえやすい 上位カプセル。', price: 1100, icon: 'item_great_capsule', ball: 2.2, needBadge: 1 },
  ultra_capsule: { id: 'ultra_capsule', name: 'ウルトラカプセル', desc: 'ふつうの カプセルより 3.2 倍 捕まえやすい。伝説級にも 挑める。', price: 2000, icon: 'item_ultra_capsule', ball: 3.2, needBadge: 2 },
  potion: { id: 'potion', name: 'キズぐすり', desc: 'HP を 最大の 40% 回復する。', price: 200, icon: 'item_potion', heal: 0.4 },
  good_potion: { id: 'good_potion', name: 'いいキズぐすり', desc: 'HP を 最大の 80% 回復する。', price: 500, icon: 'item_berry', heal: 0.8, needBadge: 1 },
  elixir: { id: 'elixir', name: 'まんたんのくすり', desc: 'HP を 100% 完全に 回復する 秘薬。', price: 1400, icon: 'item_elixir', heal: 1.0, needBadge: 2 },
  revive: { id: 'revive', name: 'げんきのかけら', desc: '倒れた 仲間を、HP 半分で 起こす。', price: 800, icon: 'item_revive', heal: 0.5, revive: true },
  // ── もちもの（手持ちモンスターに 装備して バトル強化） ──
  power_band: { id: 'power_band', name: 'ちからのハチマキ', desc: '【もちもの】物理わざの ダメージが 1.15 倍に 上がる。', price: 3000, icon: 'badge_volcano', held: true, needBadge: 1 },
  wise_glasses: { id: 'wise_glasses', name: 'ものしりメガネ', desc: '【もちもの】特殊わざの ダメージが 1.15 倍に 上がる。', price: 3000, icon: 'badge_snow', held: true, needBadge: 1 },
  leftovers: { id: 'leftovers', name: 'たべのこし', desc: '【もちもの】戦いの あいだ、3 秒ごとに HP を 少しずつ 回復する。', price: 3600, icon: 'item_berry', held: true, needBadge: 2 },
  focus_charm: { id: 'focus_charm', name: 'きあいのまもり', desc: '【もちもの】受けるダメージを 10% 軽減し、体勢も くずれにくくなる。', price: 3200, icon: 'badge_meadow', held: true, needBadge: 2 },
  swift_feather: { id: 'swift_feather', name: 'はやてのはね', desc: '【もちもの】移動速度が 1.12 倍、技のクールダウン回復が 1.15 倍に なる。', price: 3400, icon: 'badge_sky', held: true, needBadge: 2 },
};

export const SHOP = [
  'capsule', 'good_capsule', 'great_capsule', 'ultra_capsule',
  'potion', 'good_potion', 'elixir', 'revive',
  'power_band', 'wise_glasses', 'leftovers', 'focus_charm', 'swift_feather',
];
export const BALLS = ['capsule', 'good_capsule', 'great_capsule', 'ultra_capsule'];
export const HEALS = ['potion', 'good_potion', 'elixir'];
export const HELD_ITEMS = ['power_band', 'wise_glasses', 'leftovers', 'focus_charm', 'swift_feather'];
