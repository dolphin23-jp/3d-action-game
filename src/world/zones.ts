/**
 * ゾーンの 定義（P1 の 縦切り：町 1・フィールド 1）。名前は 仮。
 * - コモレビの さと：研究所・回復所・店・試練の 館
 * - ワカクサの はら：512m 四方。北に 里への 門、まんなかに たき火、西に 池、東に 岩山、南東の くぼ地に ヌシ
 */
import type { PlacedDef, ZoneDef } from './zone';

/** 最初に 選ぶ 3 匹 */
export const STARTERS = ['ponha', 'hokuchi', 'pachahashi'] as const;
export const STARTER_LEVEL = 5;

const lamp = (x: number, z: number): PlacedDef => ({ model: 'prop_streetlamp', x, z, r: 0.25 });
const bed = (x: number, z: number, rot = 0): PlacedDef => ({ model: 'prop_flowerbed', x, z, rot, r: 0.9, s: 0.8 });
const deco = (model: string, x: number, z: number, rot = 0, s = 1): PlacedDef => ({ model, x, z, rot, s });

export const ZONE_TOWN: ZoneDef = {
  id: 'town',
  name: 'コモレビの さと',
  kind: 'town',
  seed: 20261223,
  size: 256,
  relief: 0.3,
  rim: 40,
  woods: 1.25,
  start: { x: 128, z: 104 },
  home: { x: 106, z: 116 },
  bgm: 'town',
  basins: [{ x: 176, z: 84, r: 17, depth: 11 }],
  hills: [{ x: 76, z: 176, r: 34, h: 5 }],
  flats: [{ x: 128, z: 128, r: 44 }, { x: 196, z: 128, r: 12 }],
  paths: [
    [[128, 98], [128, 158]],
    [[104, 128], [150, 128], [180, 128], [212, 128]],
    [[104, 116], [116, 122], [128, 128]],
    [[150, 112], [140, 120], [128, 128]],
  ],
  buildings: [
    { model: 'bld_lab', x: 128, z: 91, rot: 0, w: 6.4, d: 5.4, s: 1.2 },
    { model: 'bld_heal_center', x: 98, z: 116, rot: 90, w: 6.6, d: 5.8, s: 1.2 },
    { model: 'bld_shop', x: 158, z: 112, rot: 270, w: 6.4, d: 5.8, s: 1.2 },
    { model: 'bld_trial_hall', x: 128, z: 167, rot: 180, w: 8.4, d: 6.6, s: 1.25 },
    { model: 'bld_house_a', x: 100, z: 147, rot: 90, w: 5.8, d: 5.4, s: 1.15 },
    { model: 'bld_house_a', x: 157, z: 148, rot: 270, w: 5.8, d: 5.4, s: 1.15 },
    { model: 'bld_house_a', x: 104, z: 90, rot: 0, w: 5.8, d: 5.4, s: 1.15 },
    { model: 'bld_house_a', x: 153, z: 89, rot: 0, w: 5.8, d: 5.4, s: 1.15 },
    { model: 'bld_tower', x: 166, z: 170, rot: 180, w: 4.4, d: 4.4, s: 1.2 },
    { model: 'bld_shrine', x: 90, z: 172, rot: 90, w: 7.2, d: 6.0, s: 1.1 },
  ],
  placed: [
    { model: 'prop_fountain', x: 128, z: 128, r: 2.1, s: 1.15 },
    lamp(119, 119), lamp(137, 119), lamp(119, 137), lamp(137, 137), lamp(176, 124.5), lamp(176, 131.5), lamp(128, 152),
    { model: 'prop_bench', x: 128, z: 121.6, rot: 180, r: 0.8 }, { model: 'prop_bench', x: 128, z: 134.4, r: 0.8 },
    { model: 'prop_bench', x: 121.6, z: 128, rot: 270, r: 0.8 }, { model: 'prop_bench', x: 134.4, z: 128, rot: 90, r: 0.8 },
    bed(121, 95.5), bed(135, 95.5), bed(103, 110, 90), bed(103, 122, 90), bed(152.5, 106, 90), bed(152.5, 118.5, 90),
    bed(119.5, 160.5), bed(136.5, 160.5),
    { model: 'prop_stall', x: 146, z: 104, rot: 200, r: 1.5 },
    { model: 'prop_crate', x: 149.5, z: 101.5, r: 0.55 }, { model: 'prop_crate', x: 150.4, z: 102.9, rot: 30, r: 0.55, s: 0.8 },
    { model: 'prop_well', x: 112, z: 152, r: 1.1 },
    { model: 'prop_mailbox', x: 104.5, z: 143, r: 0.3 }, { model: 'prop_mailbox', x: 152.5, z: 144, r: 0.3 },
    { model: 'prop_mailbox', x: 108.5, z: 94.5, r: 0.3 },
    { model: 'prop_signboard', x: 196, z: 123.6, rot: 0, r: 0.35 },
    { model: 'prop_signboard', x: 132.6, z: 97.2, rot: 0, r: 0.35 },
    { model: 'bld_ruin_gate', x: 208, z: 128, rot: 90 },
    { model: 'prop_log', x: 168, z: 96, rot: 40, r: 0.7 }, { model: 'prop_stump', x: 164, z: 99, r: 0.5 },
    deco('prop_boat_wood', 171, 88, 60), deco('prop_reed', 166, 90), deco('prop_reed', 184, 96, 0, 1.2), deco('prop_reed', 169, 74),
    deco('prop_lilypad', 176, 82), deco('prop_lilypad', 180, 87, 80, 1.3), deco('prop_lilypad', 173, 86, 20, 0.8),
    deco('prop_bush', 110, 104), deco('prop_bush', 146, 96, 0, 1.2), deco('prop_bush', 114, 160), deco('prop_bush', 144, 158, 0, 1.3),
    deco('prop_bush', 92, 132, 0, 1.2), deco('prop_bush', 164, 132), deco('prop_bush', 186, 120, 0, 1.3), deco('prop_bush', 188, 136),
    deco('prop_flower_red', 124, 110), deco('prop_flower_white', 131, 112), deco('prop_flower_red', 113, 131), deco('prop_flower_white', 111, 126),
    deco('prop_flower_red', 142, 136), deco('prop_flower_white', 146, 131), deco('prop_flower_red', 133, 146), deco('prop_flower_white', 122, 148),
    deco('prop_flower_red', 170, 122), deco('prop_flower_white', 182, 134), deco('prop_mushroom', 86, 150), deco('prop_mushroom', 172, 156),
  ],
  fences: [
    [[190, 121], [204, 121]], [[190, 135], [204, 135]],
    [[88, 100], [88, 136]],
    [[112, 178], [146, 178]],
  ],
  exits: [{ x: 210, z: 128, r: 3.2, to: 'field', tx: 244, tz: 102, label: 'ワカクサの はら' }],
  people: [
    {
      key: 'prof', name: 'ハカセ', model: 'chr_shopkeeper', tint: 0xdfe8ff, x: 128, z: 97.2, face: 0, role: 'prof',
      lines: ['おお、来たか。', 'この 里の 外には、たくさんの モンスターが 暮らして いる。', 'いっしょに 歩く 相棒を、1 匹 えらんで おくれ。'],
      after: ['相棒とは うまく やって いるかね。', '野の モンスターは、弱らせてから カプセルを 投げると 捕まえやすい。', '体勢を くずした ときは、とくに 入りやすいぞ。'],
    },
    {
      key: 'box', name: 'じょしゅ', model: 'chr_healer', tint: 0xcfe4ff, x: 134.5, z: 98.2, face: 0, role: 'box',
      lines: ['あずかりじょ です。手持ちに 入りきらない モンスターを あずかります。'],
    },
    {
      key: 'heal', name: 'いやしの ひと', model: 'chr_healer', x: 103.6, z: 116, face: 90, role: 'heal',
      lines: ['おつかれさま。モンスターを 元気に しますね。'],
    },
    {
      key: 'shop', name: 'みせの ひと', model: 'chr_shopkeeper', x: 152.4, z: 112, face: 270, role: 'shop',
      lines: ['いらっしゃい。なにに する？'],
    },
    {
      key: 'v1', name: 'さとの こども', model: 'chr_trainer_boy', tint: 0xffe2c8, x: 117, z: 133.5, face: 60, role: 'talk',
      lines: ['相手の 技が 当たる ちょうど その ときに 仲間を 替えると、', 'タイプで 受けて はね返せるんだ。「ジャスト交代」って いうんだよ。'],
    },
    {
      key: 'v2', name: 'たびの ひと', model: 'chr_player', tint: 0xc8d8c0, x: 141, z: 139, face: 300, role: 'talk',
      lines: ['はらの まんなかに たき火が ある。', 'そばで 休めば、倒れた 仲間も 元気に なる。', '南東の くぼ地には、とても 大きな ヌシが いるらしい。'],
    },
    {
      key: 'v3', name: 'ものしり', model: 'chr_shopkeeper', tint: 0xe6d0b0, x: 184, z: 124.4, face: 200, role: 'talk',
      lines: ['この 先は ワカクサの はら。', '里の 試練に いどむ なら、手持ちを レベル 14 くらいまで 育てて おくと いい。'],
    },
  ],
  herds: [],
  npcs: [
    {
      key: 'leader', name: '試練の主 ホムラ', model: 'chr_trial_leader', role: 'leader', x: 128, z: 160.2, face: 180, aiLevel: 3, auto: false, prize: 1500,
      party: [{ species: 'tsumujidori', level: 13 }, { species: 'dontsuku', level: 14 }, { species: 'urinbo', level: 15 }],
      lines: ['よく 来た。ここは 里の 試練の 館。', 'おれに 勝てば、「わかばの あかし」を わたそう。', '手かげんは しない。いくぞ！'],
      after: ['いい 勝負だった。その あかしは、きみの 力の しるしだ。', 'はらの ヌシにも、いまの きみ なら いどめる はずだ。'],
    },
  ],
};

