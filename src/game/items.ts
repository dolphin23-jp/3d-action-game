import type { NatureId, StatKey } from '../sim/defs';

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
  /** 努力値アイテム（stat を +delta、または reset: true） */
  ev?: { stat?: StatKey; delta?: number; reset?: boolean };
  /** 技マシン（使うと moveId を習得） */
  tm?: string;
  /** フィールド補助（bait / smoke） */
  utility?: 'bait' | 'smoke';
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
  item_bait: { id: 'item_bait', name: 'おびきエサ', desc: '近くの野生の警戒を解き、体勢を30%削って捕まえやすくする。', price: 180, icon: 'item_berry', utility: 'bait' },
  item_smoke: { id: 'item_smoke', name: 'けむりだま', desc: 'ヌシ以外の野生との戦闘から安全に離脱できる。', price: 220, icon: 'item_full_heal', utility: 'smoke' },
  potion: { id: 'potion', name: 'キズぐすり', desc: 'HP を 最大の 40% 回復する。', price: 200, icon: 'item_potion', heal: 0.4 },
  good_potion: { id: 'good_potion', name: 'いいキズぐすり', desc: 'HP を 最大の 80% 回復する。', price: 500, icon: 'item_berry', heal: 0.8, needBadge: 1 },
  elixir: { id: 'elixir', name: 'まんたんのくすり', desc: 'HP を 100% 完全に 回復する 秘薬。', price: 1400, icon: 'item_elixir', heal: 1.0, needBadge: 2 },
  revive: { id: 'revive', name: 'げんきのかけら', desc: '倒れた 仲間を、HP 半分で 起こす。', price: 800, icon: 'item_revive', heal: 0.5, revive: true },

  // ── もちもの（手持ちモンスターに 装備して バトル強化・全 12 種） ──
  power_band: { id: 'power_band', name: 'ちからのハチマキ', desc: '【もちもの】物理わざの ダメージが 1.15 倍に 上がる。', price: 3000, icon: 'badge_volcano', held: true, needBadge: 1 },
  wise_glasses: { id: 'wise_glasses', name: 'ものしりメガネ', desc: '【もちもの】特殊わざの ダメージが 1.15 倍に 上がる。', price: 3000, icon: 'badge_snow', held: true, needBadge: 1 },
  leftovers: { id: 'leftovers', name: 'たべのこし', desc: '【もちもの】戦いの あいだ、3 秒ごとに HP を 少しずつ 回復する。', price: 3600, icon: 'item_berry', held: true, needBadge: 2 },
  focus_charm: { id: 'focus_charm', name: 'きあいのまもり', desc: '【もちもの】受けるダメージを 10% 軽減し、体勢も くずれにくくなる。', price: 3200, icon: 'badge_meadow', held: true, needBadge: 2 },
  swift_feather: { id: 'swift_feather', name: 'はやてのはね', desc: '【もちもの】移動速度が 1.12 倍、技のクールダウン回復が 1.15 倍に なる。', price: 3400, icon: 'badge_sky', held: true, needBadge: 2 },
  focus_sash: { id: 'focus_sash', name: 'きあいのタスキ', desc: '【もちもの】HP 85% 以上から 倒される攻撃を 1 度だけ HP 1 で 耐えぬく。', price: 4500, icon: 'badge_harbor', held: true, needBadge: 3 },
  life_orb: { id: 'life_orb', name: 'いのちのしずく', desc: '【もちもの】全ての攻撃ダメージが 1.25 倍に なる（攻撃時 HP を 6% 消費）。', price: 5000, icon: 'item_sun_stone', held: true, needBadge: 3 },
  amulet_coin: { id: 'amulet_coin', name: 'おまもりこばん', desc: '【もちもの】バトル勝利時の 賞金と けいけんちが 1.3 倍に 増える。', price: 4800, icon: 'item_coin', held: true, needBadge: 2 },
  choice_band: { id: 'choice_band', name: 'こだわりハチマキ', desc: '【もちもの】物理技が 1.35 倍になるが、交代まで同じ技しか出せない。', price: 5200, icon: 'badge_volcano', held: true, needBadge: 3 },
  choice_specs: { id: 'choice_specs', name: 'こだわりメガネ', desc: '【もちもの】特殊技が 1.35 倍になるが、交代まで同じ技しか出せない。', price: 5200, icon: 'badge_snow', held: true, needBadge: 3 },
  assault_vest: { id: 'assault_vest', name: 'とつげきチョッキ', desc: '【もちもの】受ける特殊ダメージを 28% 軽減する重装チョッキ。', price: 4600, icon: 'badge_meadow', held: true, needBadge: 2 },
  weakness_berry: { id: 'weakness_berry', name: 'まもりのきのみ', desc: '【もちもの】戦闘中1度だけ、効果ばつぐんのダメージを 35% 軽減する。', price: 2400, icon: 'item_berry', held: true, needBadge: 1 },

  // ── 努力値栄養剤（各最大252、合計510） ──
  vit_hp: { id: 'vit_hp', name: 'たいりょくの蜜', desc: '【努力値】HP の努力値を +32 高める。', price: 1200, icon: 'item_elixir', ev: { stat: 'hp', delta: 32 }, needBadge: 1 },
  vit_atk: { id: 'vit_atk', name: 'ちからの蜜', desc: '【努力値】こうげき の努力値を +32 高める。', price: 1200, icon: 'item_elixir', ev: { stat: 'atk', delta: 32 }, needBadge: 1 },
  vit_def: { id: 'vit_def', name: 'まもりの蜜', desc: '【努力値】ぼうぎょ の努力値を +32 高める。', price: 1200, icon: 'item_elixir', ev: { stat: 'def', delta: 32 }, needBadge: 1 },
  vit_spa: { id: 'vit_spa', name: 'ちしきの蜜', desc: '【努力値】とくこう の努力値を +32 高める。', price: 1200, icon: 'item_elixir', ev: { stat: 'spa', delta: 32 }, needBadge: 1 },
  vit_spd: { id: 'vit_spd', name: 'せいしんの蜜', desc: '【努力値】とくぼう の努力値を +32 高める。', price: 1200, icon: 'item_elixir', ev: { stat: 'spd', delta: 32 }, needBadge: 1 },
  vit_spe: { id: 'vit_spe', name: 'はやさの蜜', desc: '【努力値】すばやさ の努力値を +32 高める。', price: 1200, icon: 'item_elixir', ev: { stat: 'spe', delta: 32 }, needBadge: 1 },
  vit_reset: { id: 'vit_reset', name: 'きらめきの雫', desc: '【努力値】手持ち1体の努力値をすべてリセットし育成し直せる。', price: 1500, icon: 'item_full_heal', ev: { reset: true }, needBadge: 1 },

  // ── 技マシン（全 10 種） ──
  tm_guard: { id: 'tm_guard', name: '技：まもりのたて', desc: '【技マシン】ガード技「まもりのたて」を覚えさせる。', price: 2200, icon: 'badge_meadow', tm: 'mamori_tate', needBadge: 1 },
  tm_doku_bishi: { id: 'tm_doku_bishi', name: '技：どくびし', desc: '【技マシン】設置技「どくびし」を覚えさせる。', price: 2400, icon: 'badge_harbor', tm: 'doku_bishi', needBadge: 1 },
  tm_iwa_wana: { id: 'tm_iwa_wana', name: '技：いわのわな', desc: '【技マシン】設置技「いわのわな」を覚えさせる。', price: 2400, icon: 'item_sun_stone', tm: 'iwa_wana', needBadge: 1 },
  tm_eleki_field: { id: 'tm_eleki_field', name: '技：エレキフィールド', desc: '【技マシン】陣地技「エレキフィールド」を覚えさせる。', price: 2800, icon: 'badge_sky', tm: 'eleki_field', needBadge: 2 },
  tm_grass_field: { id: 'tm_grass_field', name: '技：グラスフィールド', desc: '【技マシン】陣地技「グラスフィールド」を覚えさせる。', price: 2800, icon: 'badge_meadow', tm: 'grass_field', needBadge: 2 },
  tm_nihonbare: { id: 'tm_nihonbare', name: '技：にほんばれ', desc: '【技マシン】天候技「にほんばれ」を覚えさせる。', price: 2600, icon: 'badge_volcano', tm: 'nihonbare', needBadge: 2 },
  tm_amagoi: { id: 'tm_amagoi', name: '技：あまごい', desc: '【技マシン】天候技「あまごい」を覚えさせる。', price: 2600, icon: 'badge_harbor', tm: 'amagoi', needBadge: 2 },
  tm_kouri_ibuki: { id: 'tm_kouri_ibuki', name: '技：こおりのいぶき', desc: '【技マシン】凍結技「こおりのいぶき」を覚えさせる。', price: 3000, icon: 'badge_snow', tm: 'kouri_ibuki', needBadge: 2 },
  tm_nemuri_uta: { id: 'tm_nemuri_uta', name: '技：ねむりのうた', desc: '【技マシン】催眠技「ねむりのうた」を覚えさせる。', price: 3000, icon: 'item_crystal_shard', tm: 'nemuri_uta', needBadge: 2 },
  tm_hoshi_ryuusei: { id: 'tm_hoshi_ryuusei', name: '技：ほしりゅうせい', desc: '【技マシン】竜の奥義「ほしりゅうせい」を覚えさせる。', price: 4200, icon: 'item_crystal_shard', tm: 'hoshi_ryuusei', needBadge: 3 },
  tm_ayashii_hikari: { id: 'tm_ayashii_hikari', name: '技：あやしいひかり', desc: '【技マシン】こんらん技「あやしいひかり」を覚えさせる。', price: 2400, icon: 'item_crystal_shard', tm: 'ayashii_hikari', needBadge: 1 },
  tm_mikiri_gaeshi: { id: 'tm_mikiri_gaeshi', name: '技：みきりがえし', desc: '【技マシン】反撃ガード「みきりがえし」を覚えさせる。', price: 2600, icon: 'badge_volcano', tm: 'mikiri_gaeshi', needBadge: 1 },
  tm_teppeki_guard: { id: 'tm_teppeki_guard', name: '技：てっぺきガード', desc: '【技マシン】防御上昇ガード「てっぺきガード」を覚えさせる。', price: 2600, icon: 'badge_meadow', tm: 'teppeki_guard', needBadge: 1 },
  tm_denji_net: { id: 'tm_denji_net', name: '技：でんじネット', desc: '【技マシン】設置技「でんじネット」を覚えさせる。', price: 2400, icon: 'badge_sky', tm: 'denji_net', needBadge: 1 },
  tm_kouri_wana: { id: 'tm_kouri_wana', name: '技：こおりのわな', desc: '【技マシン】設置技「こおりのわな」を覚えさせる。', price: 2400, icon: 'badge_snow', tm: 'kouri_wana', needBadge: 1 },
  tm_mist_field: { id: 'tm_mist_field', name: '技：ミストフィールド', desc: '【技マシン】陣地技「ミストフィールド」を覚えさせる。', price: 2800, icon: 'badge_sky', tm: 'mist_field', needBadge: 2 },
  tm_psycho_field: { id: 'tm_psycho_field', name: '技：サイコフィールド', desc: '【技マシン】陣地技「サイコフィールド」を覚えさせる。', price: 2800, icon: 'item_crystal_shard', tm: 'psycho_field', needBadge: 2 },
  tm_fubuki_yobi: { id: 'tm_fubuki_yobi', name: '技：ふぶきよび', desc: '【技マシン】天候技「ふぶきよび」を覚えさせる。', price: 2600, icon: 'badge_snow', tm: 'fubuki_yobi', needBadge: 2 },
  tm_suna_okoshi: { id: 'tm_suna_okoshi', name: '技：すなおこし', desc: '【技マシン】天候技「すなおこし」を覚えさせる。', price: 2600, icon: 'item_sun_stone', tm: 'suna_okoshi', needBadge: 2 },
  tm_kiri_yobi: { id: 'tm_kiri_yobi', name: '技：きりよび', desc: '【技マシン】天候技「きりよび」を覚えさせる。', price: 2600, icon: 'badge_harbor', tm: 'kiri_yobi', needBadge: 2 },
  tm_yume_kui: { id: 'tm_yume_kui', name: '技：ゆめくいのはどう', desc: '【技マシン】吸収念波「ゆめくいのはどう」を覚えさせる。', price: 3200, icon: 'item_crystal_shard', tm: 'yume_kui', needBadge: 2 },
  tm_nemuri_gona: { id: 'tm_nemuri_gona', name: '技：ねむりごな', desc: '【技マシン】催眠技「ねむりごな」を覚えさせる。', price: 2400, icon: 'badge_meadow', tm: 'nemuri_gona', needBadge: 1 },
  tm_mou_doku: { id: 'tm_mou_doku', name: '技：もうどくしぶき', desc: '【技マシン】猛毒技「もうどくしぶき」を覚えさせる。', price: 2800, icon: 'badge_harbor', tm: 'mou_doku', needBadge: 2 },

  // ── 性格ミント（手持ちの せいかくを 変更・全 9 種） ──
  mint_brave: { id: 'mint_brave', name: 'いじっぱりミント', desc: '【ミント】せいかくを「いじっぱり（こうげき↑・とくこう↓）」に変える。', price: 2400, icon: 'item_full_heal', mint: 'ijippari', needBadge: 2 },
  mint_modest: { id: 'mint_modest', name: 'ひかえめミント', desc: '【ミント】せいかくを「ひかえめ（とくこう↑・こうげき↓）」に変える。', price: 2400, icon: 'item_full_heal', mint: 'hikaeme', needBadge: 2 },
  mint_timid: { id: 'mint_timid', name: 'おくびょうミント', desc: '【ミント】せいかくを「おくびょう（すばやさ↑・こうげき↓）」に変える。', price: 2400, icon: 'item_full_heal', mint: 'okubyou', needBadge: 2 },
  mint_bold: { id: 'mint_bold', name: 'ずぶといミント', desc: '【ミント】せいかくを「ずぶとい（ぼうぎょ↑・こうげき↓）」に変える。', price: 2400, icon: 'item_full_heal', mint: 'zubu', needBadge: 2 },
  mint_jolly: { id: 'mint_jolly', name: 'ようきミント', desc: '【ミント】せいかくを「ようき（すばやさ↑・とくこう↓）」に変える。', price: 2400, icon: 'item_full_heal', mint: 'youki', needBadge: 2 },
  mint_impish: { id: 'mint_impish', name: 'わんぱくミント', desc: '【ミント】せいかくを「わんぱく（ぼうぎょ↑・とくこう↓）」に変える。', price: 2400, icon: 'item_full_heal', mint: 'wanpaku', needBadge: 2 },
  mint_calm: { id: 'mint_calm', name: 'おだやかミント', desc: '【ミント】せいかくを「おだやか（とくぼう↑・こうげき↓）」に変える。', price: 2400, icon: 'item_full_heal', mint: 'odayaka', needBadge: 2 },
  mint_brave_atk: { id: 'mint_brave_atk', name: 'ゆうかんミント', desc: '【ミント】せいかくを「ゆうかん（こうげき↑・すばやさ↓）」に変える。', price: 2400, icon: 'item_full_heal', mint: 'yuukan', needBadge: 2 },
  mint_quiet: { id: 'mint_quiet', name: 'れいせいミント', desc: '【ミント】せいかくを「れいせい（とくこう↑・すばやさ↓）」に変える。', price: 2400, icon: 'item_full_heal', mint: 'reisei', needBadge: 2 },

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
  'item_bait', 'item_smoke',
  'potion', 'good_potion', 'elixir', 'revive',
  'power_band', 'wise_glasses', 'leftovers', 'focus_charm', 'swift_feather', 'focus_sash', 'life_orb', 'amulet_coin',
  'choice_band', 'choice_specs', 'assault_vest', 'weakness_berry',
  'vit_hp', 'vit_atk', 'vit_def', 'vit_spa', 'vit_spd', 'vit_spe', 'vit_reset',
  'tm_guard', 'tm_doku_bishi', 'tm_iwa_wana', 'tm_eleki_field', 'tm_grass_field',
  'tm_nihonbare', 'tm_amagoi', 'tm_kouri_ibuki', 'tm_nemuri_uta', 'tm_hoshi_ryuusei',
  'tm_ayashii_hikari', 'tm_mikiri_gaeshi', 'tm_teppeki_guard', 'tm_denji_net', 'tm_kouri_wana',
  'tm_mist_field', 'tm_psycho_field', 'tm_fubuki_yobi', 'tm_suna_okoshi', 'tm_kiri_yobi',
  'tm_yume_kui', 'tm_nemuri_gona', 'tm_mou_doku',
  'mint_brave', 'mint_modest', 'mint_timid', 'mint_bold', 'mint_jolly', 'mint_impish', 'mint_calm', 'mint_brave_atk', 'mint_quiet',
];
export const BALLS = ['capsule', 'good_capsule', 'great_capsule', 'ultra_capsule', 'stealth_capsule'];
export const HEALS = ['potion', 'good_potion', 'elixir'];
export const UTILITY_ITEMS = ['item_bait', 'item_smoke'];
export const HELD_ITEMS = ['power_band', 'wise_glasses', 'leftovers', 'focus_charm', 'swift_feather', 'focus_sash', 'life_orb', 'amulet_coin', 'choice_band', 'choice_specs', 'assault_vest', 'weakness_berry'];
export const VITAMINS = ['vit_hp', 'vit_atk', 'vit_def', 'vit_spa', 'vit_spd', 'vit_spe', 'vit_reset'];
export const TMS = [
  'tm_guard', 'tm_doku_bishi', 'tm_iwa_wana', 'tm_eleki_field', 'tm_grass_field',
  'tm_nihonbare', 'tm_amagoi', 'tm_kouri_ibuki', 'tm_nemuri_uta', 'tm_hoshi_ryuusei',
  'tm_ayashii_hikari', 'tm_mikiri_gaeshi', 'tm_teppeki_guard', 'tm_denji_net', 'tm_kouri_wana',
  'tm_mist_field', 'tm_psycho_field', 'tm_fubuki_yobi', 'tm_suna_okoshi', 'tm_kiri_yobi',
  'tm_yume_kui', 'tm_nemuri_gona', 'tm_mou_doku',
];
export const MINTS = ['mint_brave', 'mint_modest', 'mint_timid', 'mint_bold', 'mint_jolly', 'mint_impish', 'mint_calm', 'mint_brave_atk', 'mint_quiet'];
export const MATERIALS = ['mat_herb', 'mat_berry', 'mat_ore', 'mat_crystal', 'mat_feather', 'mat_shell'];

