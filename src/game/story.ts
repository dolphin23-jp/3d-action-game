/**
 * 第 1〜5 章の本格ストーリーイベント劇 ＋ 図鑑コンプリート段階報酬（Dex Milestones）。
 */
import { portraitUrl } from '../ui/hud';
import type { Game } from './game';
import type { SaveData } from './save';

export interface StoryBeat {
  speaker: string;
  portrait?: string;
  lines: string[];
}

export interface StoryEventDef {
  id: string;
  chapter: string;
  title: string;
  zone: string;
  beats: StoryBeat[];
  rewardMoney?: number;
  rewardItem?: string;
  rewardCount?: number;
  rewardLabel?: string;
}

export const STORY_EVENTS: StoryEventDef[] = [
  {
    id: 'ev_ch1_meadow',
    chapter: '第 1 章',
    title: 'ワカクサの はら・冒険の はじまり',
    zone: 'field',
    beats: [
      {
        speaker: 'ハカセ',
        portrait: 'chr_professor',
        lines: [
          'おお、いよいよ「ワカクサの はら」へ 踏み出したな！',
          '草むらに しゃがんで（Z キー／しのびボタン）気配を 消せば、野生の 背後から カプセルを 投げて 捕まえやすく なるぞ。',
        ],
      },
      {
        speaker: 'ライバル リク',
        portrait: 'chr_rival',
        lines: [
          'よっ、待ってたぜ！ 草原の 光る結晶からは クラフト素材も 採れるんだってさ。',
          'たき火の そばで 相棒と ふれあって「なかよし度」を 上げると、バトルで 奇跡を 起こしてくれるらしいぜ！ まずは 里の ホムラさんに 挑もうな！',
        ],
      },
    ],
    rewardItem: 'mat_berry',
    rewardCount: 3,
    rewardLabel: 'あまい木の実 3こ（キャンプおやつ・クラフト用）',
  },
  {
    id: 'ev_ch2_seacave',
    chapter: '第 2 章',
    title: '蒼き海底晶洞と 深海の竜',
    zone: 'sea_cave',
    beats: [
      {
        speaker: '深海調査員 アオイ',
        portrait: 'chr_sailor',
        lines: [
          'よくぞ「うみどりの かいていどうくつ」へ 来てくれた！',
          'この 洞窟の 奥には 2 つの 潮の封印クリスタルが あり、スイッチを 起動すると 紫の エネルギー障壁が 消えて 秘宝への 道が 開くんだ。',
        ],
      },
      {
        speaker: '深海調査員 アオイ',
        portrait: 'chr_sailor',
        lines: [
          '最深部には 深海の守護竜「ワダツミ」が 眠っている。水上ライドと 雷・草タイプの 連携で 挑んでくれ！',
        ],
      },
    ],
    rewardItem: 'stealth_capsule',
    rewardCount: 3,
    rewardLabel: 'しのびカプセル 3こ',
  },
  {
    id: 'ev_ch3_volcano',
    chapter: '第 3 章',
    title: '黒煙の統帥・クロガネの真意',
    zone: 'volcano',
    beats: [
      {
        speaker: 'ライバル リク',
        portrait: 'chr_rival',
        lines: [
          'あっ、きみも エンザンまで 来たか！ 西の 廃屋の 奥に 黒煙団の リーダー・クロガネが いるんだ。',
        ],
      },
      {
        speaker: '黒煙の統帥 クロガネ',
        portrait: 'chr_antagonist_boss',
        lines: [
          '……フン。まだ 幼い 旅人たちが ここまで 辿り着くとはな。',
          '力なき 者は 太古の 伝説を 前に 砕け散るのみ。本気で 天穹へ 向かう 覚悟が あるなら、私の 影と 竜を 越えてみせろ！',
        ],
      },
    ],
    rewardItem: 'good_potion',
    rewardCount: 3,
    rewardLabel: 'いいキズぐすり 3こ',
  },
  {
    id: 'ev_ch4_ruins',
    chapter: '第 4 章',
    title: 'ミハテの果て・星晶石の記憶',
    zone: 'ruins',
    beats: [
      {
        speaker: 'ハカセ',
        portrait: 'chr_professor',
        lines: [
          'ついに「こだい せいしょういせき」に 到達したか……！ 294 種の 生態を 結ぶ 最後の 秘境じゃ。',
          'ここには カケハシ・ワダツミ・アマノセキ・ホシヨミの 四伝説が 息づいて おる。',
        ],
      },
      {
        speaker: '星晶基地の ミナ',
        portrait: 'chr_keeper',
        lines: [
          'さらに 北の 祭壇の 先には、上昇気流リングが 連なる「てんくうの そらとう」が つながっています！ 飛行ライドの 準備を 整えて 挑んでくださいね！',
        ],
      },
    ],
    rewardItem: 'ultra_capsule',
    rewardCount: 3,
    rewardLabel: 'ウルトラカプセル 3こ',
  },
  {
    id: 'ev_ch5_skyspire',
    chapter: '第 5 章',
    title: '大空の頂・星龍の最終試練',
    zone: 'sky_spire',
    beats: [
      {
        speaker: '天空塔の賢者 ソラ',
        portrait: 'chr_professor',
        lines: [
          '大空を 駆ける 旅人よ、ようこそ「てんくうの そらとう」へ。',
          'いくつもの 上昇気流リングを 乗り継ぎ、頂上の 星龍 ホシリュウと 塔主 アマツに 挑む ときが 来たぞ！',
        ],
      },
      {
        speaker: '決戦の覇者 ホムラ',
        portrait: 'chr_trial_leader',
        lines: [
          'ここまで 来た おまえなら きっと 頂点を 掴める！ 相棒たちとの 絆を 信じて、全力で 駆け上がれ！',
        ],
      },
    ],
    rewardItem: 'elixir',
    rewardCount: 2,
    rewardLabel: 'まんたんのくすり 2こ',
  },
];