export const ZONE_FIELD: ZoneDef = {
  id: 'field',
  name: 'ワカクサの はら',
  kind: 'field',
  seed: 20261222,
  size: 512,
  camp: { x: 256, z: 270 },
  start: { x: 244, z: 102 },
  bgm: 'route1',
  basins: [
    { x: 168, z: 248, r: 50, depth: 26 },
    { x: 402, z: 332, r: 40, depth: 3 },
  ],
  hills: [
    { x: 384, z: 186, r: 78, h: 17 },
    { x: 150, z: 392, r: 60, h: 9 },
  ],
  flats: [
    { x: 256, z: 270, r: 14 },
    { x: 402, z: 332, r: 20 },
    { x: 214, z: 302, r: 7 },
    { x: 244, z: 98, r: 10 },
  ],
  paths: [
    [[256, 270], [276, 250], [296, 236], [330, 224], [356, 216]],
    [[256, 270], [236, 288], [214, 302], [200, 286], [196, 268]],
    [[256, 270], [286, 290], [326, 310], [366, 322], [402, 332]],
    [[256, 270], [254, 236], [250, 200], [248, 178], [246, 150], [244, 120], [244, 90]],
  ],
  placed: [
    { model: 'bld_ruin_gate', x: 244, z: 90, rot: 0 },
    { model: 'prop_signboard', x: 247.6, z: 106, rot: 180, r: 0.35 },
    { model: 'prop_tent', x: 262, z: 265, rot: 230, r: 1.6 },
    { model: 'prop_log', x: 253, z: 273.5, rot: 80, r: 0.7 }, { model: 'prop_log', x: 259.4, z: 272.6, rot: 130, r: 0.7 },
    { model: 'prop_crate', x: 264.5, z: 269.5, r: 0.55 }, { model: 'prop_lantern', x: 258.5, z: 266.5, r: 0.2 },
    { model: 'prop_signboard', x: 250, z: 262, rot: 0, r: 0.35 },
    { model: 'prop_ruin_pillar', x: 392, z: 318, r: 0.7 }, { model: 'prop_ruin_pillar', x: 414, z: 322, rot: 30, r: 0.7 },
    { model: 'prop_ruin_pillar', x: 388, z: 340, rot: 70, r: 0.7 }, { model: 'prop_ruin_pillar', x: 416, z: 344, rot: 10, r: 0.7 },
    { model: 'prop_bridge_wood', x: 200, z: 277, rot: 20 },
    { model: 'prop_pier_post', x: 194, z: 262, r: 0.25 }, { model: 'prop_boat_wood', x: 189, z: 258, rot: 110 },
    { model: 'prop_reed', x: 199, z: 256 }, { model: 'prop_reed', x: 186, z: 270, s: 1.2 }, { model: 'prop_reed', x: 204, z: 248 },
    { model: 'prop_lilypad', x: 180, z: 250 }, { model: 'prop_lilypad', x: 172, z: 258, s: 1.3 }, { model: 'prop_lilypad', x: 160, z: 242, s: 0.9 },
    { model: 'prop_stump', x: 238, z: 136, r: 0.5 }, { model: 'prop_log', x: 251, z: 160, rot: 20, r: 0.7 },
    { model: 'prop_mushroom', x: 236, z: 170 }, { model: 'prop_mushroom', x: 270, z: 300, s: 1.3 }, { model: 'prop_mushroom', x: 152, z: 380 },
    { model: 'prop_crystal_cluster', x: 380, z: 176, r: 0.8 }, { model: 'prop_crystal_cluster', x: 394, z: 200, rot: 60, r: 0.8, s: 1.3 },
  ],
  exits: [{ x: 244, z: 91.5, r: 3, to: 'town', tx: 203, tz: 128, label: 'コモレビの さと' }],
  herds: [
    // 門の 近く（はじめの 相手）
    { species: 'kororin', level: 2, count: 2, x: 232, z: 132, behavior: 'docile' },
    { species: 'watabo', level: 3, count: 2, x: 262, z: 150, behavior: 'docile' },
    { species: 'urinbo', level: 3, count: 2, x: 230, z: 176, behavior: 'territorial' },
    { species: 'chikari', level: 4, count: 2, x: 262, z: 198, behavior: 'territorial' },
    { species: 'kororin', level: 4, count: 3, x: 214, z: 206, behavior: 'docile' },
    // たき火の まわり
    { species: 'kororin', level: 6, count: 3, x: 296, z: 236, behavior: 'territorial' },
    { species: 'kanoko', level: 6, count: 3, x: 326, z: 300, behavior: 'docile' },
    { species: 'numapyon', level: 7, count: 2, x: 198, z: 262, behavior: 'territorial' },
    { species: 'tsumujidori', level: 7, count: 2, x: 232, z: 240, behavior: 'territorial' },
    { species: 'watabo', level: 6, count: 3, x: 272, z: 290, behavior: 'docile' },
    // 東の 岩山
    { species: 'pokapii', level: 10, count: 2, x: 352, z: 214, behavior: 'territorial' },
    { species: 'jariko', level: 10, count: 2, x: 366, z: 226, behavior: 'docile' },
    { species: 'dontsuku', level: 9, count: 2, x: 322, z: 196, behavior: 'territorial' },
    { species: 'runemask', level: 14, count: 1, x: 386, z: 186, behavior: 'docile' },
    // 南西の 丘
    { species: 'kamakko', level: 9, count: 2, x: 196, z: 340, behavior: 'territorial' },
    { species: 'urinbo', level: 9, count: 3, x: 158, z: 384, behavior: 'territorial' },
    { species: 'kanoko', level: 11, count: 2, x: 140, z: 404, behavior: 'docile' },
    // ヌシ
    { species: 'moushishi', level: 20, count: 1, x: 402, z: 332, behavior: 'territorial', boss: true, moves: ['kiba_age', 'moushin', 'daichi_unari', 'jinari_dama'] },
  ],
  npcs: [
    {
      key: 't1', name: 'たんパンの タケル', model: 'chr_trainer_boy', x: 249, z: 180, face: 0, aiLevel: 1, prize: 240,
      party: [{ species: 'kororin', level: 4 }, { species: 'kamakko', level: 5 }],
      lines: ['目が 合ったな！ 勝負だ！'], after: ['つよいな……。たき火は この 道の 先だよ。'],
    },
    {
      key: 't2', name: 'つりびとの ゲン', model: 'chr_trainer_boy', tint: 0xbfd4ff, x: 214, z: 302, face: 40, aiLevel: 2, prize: 480,
      party: [{ species: 'numapyon', level: 8 }, { species: 'chikari', level: 8 }],
      lines: ['池の ぬしを ねらって いたんだが……。きみと やる ほうが おもしろそうだ。'], after: ['水の 相手には、くさか でんきが 効くぞ。'],
    },
    {
      key: 't3', name: 'やまおとこの ダイゴ', model: 'chr_trainer_boy', tint: 0xffd0a8, x: 332, z: 224, face: 250, aiLevel: 2, prize: 720,
      party: [{ species: 'jariko', level: 11 }, { species: 'pokapii', level: 11 }, { species: 'dontsuku', level: 12 }],
      lines: ['この 先は 岩山だ。通りたければ、おれを 倒して いけ！'], after: ['まいった。くぼ地の ヌシは、体勢を くずさないと 手に 負えんぞ。'],
    },
  ],
};

export const ZONES: Record<string, ZoneDef> = { town: ZONE_TOWN, field: ZONE_FIELD };

/** 画面なしの 計測と テストで 使う、きまった 手持ち */
export const TEST_PARTY = [
  { species: 'bakedanu', level: 20 },
  { species: 'hiitachi', level: 20 },
  { species: 'namihashi', level: 20 },
];