export const RECIPES: CraftRecipe[] = [
  { id: 'r_potion', out: 'potion', count: 2, cost: { mat_herb: 2 }, note: '序盤の回復薬を 手軽に量産' },
  { id: 'r_good_potion', out: 'good_potion', count: 2, cost: { mat_herb: 2, mat_berry: 2 }, note: 'HP 80% 回復の上位薬' },
  { id: 'r_elixir', out: 'elixir', count: 1, cost: { mat_herb: 3, mat_crystal: 2 }, note: 'HP 全回復の 秘薬' },
  { id: 'r_bait', out: 'item_bait', count: 3, cost: { mat_berry: 2 }, note: '野生の警戒を解いて捕獲率アップ' },
  { id: 'r_smoke', out: 'item_smoke', count: 2, cost: { mat_herb: 2, mat_feather: 1 }, note: '危険な戦闘から安全に離脱' },
  { id: 'r_good_cap', out: 'good_capsule', count: 3, cost: { mat_ore: 2 }, note: '1.5倍カプセルを 鉱石から生成' },
  { id: 'r_ultra_cap', out: 'ultra_capsule', count: 2, cost: { mat_ore: 3, mat_crystal: 2 }, note: '伝説級にも挑める 最上位カプセル' },
  { id: 'r_stealth_cap', out: 'stealth_capsule', count: 3, cost: { mat_feather: 2, mat_herb: 2, mat_ore: 1 }, note: '背後・草むら・しのび足で 3.8倍の隠密特化' },
  { id: 'r_vit_atk', out: 'vit_atk', count: 1, cost: { mat_berry: 2, mat_ore: 2 }, note: 'こうげき努力値 +32 の栄養剤' },
  { id: 'r_vit_spa', out: 'vit_spa', count: 1, cost: { mat_berry: 2, mat_crystal: 1 }, note: 'とくこう努力値 +32 の栄養剤' },
  { id: 'r_vit_spe', out: 'vit_spe', count: 1, cost: { mat_berry: 2, mat_feather: 2 }, note: 'すばやさ努力値 +32 の栄養剤' },
  { id: 'r_mint_brave', out: 'mint_brave', count: 1, cost: { mat_berry: 3, mat_crystal: 2 }, note: '物理アタッカー用の 性格ミント' },
  { id: 'r_mint_modest', out: 'mint_modest', count: 1, cost: { mat_berry: 3, mat_shell: 2 }, note: '特殊アタッカー用の 性格ミント' },
  { id: 'r_mint_timid', out: 'mint_timid', count: 1, cost: { mat_berry: 3, mat_feather: 2 }, note: '高速アタッカー用の 性格ミント' },
  { id: 'r_mint_jolly', out: 'mint_jolly', count: 1, cost: { mat_berry: 2, mat_feather: 3 }, note: '物理最速用の 性格ミント' },
  { id: 'r_focus_sash', out: 'focus_sash', count: 1, cost: { mat_feather: 3, mat_herb: 3, mat_shell: 2 }, note: '致命傷を HP 1 で耐える 最強タスキ' },
  { id: 'r_choice_band', out: 'choice_band', count: 1, cost: { mat_ore: 4, mat_feather: 3 }, note: '物理技1.35倍のこだわり装備' },
  { id: 'r_choice_specs', out: 'choice_specs', count: 1, cost: { mat_crystal: 4, mat_shell: 3 }, note: '特殊技1.35倍のこだわり装備' },
  { id: 'r_assault_vest', out: 'assault_vest', count: 1, cost: { mat_shell: 4, mat_ore: 3 }, note: '特殊ダメージ28%軽減の重装装備' },
  { id: 'r_life_orb', out: 'life_orb', count: 1, cost: { mat_crystal: 4, mat_ore: 3 }, note: '全ダメージ 1.25 倍の 秘宝' },
  { id: 'r_tm_hoshi', out: 'tm_hoshi_ryuusei', count: 1, cost: { mat_crystal: 4, mat_feather: 3, mat_ore: 2 }, note: '竜の奥義「ほしりゅうせい」の技マシン' },
  { id: 'r_shiny_charm', out: 'shiny_charm', count: 1, cost: { mat_crystal: 5, mat_shell: 4, mat_feather: 4, mat_ore: 4 }, note: '色違い出現率が 4 倍（1/32）に上がる 究極のおまもり！' },
];
