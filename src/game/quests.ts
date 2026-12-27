/**
 * サブクエスト・ミッション（22 種）。
 * セーブデータから 進行度を 自動で 計算し、達成済みの 報酬を メニューから 受け取れる。
 */
import { SPECIES } from '../sim/defs';
import type { SaveData } from './save';

export interface QuestProgress {
  cur: number;
  max: number;
  done: boolean;
}

export interface QuestReward {
  money?: number;
  item?: string;
  count?: number;
  label: string;
}

export interface QuestDef {
  id: string;
  title: string;
  desc: string;
  check: (s: SaveData) => QuestProgress;
  reward: QuestReward;
}

const caughtCount = (s: SaveData): number => Object.values(s.dex).filter((v) => v >= 2).length;
const badgeCount = (s: SaveData): number =>
  ['badge_wakaba', 'badge_hyousetsu', 'badge_kokuen'].filter((k) => !!s.flags[k]).length;

export const QUESTS: QuestDef[] = [
  {
    id: 'q_catch3',
    title: 'はじめての 仲間集め',
    desc: 'モンスターを 3 種類 捕まえよう。',
    check: (s) => { const c = Math.min(3, caughtCount(s)); return { cur: c, max: 3, done: c >= 3 }; },
    reward: { item: 'good_capsule', count: 3, money: 500, label: 'グッドカプセル 3こ ＋ 500円' },
  },
  {
    id: 'q_ride_friend',
    title: '大地を 駆ける 相棒',
    desc: '乗れる モンスター（全 125 種対応）を 1 種類 捕まえよう。',
    check: (s) => {
      const ok = Object.values(SPECIES).some((sp) => sp.ride && (s.dex[sp.id] ?? 0) >= 2) ? 1 : 0;
      return { cur: ok, max: 1, done: ok >= 1 };
    },
    reward: { item: 'good_potion', count: 3, money: 800, label: 'いいキズぐすり 3こ ＋ 800円' },
  },
  {
    id: 'q_badge1',
    title: 'わかばの 試練を 突破せよ',
    desc: 'コモレビの さと の試練の館で ホムラに 勝ち「わかばの あかし」を得よう。',
    check: (s) => { const c = s.flags.badge_wakaba ? 1 : 0; return { cur: c, max: 1, done: c >= 1 }; },
    reward: { item: 'great_capsule', count: 3, money: 1000, label: 'グレートカプセル 3こ ＋ 1000円' },
  },
  {
    id: 'q_catch12',
    title: 'ずかん研究の 協力者',
    desc: 'モンスターを 12 種類 捕まえよう。',
    check: (s) => { const c = Math.min(12, caughtCount(s)); return { cur: c, max: 12, done: c >= 12 }; },
    reward: { item: 'great_capsule', count: 5, money: 1500, label: 'グレートカプセル 5こ ＋ 1500円' },
  },
  {
    id: 'q_world_tour',
    title: '5 つの 大地を 巡る 旅人',
    desc: '里・草原・港砂漠・雪山・温泉火山の 5 ゾーンに 到達しよう。',
    check: (s) => {
      const zs = ['town', 'field', 'harbor', 'snow', 'volcano'];
      const c = zs.filter((z) => z === 'town' || !!s.flags[`visited_${z}`]).length;
      return { cur: c, max: 5, done: c >= 5 };
    },
    reward: { item: 'revive', count: 3, money: 2000, label: 'げんきのかけら 3こ ＋ 2000円' },
  },
  {
    id: 'q_switches',
    title: '古代クリスタルの 封印解除',
    desc: '各地の クリスタルスイッチを 1 つ以上 起動しよう。',
    check: (s) => {
      const keys = ['sw_snow_gate', 'sw_sanctum_gate', 'sw_canyon_gate', 'sw_mist_gate', 'sw_ruins_gate', 'sw_sea_cave_gate_1', 'sw_sea_cave_gate_2', 'sw_sky_spire_gate_1', 'sw_sky_spire_gate_2'];
      const c = keys.filter((k) => !!s.flags[k]).length;
      return { cur: Math.min(1, c), max: 1, done: c >= 1 };
    },
    reward: { item: 'ultra_capsule', count: 3, money: 2000, label: 'ウルトラカプセル 3こ ＋ 2000円' },
  },
  {
    id: 'q_badges_all',
    title: '三つの あかしを 継ぐ者',
    desc: 'わかば・ひょうせつ・こくえん、3 つの あかしを すべて 集めよう。',
    check: (s) => { const c = badgeCount(s); return { cur: c, max: 3, done: c >= 3 }; },
    reward: { item: 'elixir', count: 3, money: 3000, label: 'まんたんのくすり 3こ ＋ 3000円' },
  },
  {
    id: 'q_catch30',
    title: '熟練の モンスター博士',
    desc: 'モンスターを 30 種類 捕まえよう。',
    check: (s) => { const c = Math.min(30, caughtCount(s)); return { cur: c, max: 30, done: c >= 30 }; },
    reward: { item: 'ultra_capsule', count: 5, money: 4000, label: 'ウルトラカプセル 5こ ＋ 4000円' },
  },
  {
    id: 'q_legend_any',
    title: '伝説との 絆',
    desc: 'ウンリュウ・アマカケル・カガミモリの うち 1 体以上を 仲間に しよう。',
    check: (s) => {
      const c = ['unryu', 'amakakeru', 'kagamimori'].filter((id) => (s.dex[id] ?? 0) >= 2).length;
      return { cur: Math.min(1, c), max: 1, done: c >= 1 };
    },
    reward: { item: 'elixir', count: 4, money: 5000, label: 'まんたんのくすり 4こ ＋ 5000円' },
  },
  {
    id: 'q_colosseum',
    title: '天空コロシアム 制覇',
    desc: '決戦の覇者 ホムラ撃破後に 解放される「コロシアム 5 連戦」を 制覇しよう。',
    check: (s) => { const c = s.flags.colosseum_clear ? 1 : 0; return { cur: c, max: 1, done: c >= 1 }; },
    reward: { item: 'ultra_capsule', count: 10, money: 10000, label: 'ウルトラカプセル 10こ ＋ 10000円' },
  },
  // ── フェーズ 2 拡張クエスト（ミハテ・294 種図鑑） ──
  {
    id: 'q_mihate_tour',
    title: 'ミハテ新天地の 踏破者',
    desc: 'ミハテの けいこく・きりの こと・こだい せいしょういせきの 3 ゾーンに 到達しよう。',
    check: (s) => {
      const zs = ['canyon', 'mist', 'ruins'];
      const c = zs.filter((z) => !!s.flags[`visited_${z}`]).length;
      return { cur: c, max: 3, done: c >= 3 };
    },
    reward: { item: 'leftovers', count: 1, money: 4000, label: 'たべのこし ＋ 4000円' },
  },
  {
    id: 'q_catch60',
    title: '図鑑 60 種の 開拓者',
    desc: 'モンスターを 60 種類 捕まえよう。',
    check: (s) => { const c = Math.min(60, caughtCount(s)); return { cur: c, max: 60, done: c >= 60 }; },
    reward: { item: 'power_band', count: 1, money: 5000, label: 'ちからのハチマキ ＋ 5000円' },
  },
  {
    id: 'q_catch120',
    title: '294 種図鑑の 大博士',
    desc: 'モンスターを 120 種類 捕まえよう。',
    check: (s) => { const c = Math.min(120, caughtCount(s)); return { cur: c, max: 120, done: c >= 120 }; },
    reward: { item: 'swift_feather', count: 1, money: 12000, label: 'はやてのはね ＋ 12000円' },
  },
  {
    id: 'q_phase2_legends',
    title: '太古と ミハテの 覇者',
    desc: 'ツチノミヤ・クラゲノ・カケハシ・ワダツミ・アマノセキ・ホシヨミの いずれかを 捕まえよう。',
    check: (s) => {
      const ids = ['tsuchinomiya', 'kurageno', 'kakehashi', 'wadatsumi', 'amanoseki', 'hoshiyomi'];
      const c = ids.some((id) => (s.dex[id] ?? 0) >= 2) ? 1 : 0;
      return { cur: c, max: 1, done: c >= 1 };
    },
    reward: { item: 'ultra_capsule', count: 10, money: 15000, label: 'ウルトラカプセル 10こ ＋ 15000円' },
  },
  // ── フェーズ 3 大拡張クエスト（新ダンジョン・採集クラフト） ──
  {
    id: 'q_dungeons',
    title: '深海と 天空の 踏破者',
    desc: '新ダンジョン「うみどりの かいていどうくつ」「てんくうの そらとう」の 2 箇所へ 到達しよう。',
    check: (s) => {
      const c = ['sea_cave', 'sky_spire'].filter((z) => !!s.flags[`visited_${z}`]).length;
      return { cur: c, max: 2, done: c >= 2 };
    },
    reward: { item: 'focus_sash', count: 1, money: 8000, label: 'きあいのタスキ ＋ 8000円' },
  },
  {
    id: 'q_crafter',
    title: 'フィールド クラフト職人',
    desc: '各地の 光るポイントで 素材を 採集し、クラフトで 道具を 1 回以上 作成しよう。',
    check: (s) => {
      const c = Math.min(1, s.flags.craft_count ?? 0);
      return { cur: c, max: 1, done: c >= 1 };
    },
    reward: { item: 'stealth_capsule', count: 5, money: 3000, label: 'しのびカプセル 5こ ＋ 3000円' },
  },
  // ── 最終完成拡張クエスト（絆・レース・再戦・天空頂・色違い） ──
  {
    id: 'q_bond_3',
    title: '心通う パートナー',
    desc: '手持ち・預かり所の 仲間 1 匹の なかよし度を 50 以上に 上げよう（キャンプや勝利で上昇）。',
    check: (s) => {
      const best = Math.max(0, ...s.party.map((m) => m.bond ?? 0), ...s.box.map((m) => m.bond ?? 0));
      return { cur: Math.min(50, best), max: 50, done: best >= 50 };
    },
    reward: { item: 'mat_berry', count: 5, money: 1500, label: 'あまい木の実 5こ ＋ 1500円' },
  },
  {
    id: 'q_bond_5',
    title: 'かけがえのない 絆',
    desc: '手持ち・預かり所の 仲間 1 匹の なかよし度を 85 以上に 上げよう。',
    check: (s) => {
      const best = Math.max(0, ...s.party.map((m) => m.bond ?? 0), ...s.box.map((m) => m.bond ?? 0));
      return { cur: Math.min(85, best), max: 85, done: best >= 85 };
    },
    reward: { item: 'leftovers', count: 1, money: 4000, label: 'たべのこし ＋ 4000円' },
  },
  {
    id: 'q_race_1',
    title: '疾風の ライドレーサー',
    desc: 'ライドチャレンジ（リングくぐり）を 1 コース以上 クリアしよう。',
    check: (s) => {
      const c = ['race_meadow', 'race_ocean', 'race_sky'].some((id) => !!s.flags[`race_clear_${id}`] || (s.flags[`race_best_${id}`] ?? 0) > 0) ? 1 : 0;
      return { cur: c, max: 1, done: c >= 1 };
    },
    reward: { item: 'swift_feather', count: 1, money: 2500, label: 'はやてのはね ＋ 2500円' },
  },
  {
    id: 'q_ruins_kurogane',
    title: '星晶遺跡の 決着',
    desc: 'こだい せいしょういせき で 本気の「星晶の統帥 クロガネ」に 勝利しよう。',
    check: (s) => { const c = s.flags.npc_ruins_kurogane_rematch ? 1 : 0; return { cur: c, max: 1, done: c >= 1 }; },
    reward: { item: 'life_orb', count: 1, money: 6000, label: 'いのちのしずく ＋ 6000円' },
  },
  {
    id: 'q_sky_amatsu',
    title: '天空螺旋塔の 制覇者',
    desc: 'てんくうの そらとう の頂上で「天空塔主 アマツ」に 勝利しよう。',
    check: (s) => { const c = s.flags.npc_sky_spire_master ? 1 : 0; return { cur: c, max: 1, done: c >= 1 }; },
    reward: { item: 'ultra_capsule', count: 8, money: 12000, label: 'ウルトラカプセル 8こ ＋ 12000円' },
  },
  {
    id: 'q_shiny_1',
    title: '奇跡の 輝き',
    desc: '★色違いモンスターを 1 匹以上 見つけよう（捕獲または発見）。',
    check: (s) => {
      const foundFlag = Object.keys(s.flags).some((k) => k.startsWith('shiny_') && s.flags[k]);
      const foundMon = [...s.party, ...s.box].some((m) => !!m.shiny);
      const c = foundFlag || foundMon ? 1 : 0;
      return { cur: c, max: 1, done: c >= 1 };
    },
    reward: { item: 'elixir', count: 5, money: 8000, label: 'まんたんのくすり 5こ ＋ 8000円' },
  },
];

