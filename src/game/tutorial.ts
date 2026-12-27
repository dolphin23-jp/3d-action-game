/**
 * 対話型チュートリアル里程標（全 5 件）。
 * 実戦アクションの初達成時に短いヒントと少額報酬を与え、save.tutorials に永続化する。
 */
import type { SaveData } from './save';

export interface TutorialTipDef {
  id: 'first_battle' | 'just_dodge' | 'just_swap' | 'just_guard' | 'elem_combo';
  title: string;
  body: string;
  rewardMoney: number;
  rewardItem?: string;
  rewardCount?: number;
}

export const TUTORIAL_TIPS: TutorialTipDef[] = [
  {
    id: 'first_battle',
    title: 'はじめての戦闘！',
    body: '敵の攻撃は予兆を見て回避（K）またはガード（長押し）、4つの技は距離で使い分けよう！',
    rewardMoney: 300,
    rewardItem: 'capsule',
    rewardCount: 2,
  },
  {
    id: 'just_dodge',
    title: 'ジャスト回避！',
    body: '赤い予兆に合わせて回避するとスローモーション発動＆気力回復！攻守逆転のチャンスだ！',
    rewardMoney: 400,
    rewardItem: 'potion',
    rewardCount: 2,
  },
  {
    id: 'just_swap',
    title: 'ジャスト交代！',
    body: '交代の瞬間に追撃を決めると交代ボーナス発生！属性相性の良い仲間を次々つなげよう。',
    rewardMoney: 400,
    rewardItem: 'good_potion',
    rewardCount: 1,
  },
  {
    id: 'just_guard',
    title: 'ジャストガード！',
    body: '命中直前のガードでダメージ大幅軽減＆敵の体勢を大きく削れる！マゼンタの予兆は回避推奨。',
    rewardMoney: 500,
    rewardItem: 'good_capsule',
    rewardCount: 2,
  },
  {
    id: 'elem_combo',
    title: '属性コンボ発生！',
    body: 'やけど×みず＝蒸発、まひ×ほのお＝過負荷など、状態異常と属性の連携で超火力が出せる！',
    rewardMoney: 600,
    rewardItem: 'great_capsule',
    rewardCount: 1,
  },
];

/** 未達成なら里程標を達成し報酬を付与して定義を返す（既達成なら null） */
export function triggerTutorial(save: SaveData, id: TutorialTipDef['id']): TutorialTipDef | null {
  const def = TUTORIAL_TIPS.find((t) => t.id === id);
  if (!def) return null;
  save.tutorials ??= {};
  if (save.tutorials[id]) return null;
  save.tutorials[id] = true;
  save.money += def.rewardMoney;
  if (def.rewardItem && def.rewardCount) {
    save.items[def.rewardItem] = (save.items[def.rewardItem] ?? 0) + def.rewardCount;
  }
  return def;
}
