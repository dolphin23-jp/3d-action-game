/** 道具（P1 の 縦切りで 使う 分）。名前は 前作と 同じ */
export interface ItemDef {
  id: string;
  name: string;
  desc: string;
  price: number;
  /** カプセルなら、捕まえやすさの 倍率 */
  ball?: number;
  /** 回復なら、最大 HP に 対する 割合 */
  heal?: number;
  /** 倒れた 仲間を 起こす */
  revive?: boolean;
  /** 店に 並ぶ 条件（あかしの 数） */
  needBadge?: number;
}

export const ITEMS: Record<string, ItemDef> = {
  capsule: { id: 'capsule', name: 'カプセル', desc: '野生の モンスターを 捕まえる。弱らせるほど、体勢を くずすほど 入りやすい。', price: 200, ball: 1 },
  good_capsule: { id: 'good_capsule', name: 'グッドカプセル', desc: 'ふつうの カプセルより 1.5 倍 捕まえやすい。', price: 600, ball: 1.5, needBadge: 1 },
  potion: { id: 'potion', name: 'キズぐすり', desc: 'HP を 最大の 40% 回復する。', price: 200, heal: 0.4 },
  good_potion: { id: 'good_potion', name: 'いいキズぐすり', desc: 'HP を 最大の 80% 回復する。', price: 500, heal: 0.8, needBadge: 1 },
  revive: { id: 'revive', name: 'げんきのかけら', desc: '倒れた 仲間を、HP 半分で 起こす。', price: 800, heal: 0.5, revive: true },
};

export const SHOP = ['capsule', 'good_capsule', 'potion', 'good_potion', 'revive'];
export const BALLS = ['capsule', 'good_capsule'];