export function isClaimed(s: SaveData, q: QuestDef): boolean {
  return !!s.flags[`q_claimed_${q.id}`];
}

export function claimableCount(s: SaveData): number {
  let n = 0;
  for (const q of QUESTS) if (!isClaimed(s, q) && q.check(s).done) n++;
  return n;
}

export const countClaimableQuests = claimableCount;

export function claimQuest(s: SaveData, q: QuestDef): boolean {
  if (isClaimed(s, q) || !q.check(s).done) return false;
  s.flags[`q_claimed_${q.id}`] = 1;
  if (q.reward.money) s.money += q.reward.money;
  if (q.reward.item && q.reward.count) s.items[q.reward.item] = (s.items[q.reward.item] ?? 0) + q.reward.count;
  return true;
}

const gimmickCount = (s: SaveData): number =>
  Math.max(s.stats?.gimmicksSolved ?? 0, Object.keys(s.flags).filter((k) => k.startsWith('gimmick_') && s.flags[k]).length);

/** 大規模拡張チャレンジクエスト（16 種。基本 QUESTS 22 種は維持） */
export const EXTRA_QUESTS: QuestDef[] = [
  {
    id: 'qx_rogue_3',
    title: '遺跡 3F 突破',
    desc: '星晶ローグライク遺跡で 3F のヌシを倒して到達しよう。',
    check: (s) => { const c = Math.min(3, s.rogueBestFloor ?? 0); return { cur: c, max: 3, done: c >= 3 }; },
    reward: { item: 'good_potion', count: 3, money: 2000, label: 'いいキズぐすり 3こ ＋ 2000円' },
  },
  {
    id: 'qx_rogue_9',
    title: '遺跡 9F 深層制覇',
    desc: '星晶ローグライク遺跡で 9F に到達しよう。',
    check: (s) => { const c = Math.min(9, s.rogueBestFloor ?? 0); return { cur: c, max: 9, done: c >= 9 }; },
    reward: { item: 'elixir', count: 3, money: 8000, label: 'まんたんのくすり 3こ ＋ 8000円' },
  },
  {
    id: 'qx_arena_1',
    title: 'アリーナ初勝利',
    desc: 'AI アリーナで 1 回以上 勝利しよう。',
    check: (s) => { const c = Math.min(1, s.stats?.arenaWins ?? 0); return { cur: c, max: 1, done: c >= 1 }; },
    reward: { item: 'great_capsule', count: 3, money: 1500, label: 'グレートカプセル 3こ ＋ 1500円' },
  },
  {
    id: 'qx_arena_5',
    title: 'アリーナの常連',
    desc: 'AI アリーナで 5 回 勝利しよう。',
    check: (s) => { const c = Math.min(5, s.stats?.arenaWins ?? 0); return { cur: c, max: 5, done: c >= 5 }; },
    reward: { item: 'life_orb', count: 1, money: 5000, label: 'いのちのしずく ＋ 5000円' },
  },
  {
    id: 'qx_arena_1200',
    title: 'レート 1200 達成',
    desc: 'AI アリーナのレートを 1200 以上に しよう。',
    check: (s) => { const r = Math.min(1200, s.arenaRating ?? 1000); return { cur: r, max: 1200, done: r >= 1200 }; },
    reward: { item: 'choice_band', count: 1, money: 7000, label: 'こだわりハチマキ ＋ 7000円' },
  },
  {
    id: 'qx_ranch_1',
    title: 'はじめての 牧場収穫',
    desc: '星晶牧場で 放牧中の 仲間から 1 回 素材を 回収しよう。',
    check: (s) => { const c = Math.min(1, s.stats?.ranchCollects ?? 0); return { cur: c, max: 1, done: c >= 1 }; },
    reward: { item: 'mat_berry', count: 5, money: 1200, label: 'あまい木の実 5こ ＋ 1200円' },
  },
  {
    id: 'qx_ranch_5',
    title: '実り豊かな 牧場主',
    desc: '星晶牧場で 累計 5 回 素材を 回収しよう。',
    check: (s) => { const c = Math.min(5, s.stats?.ranchCollects ?? 0); return { cur: c, max: 5, done: c >= 5 }; },
    reward: { item: 'leftovers', count: 1, money: 4000, label: 'たべのこし ＋ 4000円' },
  },
  {
    id: 'qx_gimmick_1',
    title: '属性仕掛けの 解き手',
    desc: '各地の 属性ギミックを 1 つ 解こう。',
    check: (s) => { const c = Math.min(1, gimmickCount(s)); return { cur: c, max: 1, done: c >= 1 }; },
    reward: { item: 'good_capsule', count: 3, money: 1200, label: 'グッドカプセル 3こ ＋ 1200円' },
  },
  {
    id: 'qx_gimmick_6',
    title: '遺跡の 謎解き達人',
    desc: '各地の 属性ギミックを 6 つ 解こう。',
    check: (s) => { const c = Math.min(6, gimmickCount(s)); return { cur: c, max: 6, done: c >= 6 }; },
    reward: { item: 'ultra_capsule', count: 4, money: 4000, label: 'ウルトラカプセル 4こ ＋ 4000円' },
  },
  {
    id: 'qx_gimmick_12',
    title: '全ギミック 制覇',
    desc: '各地の 属性ギミックを 12 個 解こう。',
    check: (s) => { const c = Math.min(12, gimmickCount(s)); return { cur: c, max: 12, done: c >= 12 }; },
    reward: { item: 'focus_sash', count: 1, money: 9000, label: 'きあいのタスキ ＋ 9000円' },
  },
  {
    id: 'qx_photo_1',
    title: '思い出の 一枚',
    desc: 'フォトモードで 写真を 1 枚 撮影しよう。',
    check: (s) => { const c = Math.min(1, Math.max(s.stats?.photosTaken ?? 0, Object.keys(s.photos ?? {}).length)); return { cur: c, max: 1, done: c >= 1 }; },
    reward: { item: 'great_capsule', count: 2, money: 1000, label: 'グレートカプセル 2こ ＋ 1000円' },
  },
  {
    id: 'qx_cover_1',
    title: '図鑑カメラマン',
    desc: '撮影した 写真を 図鑑の カスタム表紙に 設定しよう。',
    check: (s) => { const c = Math.min(1, Object.keys(s.photos ?? {}).length); return { cur: c, max: 1, done: c >= 1 }; },
    reward: { item: 'stealth_capsule', count: 3, money: 2200, label: 'しのびカプセル 3こ ＋ 2200円' },
  },
  {
    id: 'qx_outbreak_1',
    title: '星晶異変の 鎮静者',
    desc: '星晶異変（大量発生）の 群れとの 戦いに 1 回 勝利しよう。',
    check: (s) => { const c = Math.min(1, s.stats?.outbreakWins ?? 0); return { cur: c, max: 1, done: c >= 1 }; },
    reward: { item: 'ultra_capsule', count: 4, money: 4500, label: 'ウルトラカプセル 4こ ＋ 4500円' },
  },
  {
    id: 'qx_part_break',
    title: '部位破壊の 狩人',
    desc: 'ヌシ・ボスの 部位破壊を 1 回 以上 達成しよう。',
    check: (s) => { const c = Math.min(1, s.stats?.partBreaks ?? 0); return { cur: c, max: 1, done: c >= 1 }; },
    reward: { item: 'power_band', count: 1, money: 3500, label: 'ちからのハチマキ ＋ 3500円' },
  },
  {
    id: 'qx_link_burst',
    title: '共鳴の 閃光',
    desc: '星晶リンクバーストを 3 回 発動しよう。',
    check: (s) => { const c = Math.min(3, s.stats?.linkBursts ?? 0); return { cur: c, max: 3, done: c >= 3 }; },
    reward: { item: 'wise_glasses', count: 1, money: 3000, label: 'ものしりメガネ ＋ 3000円' },
  },
  {
    id: 'qx_just_guard',
    title: '鋼の 反射神経',
    desc: 'ジャストガードを 5 回 成功させよう。',
    check: (s) => { const c = Math.min(5, s.stats?.justGuards ?? 0); return { cur: c, max: 5, done: c >= 5 }; },
    reward: { item: 'assault_vest', count: 1, money: 3500, label: 'とつげきチョッキ ＋ 3500円' },
  },
];

export function claimableExtraCount(s: SaveData): number {
  let n = 0;
  for (const q of EXTRA_QUESTS) if (!isClaimed(s, q) && q.check(s).done) n++;
  return n;
}

export function totalClaimableCount(s: SaveData): number {
  return claimableCount(s) + claimableExtraCount(s);
}

