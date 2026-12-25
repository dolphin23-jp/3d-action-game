/**
 * 序章〜最終章（全 10 章）の本格ストーリーイベント劇 ＋ 図鑑コンプリート段階報酬（Dex Milestones）。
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
  summary: string;
  zone: string;
  beats: StoryBeat[];
  rewardMoney?: number;
  rewardItem?: string;
  rewardCount?: number;
  rewardLabel?: string;
}

export const STORY_EVENTS: StoryEventDef[] = [
  {
    id: 'ev_prologue',
    chapter: '序章',
    title: '星晶の目覚めと 旅立ちの約束',
    summary: 'コモレビの里でハカセから相棒を託され、ライバル リクと 3 つのあかしを競う旅が始まる。',
    zone: 'town',
    beats: [
      {
        speaker: 'ハカセ',
        portrait: 'chr_professor',
        lines: [
          'おお、よい 目を して おるな！ さあ、今日から きみと 相棒の 大冒険が 始まるぞ。',
          'この 世界に 広がる 11 の 大地には、294 種の モンスターが 息づいている。各地の 遺跡や 洞窟では 今、太古の「星晶石」が 共鳴を 強めて いるのだ。',
        ],
      },
      {
        speaker: 'ライバル リク',
        portrait: 'chr_rival',
        lines: [
          'おっす！ おれも 相棒を 迎えて 旅立つ ところだぜ！',
          '「わかば・ひょうせつ・こくえん」の 3 つの あかしを 集めて、天穹の 聖堂で 勝負しようぜ！ まずは 東の 門から「ワカクサの はら」へ 競争だ！',
        ],
      },
    ],
    rewardItem: 'capsule',
    rewardCount: 5,
    rewardLabel: 'カプセル 5こ（旅立ちの応援セット）',
  },
  {
    id: 'ev_ch1_meadow',
    chapter: '第 1 章',
    title: 'ワカクサの はら・冒険の はじまり',
    summary: '若草の草原でしのび足捕獲とキャンプの絆を学び、最初の試練へ向かう。',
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
    id: 'ev_ch2_harbor',
    chapter: '第 2 章・前編',
    title: '潮風の港と 蒼海の噂',
    summary: 'シオカゼのみなとで、海の先に眠る星晶の海洞と未踏のミハテ地方の噂を聞く。',
    zone: 'harbor',
    beats: [
      {
        speaker: '船乗り カイ',
        portrait: 'chr_sailor',
        lines: [
          'ようこそ、シオカゼの みなとへ！ 潮風が 気持ち いいだろう？',
          '最近、沖の「うみどりの かいていどうくつ」から 蒼い 光が 漏れているらしい。水の上を 走れる 仲間が いれば 渡れるはずだぞ。',
        ],
      },
      {
        speaker: 'ライバル リク',
        portrait: 'chr_rival',
        lines: [
          '海の 向こうには、まだ 誰も 足を 踏み入れてない「ミハテの 秘境」が あるらしいんだ！',
          'まずは この 先の 試練と 海底洞窟を クリアして、もっと 強く ならないとな！',
        ],
      },
    ],
    rewardItem: 'good_capsule',
    rewardCount: 3,
    rewardLabel: 'グッドカプセル 3こ',
  },
  {
    id: 'ev_ch2_seacave',
    chapter: '第 2 章・後編',
    title: '蒼き海底晶洞と 深海の竜',
    summary: '海底晶洞の封印スイッチを解き、深海の守護竜ワダツミに迫る。',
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
    id: 'ev_ch3_snow',
    chapter: '第 3 章・前編',
    title: '白銀の試練と 黒煙の影',
    summary: '雪山の試練主フブキから、黒煙団を率いるクロガネが火山へ向かったと知らされる。',
    zone: 'snow',
    beats: [
      {
        speaker: '氷雪の試練主 フブキ',
        portrait: 'chr_trial_ice',
        lines: [
          '……この 厳しい 吹雪の 峠まで よく 辿り着いたわね。',
          '少し 前、「黒煙の統帥」を 名乗る 男・クロガネが 火山方面へ 過ぎ去って いったわ。彼の 目は、ただ 力を 求めるだけでは なかった……何かを 試して いるような 静かな 覚悟を 感じたの。',
        ],
      },
      {
        speaker: '氷雪の試練主 フブキ',
        portrait: 'chr_trial_ice',
        lines: [
          '雪の 天候では 格闘・岩・鋼の 技が「氷雪粉砕」コンボで 威力を 増すわ。まずは わたしの 氷の 試練、受けて みる？',
        ],
      },
    ],
    rewardItem: 'mat_crystal',
    rewardCount: 2,
    rewardLabel: 'ひかりの欠片 2こ',
  },
  {
    id: 'ev_ch3_volcano',
    chapter: '第 3 章・後編',
    title: '黒煙の統帥・クロガネの真意',
    summary: 'エンザンの火山でクロガネと対峙。太古の災厄に備える彼の覚悟が明かされる。',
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
          '星晶石の 目覚めは 恩恵だけではない。太古の 伝説が 暴走した とき、生半可な 絆では 世界は 守れん。本気で 天穹へ 向かう 覚悟が あるなら、私の 影と 竜を 越えてみせろ！',
        ],
      },
    ],
    rewardItem: 'good_potion',
    rewardCount: 3,
    rewardLabel: 'いいキズぐすり 3こ',
  },
  {
    id: 'ev_ch4_sanctum',
    chapter: '第 4 章',
    title: '天穹の聖堂・覇者の頂き',
    summary: '3 つのあかしを携えて天穹聖堂へ到達。決戦の覇者ホムラとの頂上決戦が迫る。',
    zone: 'sanctum',
    beats: [
      {
        speaker: '決戦の覇者 ホムラ',
        portrait: 'chr_trial_leader',
        lines: [
          'よく 上りきったな！ ここが 星と 水晶が 輝く「テンキュウの せいどう」だ。',
          '3 体の 伝説モンスターが 空を 守り、その 奥の コロシアムで おれが 全力で 待って いるぞ！',
        ],
      },
      {
        speaker: 'ライバル リク',
        portrait: 'chr_rival',
        lines: [
          'すげえ景色だ……！ きみの 旅が ここまで 繋いできた 絆を、ホムラさんに 見せつけて やろうぜ！',
        ],
      },
    ],
    rewardItem: 'revive',
    rewardCount: 3,
    rewardLabel: 'げんきのかけら 3こ',
  },
  {
    id: 'ev_ch5_canyon',
    chapter: '第 5 章・前編',
    title: '未踏の秘境・ミハテ渓谷',
    summary: '殿堂入りの先に広がる未踏の大地ミハテ地方へ踏み出し、さらなる強敵を追う。',
    zone: 'canyon',
    beats: [
      {
        speaker: 'ライバル リク',
        portrait: 'chr_rival',
        lines: [
          'うおっ、すっごい 砂嵐と 切り立った 崖だな……ここが 噂の「ミハテの けいこく」か！',
          'この 先には 幽玄の 古都「きりの こと」、そして 最奥に「こだい せいしょういせき」が 眠っているらしい。岩や 地面の 技で 砂塵コンボを 狙おうぜ！',
        ],
      },
      {
        speaker: 'ハカセ',
        portrait: 'chr_professor',
        lines: [
          '気をつけて 進むのだぞ！ この 秘境には 本気を 出した クロガネの 気配も 感じられる。きっと 遺跡の 真実を 確かめに 向かったのじゃろう。',
        ],
      },
    ],
    rewardItem: 'great_capsule',
    rewardCount: 4,
    rewardLabel: 'グレートカプセル 4こ',
  },
  {
    id: 'ev_ch4_ruins',
    chapter: '第 5 章・後編',
    title: 'ミハテの果て・星晶石の記憶',
    summary: '古代星晶遺跡で四伝説と星晶石の誓約が明かされ、クロガネとの真の決着へ向かう。',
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
          '石碑には「人と 仲間が 真の 絆を 示すとき、天空の 螺旋塔が 応える」と 刻まれて います。',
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
    chapter: '最終章',
    title: '大空の頂・星龍の最終試練',
    summary: '雲海を越えた天空螺旋塔の頂上で、星龍ホシリュウと塔主アマツの最終試練に挑む。',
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

/** ストーリーイベントを会話ダイアログで再生し、初回報酬を付与する（カメラもゆっくり回り込む） */
export async function playStoryEvent(g: Game, ev: StoryEventDef, replay = false): Promise<void> {
  const first = !replay && !g.save.flags[`story_${ev.id}`];
  if (!replay) g.save.flags[`story_${ev.id}`] = 1;
  const tr = g.world.trainer;
  const baseYaw = g.scene.yaw;
  const baseY = tr ? g.zone.heightAt(tr.x, tr.z) : 0;
  let active = true;
  const startT = performance.now();
  const orbit = (): void => {
    if (!active || !tr) return;
    const elapsed = (performance.now() - startT) / 1000;
    g.scene.cinematicCam = {
      x: tr.x,
      y: baseY + 1.5,
      z: tr.z,
      yaw: baseYaw + Math.sin(elapsed * 0.25) * 0.45,
      pitch: 0.24,
      dist: 7.4,
    };
    requestAnimationFrame(orbit);
  };
  if (tr && typeof requestAnimationFrame === 'function') requestAnimationFrame(orbit);
  try {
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
  } finally {
    active = false;
    g.scene.cinematicCam = null;
  }
}