/** 図鑑コンプ段階報酬（ずかんタブからワンタップ受取） */
export interface DexMilestone {
  id: string;
  need: number;
  item: string;
  count: number;
  money: number;
  label: string;
}

export const DEX_MILESTONES: DexMilestone[] = [
  { id: 'dex_5', need: 5, item: 'good_capsule', count: 5, money: 1000, label: 'グッドカプセル 5こ ＋ 1000円' },
  { id: 'dex_15', need: 15, item: 'stealth_capsule', count: 5, money: 2000, label: 'しのびカプセル 5こ ＋ 2000円' },
  { id: 'dex_30', need: 30, item: 'mint_brave', count: 1, money: 3500, label: 'いじっぱりミント ＋ 3500円' },
  { id: 'dex_60', need: 60, item: 'amulet_coin', count: 1, money: 6000, label: 'おまもりこばん ＋ 6000円' },
  { id: 'dex_100', need: 100, item: 'life_orb', count: 1, money: 10000, label: 'いのちのしずく ＋ 10000円' },
  { id: 'dex_150', need: 150, item: 'shiny_charm', count: 1, money: 15000, label: 'ひかるおまもり（色違い率4倍！）＋ 15000円' },
  { id: 'dex_220', need: 220, item: 'ultra_capsule', count: 20, money: 25000, label: 'ウルトラカプセル 20こ ＋ 25000円' },
  { id: 'dex_294', need: 294, item: 'elixir', count: 20, money: 50000, label: '完全図鑑の栄冠！まんたんのくすり 20こ ＋ 50000円' },
];

export function caughtTotal(s: SaveData): number {
  return Object.values(s.dex).filter((v) => v >= 2).length;
}

export function claimDexMilestone(s: SaveData, m: DexMilestone): boolean {
  if (s.flags[`m_${m.id}`] || caughtTotal(s) < m.need) return false;
  s.flags[`m_${m.id}`] = 1;
  s.items[m.item] = (s.items[m.item] ?? 0) + m.count;
  s.money += m.money;
  return true;
}

/** ストーリーイベントを会話ダイアログで再生し、初回報酬を付与する */
export async function playStoryEvent(g: Game, ev: StoryEventDef): Promise<void> {
  const first = !g.save.flags[`story_${ev.id}`];
  g.save.flags[`story_${ev.id}`] = 1;
  for (const beat of ev.beats) {
    const pic = beat.portrait ? portraitUrl(beat.portrait) : undefined;
    await g.dlg.say(beat.speaker, beat.lines, pic);
  }
  if (first) {
    if (ev.rewardItem && ev.rewardCount) {
      g.save.items[ev.rewardItem] = (g.save.items[ev.rewardItem] ?? 0) + ev.rewardCount;
    }
    if (ev.rewardMoney) g.save.money += ev.rewardMoney;
    if (ev.rewardLabel) {
      g.sfx.caught();
      await g.dlg.say('', [`【${ev.chapter} 応援ギフト】\n「${ev.rewardLabel}」を 受け取った！`]);
    }
    g.syncBalls();
    g.persist();
  }
}
