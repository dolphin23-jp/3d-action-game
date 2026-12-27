/**
 * 9 つの バイオーム・ゾーン定義。全 294 種の モンスターと 全 13 人の キャラクターを 冒険世界に 配置。
 * - town    : コモレビの さと（研究所・回復所・店・試練の館・ワープストーン）
 * - field   : ワカクサの はら（Lv 2〜20・ヌシ モウシシ・各地への 玄関口）
 * - harbor  : シオカゼの みなと・さばく（Lv 14〜28・港市場・古代ピラミッド・ヌシ オボロムシャ）
 * - snow    : ギンセツの とうげ・ちくりん（Lv 22〜36・試練の主 フブキ・ヌシ ギンセツ）
 * - volcano : エンザンと ゆのさと（Lv 30〜44・温泉旅館・黒煙団ボス クロガネ・ヌシ エンザン）
 * - sanctum : テンキュウの せいどう（Lv 40〜55・3 大でんせつ ウンリュウ／アマカケル／カガミモリ）
 * - canyon  : ミハテの けいこく（Lv 24〜42・赤土の渓谷・ミハテ地方の玄関口・ヌシ ツチノミヤ）
 * - mist    : きりの こと（Lv 34〜50・幽玄の霧古都・ヌシ クラゲノ／ノロシガミ）
 * - ruins   : こだい せいしょういせき（Lv 44〜62・天空晶石遺跡・カケハシ／ワダツミ／アマノセキ／ホシヨミ）
 */
import type { PlacedDef, ZoneDef } from './zone';
import { PHASE2_HERDS } from './phase2_herds';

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
  biome: 'meadow',
  weather: 'sunny',
  levelRange: [1, 15],
  desc: '旅立ちの里。研究所・回復所・道具屋・わかばの試練の館がある。',
  seed: 20261223,
  size: 256,
  relief: 0.3,
  rim: 40,
  woods: 1.25,
  start: { x: 128, z: 104 },
  home: { x: 106, z: 116 },
  warpStone: { x: 138, z: 128 },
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
    { model: 'prop_bench', x: 121.6, z: 128, rot: 270, r: 0.8 },
    bed(121, 95.5), bed(135, 95.5), bed(103, 110, 90), bed(103, 122, 90), bed(152.5, 106, 90), bed(152.5, 118.5, 90),
    bed(119.5, 160.5), bed(136.5, 160.5),
    { model: 'prop_stall', x: 146, z: 104, rot: 200, r: 1.5 },
    { model: 'prop_crate', x: 149.5, z: 101.5, r: 0.55 }, { model: 'prop_crate', x: 150.4, z: 102.9, rot: 30, r: 0.55, s: 0.8 },
    { model: 'prop_well', x: 112, z: 152, r: 1.1 },
    { model: 'prop_mailbox', x: 104.5, z: 143, r: 0.3 }, { model: 'prop_mailbox', x: 152.5, z: 144, r: 0.3 },
    { model: 'prop_mailbox', x: 108.5, z: 94.5, r: 0.3 },
    { model: 'prop_signpost_town', x: 196, z: 123.6, rot: 0, r: 0.35 },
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
  treasures: [
    { key: 'town_chest_1', x: 96, z: 162, item: 'capsule', count: 5, label: 'カプセル 5こ' },
  ],
  exits: [{ x: 210, z: 128, r: 3.2, to: 'field', tx: 244, tz: 102, label: 'ワカクサの はら' }],
  people: [
    {
      key: 'prof', name: 'ハカセ', model: 'chr_professor', x: 128, z: 97.2, face: 0, role: 'prof',
      lines: ['おお、来たか。', 'この 里の 外には、11 の 大地に 294 種の モンスターが 暮らして いる。', 'いっしょに 歩く 相棒を、1 匹 えらんで おくれ。'],
      after: ['相棒とは うまく やって いるかね。', '野の モンスターは、弱らせて 体勢を くずしてから カプセルを 投げると 捕まえやすいぞ。', '広場の ワープストーンや メニューの「ちず」で、行った 場所へ ひとっ飛び できる。'],
    },
    {
      key: 'box', name: 'あずかり係 ミナ', model: 'chr_keeper', x: 134.5, z: 98.2, face: 0, role: 'box',
      lines: ['あずかりじょ です。手持ちに 入りきらない モンスターを あずかります。'],
    },
    {
      key: 'heal', name: 'いやしの ひと', model: 'chr_healer', x: 103.6, z: 116, face: 90, role: 'heal',
      lines: ['おつかれさま。モンスターを 元気に しますね。'],
    },
    {
      key: 'shop', name: 'みせの ひと', model: 'chr_shopkeeper', x: 152.4, z: 112, face: 270, role: 'shop',
      lines: ['いらっしゃい。あかしが 増えると、すごい カプセルも 並ぶよ！'],
    },
    {
      key: 'v1', name: 'さとの こども', model: 'chr_trainer_boy', x: 117, z: 133.5, face: 60, role: 'talk',
      lines: ['相手の 技が 当たる ちょうど その ときに 仲間を 替えると、', 'タイプで 受けて はね返せるんだ。「ジャスト交代」って いうんだよ。'],
    },
    {
      key: 'v2', name: 'たびの ひと', model: 'chr_sailor', x: 141, z: 139, face: 300, role: 'talk',
      lines: ['ワカクサの はらから、東は シオカゼの みなと、西は ギンセツの とうげ、南は エンザンの 温泉郷へ つながって いるぞ。', '3 つの あかしを 集めて、テンキュウの せいどうを 目指せ！'],
    },
    {
      key: 'v3', name: 'ものしり', model: 'chr_hiker', x: 184, z: 124.4, face: 200, role: 'talk',
      lines: ['この 先は ワカクサの はら。', 'カノコや ツムジドリ、ナミハシなどの 乗れる モンスターが 手持ちに いると、背中に 乗って 陸も 水上も 大空も 駆けられるぞ！'],
    },
  ],
  herds: [],
  npcs: [
    {
      key: 'leader', name: '試練の主 ホムラ', model: 'chr_trial_leader', role: 'leader', x: 128, z: 160.2, face: 180, aiLevel: 3, auto: false, prize: 1500,
      badge: 'badge_wakaba', badgeName: 'わかばの あかし',
      party: [{ species: 'tsumujidori', level: 13 }, { species: 'dontsuku', level: 14 }, { species: 'urinbo', level: 15 }],
      lines: ['よく 来た。ここは 里の 試練の 館。', 'おれに 勝てば、「わかばの あかし」を わたそう。', '手かげんは しない。いくぞ！'],
      after: ['いい 勝負だった。その あかしは、きみの 力の しるしだ。', 'はらの 東の みなと、西の ゆきやまにも いどんで みろ！'],
    },
    {
      key: 'rival_town', name: 'ライバル リク', model: 'chr_rival', role: 'trainer', x: 144, z: 124, face: 260, aiLevel: 2, auto: false, prize: 600,
      party: [{ species: 'chunpi', level: 7 }, { species: 'kororin', level: 8 }],
      lines: ['おっ、もう 相棒を もらったのか！', 'オレも 旅に 出る ところなんだ。腕だめしに 勝負しようぜ！'],
      after: ['くそっ、やるな！ シオカゼの みなとで もっと 強くなって 待ってるからな！'],
    },
  ],
};

export const ZONE_FIELD: ZoneDef = {
  id: 'field',
  name: 'ワカクサの はら',
  kind: 'field',
  biome: 'meadow',
  weather: 'sunny',
  levelRange: [2, 20],
  desc: '緑豊かな草原。北に里、東に港・砂漠、西に雪山、南に温泉火山へ通じる要所。',
  seed: 20261222,
  size: 512,
  camp: { x: 256, z: 270 },
  start: { x: 244, z: 102 },
  warpStone: { x: 252, z: 264 },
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
    { x: 422, z: 242, r: 10 },
    { x: 96, z: 262, r: 10 },
    { x: 256, z: 424, r: 10 },
  ],
  paths: [
    [[256, 270], [276, 250], [296, 236], [330, 224], [356, 216], [392, 232], [422, 242]],
    [[256, 270], [236, 288], [214, 302], [200, 286], [196, 268]],
    [[256, 270], [286, 290], [326, 310], [366, 322], [402, 332]],
    [[256, 270], [254, 236], [250, 200], [248, 178], [246, 150], [244, 120], [244, 90]],
    [[214, 302], [170, 310], [126, 290], [96, 262]],
    [[256, 270], [256, 325], [256, 378], [256, 424]],
  ],
  placed: [
    { model: 'bld_ruin_gate', x: 244, z: 90, rot: 0 },
    { model: 'bld_camp_gate', x: 424, z: 242, rot: 90 },
    { model: 'prop_torii', x: 94, z: 262, rot: 90 },
    { model: 'bld_ruin_gate', x: 256, z: 426, rot: 0 },
    { model: 'prop_signboard', x: 247.6, z: 106, rot: 180, r: 0.35 },
    { model: 'prop_tent', x: 262, z: 265, rot: 230, r: 1.6 },
    { model: 'prop_camp_flag', x: 265, z: 262, rot: 0, r: 0.3 },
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
  treasures: [
    { key: 'field_chest_1', x: 282, z: 230, item: 'potion', count: 3, label: 'キズぐすり 3こ' },
    { key: 'field_chest_2', x: 374, z: 192, model: 'prop_treasure_crystal', item: 'good_capsule', count: 3, money: 500, label: 'グッドカプセル 3こと 500円' },
  ],
  springs: [{ x: 204, z: 298 }],
  jumpPads: [
    { x: 278, z: 258, tx: 340, tz: 222 },
    { x: 212, z: 294, tx: 146, tz: 286 },
  ],
  thermals: [
    { x: 266, z: 236, boostAlt: 14, label: '草原の上昇気流' },
    { x: 356, z: 272, boostAlt: 16, label: '丘の上昇気流' },
  ],
  exits: [
    { x: 244, z: 91.5, r: 3, to: 'town', tx: 203, tz: 128, label: 'コモレビの さと' },
    { x: 422, z: 242, r: 3.4, to: 'harbor', tx: 76, tz: 192, label: 'シオカゼの みなと・さばく' },
    { x: 96, z: 262, r: 3.4, to: 'snow', tx: 308, tz: 192, label: 'ギンセツの とうげ' },
    { x: 256, z: 424, r: 3.4, to: 'volcano', tx: 192, tz: 76, label: 'エンザンと ゆのさと' },
  ],
  herds: [
    // 門の 近く（はじめの 相手）
    { species: 'kororin', level: 2, count: 2, x: 232, z: 132, behavior: 'docile' },
    { species: 'chunpi', level: 3, count: 2, x: 258, z: 130, behavior: 'docile' },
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
    ...PHASE2_HERDS.field,
  ],
  npcs: [
    {
      key: 't1', name: 'たんパンの タケル', model: 'chr_trainer_boy', x: 249, z: 180, face: 0, aiLevel: 1, prize: 240,
      party: [{ species: 'kororin', level: 4 }, { species: 'kamakko', level: 5 }],
      lines: ['目が 合ったな！ 勝負だ！'], after: ['つよいな……。たき火は この 道の 先だよ。'],
    },
    {
      key: 't2', name: 'つりびとの ゲン', model: 'chr_fisher', x: 214, z: 302, face: 40, aiLevel: 2, prize: 480,
      party: [{ species: 'numapyon', level: 8 }, { species: 'chikari', level: 8 }],
      lines: ['池の ぬしを ねらって いたんだが……。きみと やる ほうが おもしろそうだ。'], after: ['水の 相手には、くさか でんきが 効くぞ。'],
    },
    {
      key: 't3', name: 'やまおとこの ダイゴ', model: 'chr_hiker', x: 332, z: 224, face: 250, aiLevel: 2, prize: 720,
      party: [{ species: 'jariko', level: 11 }, { species: 'pokapii', level: 11 }, { species: 'dontsuku', level: 12 }],
      lines: ['この 先は 岩山だ。通りたければ、おれを 倒して いけ！'], after: ['まいった。くぼ地の ヌシは、体勢を くずさないと 手に 負えんぞ。'],
    },
  ],
};

export const ZONE_HARBOR: ZoneDef = {
  id: 'harbor',
  name: 'シオカゼの みなと・さばく',
  kind: 'field',
  biome: 'harbor',
  weather: 'sandstorm',
  levelRange: [14, 28],
  desc: '潮風の吹く港市場と古代ピラミッドが眠る砂漠。進化形モンスターが多く生息。',
  seed: 20261224,
  size: 384,
  relief: 0.65,
  rim: 42,
  woods: 0.75,
  camp: { x: 192, z: 192 },
  start: { x: 76, z: 192 },
  warpStone: { x: 184, z: 186 },
  bgm: 'port',
  basins: [
    { x: 120, z: 108, r: 36, depth: 18 },
    { x: 276, z: 288, r: 30, depth: 14 },
  ],
  hills: [
    { x: 288, z: 110, r: 52, h: 12 },
  ],
  flats: [
    { x: 74, z: 192, r: 16 },
    { x: 192, z: 192, r: 28 },
    { x: 296, z: 192, r: 24 },
    { x: 192, z: 296, r: 22 },
  ],
  paths: [
    [[66, 192], [130, 192], [192, 192], [252, 192], [296, 192]],
    [[192, 192], [192, 140], [160, 120]],
    [[192, 192], [192, 246], [192, 304]],
  ],
  buildings: [
    { model: 'bld_harbor', x: 166, z: 170, rot: 0, w: 7.4, d: 6.2, s: 1.15 },
    { model: 'bld_port_market', x: 214, z: 170, rot: 0, w: 7.0, d: 5.8, s: 1.15 },
    { model: 'bld_lighthouse', x: 152, z: 128, rot: 90, w: 4.6, d: 4.6, s: 1.2 },
    { model: 'bld_inn_desert', x: 214, z: 214, rot: 180, w: 7.0, d: 5.8, s: 1.15 },
    { model: 'bld_ancient_pyramid', x: 296, z: 164, rot: 0, w: 10.5, d: 10.5, s: 1.2 },
  ],
  placed: [
    { model: 'prop_anchor', x: 156, z: 176, r: 0.7 },
    { model: 'prop_barrel_stack', x: 174, z: 176, r: 0.8 },
    { model: 'prop_fishing_rod_rack', x: 158, z: 140, r: 0.6 },
    { model: 'prop_wooden_cart', x: 204, z: 178, rot: 30, r: 1.1 },
    { model: 'prop_coral_cluster', x: 136, z: 124, s: 1.2 },
    { model: 'prop_nushi_nest', x: 296, z: 192, s: 1.3 },
    { model: 'prop_surf_board', x: 142, z: 134, rot: 45 },
  ],
  treasures: [
    { key: 'harbor_chest_1', x: 158, z: 118, item: 'great_capsule', count: 3, label: 'グレートカプセル 3こ' },
    { key: 'harbor_chest_2', x: 308, z: 178, model: 'prop_treasure_crystal', item: 'good_potion', count: 3, money: 1000, label: 'いいキズぐすり 3こと 1000円' },
  ],
  springs: [{ x: 256, z: 274 }],
  jumpPads: [
    { x: 220, z: 196, tx: 274, tz: 192 },
  ],
  thermals: [
    { x: 184, z: 148, boostAlt: 15, label: '海風の上昇気流' },
    { x: 264, z: 168, boostAlt: 16, label: '砂丘の上昇気流' },
  ],
  exits: [
    { x: 66, z: 192, r: 3.4, to: 'field', tx: 412, tz: 242, label: 'ワカクサの はら' },
    { x: 192, z: 304, r: 3.4, to: 'canyon', tx: 256, tz: 92, label: 'ミハテの けいこく' },
    { x: 192, z: 86, r: 3.6, to: 'sea_cave', tx: 192, tz: 302, label: 'うみどりの かいていどうくつ' },
  ],
  people: [
    {
      key: 'harbor_sailor', name: '船乗り カイ', model: 'chr_sailor', x: 174, z: 184, face: 20, role: 'talk',
      lines: ['ようこそ シオカゼの みなとへ！', '東の 古代ピラミッドには オボロムシャの ヌシ、南の 道からは 新天地「ミハテの けいこく」へ 渡れるぜ。'],
    },
    {
      key: 'harbor_shop', name: '港の しょうにん', model: 'chr_shopkeeper', x: 214, z: 179, face: 0, role: 'shop',
      lines: ['潮風マーケットへ ようこそ！ 旅の じゅんびを していきな。'],
    },
    {
      key: 'harbor_heal', name: '砂漠宿の いやし手', model: 'chr_healer', x: 214, z: 206, face: 180, role: 'heal',
      lines: ['砂漠の 旅で 疲れたでしょう？ みんなの 体力を 回復しますね。'],
    },
  ],
  herds: [
    { species: 'birikura', level: 14, count: 2, x: 112, z: 162, behavior: 'territorial' },
    { species: 'samidare', level: 18, count: 2, x: 146, z: 150, behavior: 'docile' },
    { species: 'dengasa', level: 22, count: 2, x: 104, z: 236, behavior: 'territorial' },
    { species: 'sumougaeru', level: 22, count: 1, x: 146, z: 266, behavior: 'territorial' },
    { species: 'kiraseki', level: 18, count: 2, x: 248, z: 152, behavior: 'docile' },
    { species: 'kintsugi', level: 21, count: 2, x: 264, z: 236, behavior: 'docile' },
    { species: 'nebukuro', level: 20, count: 2, x: 192, z: 278, behavior: 'docile' },
    { species: 'watagumo', level: 18, count: 2, x: 120, z: 282, behavior: 'docile' },
    { species: 'hikarimai', level: 22, count: 2, x: 234, z: 298, behavior: 'territorial' },
    { species: 'kamakenpou', level: 24, count: 1, x: 288, z: 244, behavior: 'territorial' },
    { species: 'bakedanu', level: 19, count: 1, x: 108, z: 140, behavior: 'docile' },
    { species: 'hiitachi', level: 19, count: 1, x: 246, z: 120, behavior: 'territorial' },
    { species: 'namihashi', level: 19, count: 1, x: 162, z: 242, behavior: 'docile' },
    // ヌシ
    { species: 'oboromusha', level: 28, count: 1, x: 296, z: 192, behavior: 'territorial', boss: true, moves: ['reikon_giri', 'chonchon_geri', 'yami_uchi', 'oshidashi'] },
    ...PHASE2_HERDS.harbor,
  ],
  npcs: [
    {
      key: 'harbor_fisher', name: '大物釣りの マサ', model: 'chr_fisher', x: 144, z: 190, face: 270, aiLevel: 2, prize: 1100,
      party: [{ species: 'samidare', level: 18 }, { species: 'dengasa', level: 20 }],
      lines: ['海の モンスターは 手ごわいぞ！ 腕を 見せてみな！'],
      after: ['おみごと！ 東の ピラミッドの 奥に ヌシが いるぞ。'],
    },
    {
      key: 'rival_harbor', name: 'ライバル リク', model: 'chr_rival', x: 248, z: 192, face: 270, aiLevel: 3, prize: 1600,
      party: [{ species: 'tsumujidori', level: 20 }, { species: 'kiraseki', level: 21 }, { species: 'hiitachi', level: 22 }],
      lines: ['待ってたぜ！ みなとで 鍛えた オレの チーム、受けきれるかな！'],
      after: ['また 負けたか……！ 次は エンザンの 火山で 勝負だ！'],
    },
  ],
};

export const ZONE_SNOW: ZoneDef = {
  id: 'snow',
  name: 'ギンセツの とうげ・ちくりん',
  kind: 'field',
  biome: 'snow',
  weather: 'snow',
  levelRange: [22, 36],
  desc: '白銀の雪山と静かな竹林の茶屋。氷の試練の主フブキと伝説のヌシ・ギンセツが待つ。',
  seed: 20261225,
  size: 384,
  relief: 0.72,
  rim: 42,
  woods: 0.9,
  camp: { x: 192, z: 192 },
  start: { x: 308, z: 192 },
  warpStone: { x: 198, z: 184 },
  bgm: 'snow',
  basins: [
    { x: 118, z: 266, r: 30, depth: 14 },
  ],
  hills: [
    { x: 280, z: 116, r: 44, h: 11 },
    { x: 116, z: 116, r: 44, h: 11 },
  ],
  flats: [
    { x: 312, z: 192, r: 16 },
    { x: 192, z: 192, r: 28 },
    { x: 192, z: 74, r: 16 },
    { x: 96, z: 192, r: 22 },
    { x: 192, z: 292, r: 20 },
  ],
  paths: [
    [[318, 192], [250, 192], [192, 192], [140, 192], [96, 192]],
    [[192, 192], [192, 130], [192, 66]],
    [[192, 192], [192, 244], [192, 292]],
  ],
  buildings: [
    { model: 'bld_hut_snow', x: 170, z: 172, rot: 0, w: 6.4, d: 5.6, s: 1.15 },
    { model: 'bld_bamboo_teahouse', x: 214, z: 172, rot: 0, w: 7.0, d: 5.8, s: 1.15 },
    { model: 'bld_research_outpost', x: 216, z: 212, rot: 180, w: 6.8, d: 5.8, s: 1.15 },
    { model: 'bld_dojo', x: 192, z: 306, rot: 180, w: 8.4, d: 6.8, s: 1.2 },
  ],
  placed: [
    { model: 'prop_torii', x: 192, z: 74, rot: 0 },
    { model: 'prop_snowman', x: 180, z: 180, r: 0.6 },
    { model: 'prop_paper_lantern_row', x: 204, z: 180, rot: 90 },
    { model: 'prop_lantern_stone', x: 182, z: 288, r: 0.4 },
    { model: 'prop_lantern_stone', x: 202, z: 288, r: 0.4 },
    { model: 'prop_bamboo_grove', x: 228, z: 174, r: 1.0 },
    { model: 'prop_bamboo_grove', x: 234, z: 182, r: 1.0 },
    { model: 'prop_gravestone', x: 146, z: 144, r: 0.5 },
    { model: 'prop_gravestone', x: 154, z: 140, r: 0.5 },
    { model: 'prop_nushi_nest', x: 96, z: 192, s: 1.3 },
  ],
  treasures: [
    { key: 'snow_chest_1', x: 256, z: 132, item: 'great_capsule', count: 4, label: 'グレートカプセル 4こ' },
    { key: 'snow_chest_2', x: 138, z: 232, model: 'prop_treasure_crystal', item: 'revive', count: 3, money: 1500, label: 'げんきのもと 3こと 1500円' },
  ],
  springs: [{ x: 156, z: 244 }],
  jumpPads: [
    { x: 192, z: 214, tx: 192, tz: 274 },
  ],
  switches: [
    { key: 'snow_gate', x: 162, z: 184, gateX: 146, gateZ: 192, rewardItem: 'ultra_capsule', rewardCount: 3, rewardMoney: 1500, label: '氷晶の封印を解いた！ウルトラカプセル 3こと 1500円' },
  ],
  exits: [
    { x: 318, z: 192, r: 3.4, to: 'field', tx: 106, tz: 262, label: 'ワカクサの はら' },
    { x: 192, z: 66, r: 3.4, to: 'sanctum', tx: 192, tz: 304, label: 'テンキュウの せいどう' },
  ],
  people: [
    {
      key: 'snow_heal', name: '茶屋の いやし手', model: 'chr_healer', x: 214, z: 181, face: 0, role: 'heal',
      lines: ['寒い 峠道 おつかれさま。温かい お茶で モンスターを 回復しますね。'],
    },
    {
      key: 'snow_box', name: '観測所の ミナ', model: 'chr_keeper', x: 216, z: 204, face: 180, role: 'box',
      lines: ['極地観測所の あずかりじょ です。手持ちの 入れ替えを どうぞ。'],
    },
  ],
  herds: [
    { species: 'furappe', level: 24, count: 2, x: 264, z: 224, behavior: 'docile' },
    { species: 'tsuraragi', level: 26, count: 2, x: 256, z: 156, behavior: 'territorial' },
    { species: 'fubukimashira', level: 28, count: 2, x: 146, z: 222, behavior: 'territorial' },
    { species: 'shiroganezuru', level: 30, count: 1, x: 150, z: 112, behavior: 'docile' },
    { species: 'tekage', level: 22, count: 2, x: 236, z: 264, behavior: 'territorial' },
    { species: 'kageegitsune', level: 29, count: 2, x: 146, z: 156, behavior: 'territorial' },
    { species: 'kagegatana', level: 31, count: 1, x: 238, z: 112, behavior: 'territorial' },
    { species: 'karamusha', level: 26, count: 2, x: 138, z: 284, behavior: 'territorial' },
    { species: 'tsukigane', level: 29, count: 1, x: 264, z: 286, behavior: 'docile' },
    { species: 'kazamidori', level: 30, count: 1, x: 294, z: 146, behavior: 'territorial' },
    { species: 'nishikimori', level: 30, count: 1, x: 256, z: 248, behavior: 'docile' },
    { species: 'dokugasa', level: 25, count: 2, x: 224, z: 146, behavior: 'docile' },
    // ヌシ
    { species: 'ginsetsu', level: 36, count: 1, x: 96, z: 192, behavior: 'territorial', boss: true, moves: ['kogoeru_kaze', 'reitou_kousen', 'rune_hikari', 'fubuki_arashi'] },
    ...PHASE2_HERDS.snow,
  ],
  npcs: [
    {
      key: 'snow_hiker', name: '雪山の レン', model: 'chr_hiker', x: 258, z: 192, face: 90, aiLevel: 2, prize: 1400,
      party: [{ species: 'tsuraragi', level: 25 }, { species: 'fubukimashira', level: 26 }],
      lines: ['吹雪に 負けぬ 気合、見せて もらおう！'],
      after: ['熱い 魂だ！ 南の 道場には 試練の主 フブキが いるぞ。'],
    },
    {
      key: 'leader_ice', name: '氷雪の試練主 フブキ', model: 'chr_trial_ice', role: 'leader', x: 192, z: 294, face: 180, aiLevel: 3, auto: false, prize: 3000,
      badge: 'badge_hyousetsu', badgeName: 'ひょうせつの あかし',
      party: [{ species: 'furappe', level: 28 }, { species: 'tsuraragi', level: 29 }, { species: 'shiroganezuru', level: 31 }],
      lines: ['白銀の 道場へ ようこそ。私が 氷雪の試練主 フブキ。', '凍てつく 連携を 打ち破れたら、「ひょうせつの あかし」を 授けましょう。'],
      after: ['見事な 戦いでした。その あかしがあれば ショップに 最上位カプセルが 並びます。', '北の 鳥居の 先、テンキュウの せいどうへも 進めますよ。'],
    },
  ],
};

export const ZONE_VOLCANO: ZoneDef = {
  id: 'volcano',
  name: 'エンザンと ゆのさと',
  kind: 'field',
  biome: 'volcano',
  weather: 'sunny',
  levelRange: [30, 44],
  desc: '湯けむり立つ温泉旅館と黒曜の火山鍛冶場。黒煙のボス・クロガネとヌシ・エンザンが君臨。',
  seed: 20261226,
  size: 384,
  relief: 0.72,
  rim: 42,
  woods: 0.6,
  camp: { x: 192, z: 192 },
  start: { x: 192, z: 76 },
  warpStone: { x: 184, z: 186 },
  bgm: 'volcano',
  basins: [
    { x: 120, z: 144, r: 28, depth: 12 },
  ],
  hills: [
    { x: 284, z: 272, r: 48, h: 13 },
  ],
  flats: [
    { x: 192, z: 74, r: 16 },
    { x: 192, z: 192, r: 28 },
    { x: 192, z: 312, r: 18 },
    { x: 96, z: 224, r: 22 },
    { x: 292, z: 192, r: 22 },
  ],
  paths: [
    [[192, 66], [192, 130], [192, 192], [192, 256], [192, 318]],
    [[192, 192], [144, 210], [96, 224]],
    [[192, 192], [244, 192], [292, 192]],
  ],
  buildings: [
    { model: 'bld_onsen_ryokan', x: 168, z: 170, rot: 0, w: 7.6, d: 6.4, s: 1.15 },
    { model: 'bld_forge_volcano', x: 218, z: 172, rot: 0, w: 7.4, d: 6.2, s: 1.15 },
    { model: 'bld_mansion_ruin', x: 96, z: 200, rot: 0, w: 8.6, d: 7.0, s: 1.15 },
    { model: 'bld_cave_mouth', x: 192, z: 326, rot: 180, w: 7.0, d: 5.5, s: 1.15 },
  ],
  placed: [
    { model: 'bld_camp_gate', x: 192, z: 68, rot: 0 },
    { model: 'prop_onsen_tub', x: 158, z: 178, r: 1.3 },
    { model: 'prop_magma_pillar', x: 280, z: 182, r: 0.9 },
    { model: 'prop_magma_pillar', x: 304, z: 182, r: 0.9 },
    { model: 'prop_magma_pillar', x: 280, z: 204, r: 0.9 },
    { model: 'prop_magma_pillar', x: 304, z: 204, r: 0.9 },
    { model: 'prop_nushi_nest', x: 292, z: 192, s: 1.35 },
    { model: 'prop_paper_lantern_row', x: 174, z: 180, rot: 0 },
  ],
  treasures: [
    { key: 'volcano_chest_1', x: 136, z: 184, item: 'ultra_capsule', count: 3, label: 'ウルトラカプセル 3こ' },
    { key: 'volcano_chest_2', x: 250, z: 134, model: 'prop_treasure_crystal', item: 'elixir', count: 2, money: 2500, label: 'まんたんのくすり 2こと 2500円' },
  ],
  springs: [{ x: 150, z: 174 }],
  jumpPads: [
    { x: 216, z: 192, tx: 268, tz: 192 },
  ],
  exits: [
    { x: 192, z: 66, r: 3.4, to: 'field', tx: 256, tz: 414, label: 'ワカクサの はら' },
    { x: 192, z: 318, r: 3.4, to: 'sanctum', tx: 76, tz: 192, label: 'テンキュウの せいどう' },
  ],
  people: [
    {
      key: 'volcano_heal', name: '温泉旅館の おかみ', model: 'chr_healer', x: 168, z: 180, face: 0, role: 'heal',
      lines: ['ゆのさとへ ようこそ。天然の 温泉で モンスターたちを 癒やしていってね。'],
    },
    {
      key: 'volcano_shop', name: 'かじばの 道具屋', model: 'chr_shopkeeper', x: 218, z: 182, face: 0, role: 'shop',
      lines: ['火山の 強敵に そなえて、回復と カプセルを 買いそろえて おきな！'],
    },
  ],
  herds: [
    { species: 'bonbori', level: 28, count: 2, x: 134, z: 112, behavior: 'docile' },
    { species: 'yomiakari', level: 35, count: 2, x: 112, z: 254, behavior: 'territorial' },
    { species: 'yunohana', level: 33, count: 2, x: 152, z: 136, behavior: 'docile' },
    { species: 'yuagari', level: 35, count: 1, x: 152, z: 244, behavior: 'docile' },
    { species: 'iouseki', level: 36, count: 2, x: 246, z: 152, behavior: 'territorial' },
    { species: 'naridaiko', level: 34, count: 1, x: 244, z: 240, behavior: 'territorial' },
    { species: 'kumotatsu', level: 34, count: 2, x: 236, z: 292, behavior: 'territorial' },
    { species: 'ryuugane', level: 38, count: 1, x: 146, z: 292, behavior: 'territorial' },
    { species: 'oobake', level: 37, count: 1, x: 120, z: 288, behavior: 'territorial' },
    { species: 'hibanagiri', level: 37, count: 1, x: 258, z: 112, behavior: 'territorial' },
    { species: 'narukamo', level: 37, count: 1, x: 130, z: 170, behavior: 'territorial' },
    // ヌシ
    { species: 'enzan', level: 44, count: 1, x: 292, z: 192, behavior: 'territorial', boss: true, moves: ['kaen_kobushi', 'hidaruma_tackle', 'daichi_unari', 'honoo_no_wa'] },
    ...PHASE2_HERDS.volcano,
  ],
  npcs: [
    {
      key: 'rival_volcano', name: 'ライバル リク', model: 'chr_rival', x: 192, z: 132, face: 180, aiLevel: 3, prize: 2400,
      party: [{ species: 'kazamidori', level: 34 }, { species: 'iouseki', level: 35 }, { species: 'hibanagiri', level: 36 }],
      lines: ['おおっ、ここまで 来たな！ オレの 相棒も 最終進化 したんだ。全力で いくぜ！'],
      after: ['すごいな……！ 廃屋に いる クロガネも、きみなら 止められる はずだ！'],
    },
    {
      key: 'boss_kurogane', name: '黒煙の統帥 クロガネ', model: 'chr_antagonist_boss', role: 'leader', x: 96, z: 214, face: 0, aiLevel: 3, auto: false, prize: 4500,
      badge: 'badge_kokuen', badgeName: 'こくえんの あかし',
      party: [{ species: 'kagegatana', level: 37, heldItem: 'power_band' }, { species: 'yomiakari', level: 38, heldItem: 'wise_glasses' }, { species: 'ryuugane', level: 40, heldItem: 'leftovers' }],
      lines: ['フン……ここまで 辿り着くとはな。私が 黒煙を 統べる クロガネだ。', '最強の 竜と 影の 刃、その 身で 味わうが いい！'],
      after: ['……完敗だ。その 強さ、本物だな。「こくえんの あかし」を 持っていけ。', '南の 洞窟から テンキュウの せいどうへ 行けば、3 体の でんせつが 待っている。'],
    },
  ],
};

export const ZONE_SANCTUM: ZoneDef = {
  id: 'sanctum',
  name: 'テンキュウの せいどう',
  kind: 'field',
  biome: 'sanctum',
  weather: 'wind',
  levelRange: [40, 55],
  desc: '星と水晶が輝く天空の聖域。三体の伝説モンスターと決戦コロシアムが待つ最終舞台。',
  seed: 20261227,
  size: 384,
  relief: 0.55,
  rim: 42,
  woods: 0.7,
  camp: { x: 192, z: 192 },
  start: { x: 192, z: 304 },
  warpStone: { x: 186, z: 198 },
  bgm: 'sky',
  basins: [
    { x: 122, z: 274, r: 26, depth: 12 },
    { x: 264, z: 274, r: 26, depth: 12 },
  ],
  hills: [
    { x: 192, z: 108, r: 52, h: 6 },
  ],
  flats: [
    { x: 192, z: 308, r: 16 },
    { x: 74, z: 192, r: 16 },
    { x: 192, z: 192, r: 30 },
    { x: 192, z: 104, r: 24 },
    { x: 104, z: 112, r: 20 },
    { x: 284, z: 112, r: 20 },
    { x: 292, z: 192, r: 22 },
    { x: 296, z: 240, r: 18 },
  ],
  paths: [
    [[192, 314], [192, 248], [192, 192], [192, 146], [192, 104]],
    [[66, 192], [130, 192], [192, 192], [244, 192], [292, 192]],
    [[192, 192], [146, 148], [104, 112]],
    [[192, 192], [238, 148], [284, 112]],
    [[244, 192], [276, 224], [302, 244]],
  ],
  buildings: [
    { model: 'bld_crystal_sanctum', x: 192, z: 84, rot: 0, w: 9.0, d: 7.4, s: 1.2 },
    { model: 'bld_temple_dragon', x: 104, z: 94, rot: 0, w: 8.6, d: 7.0, s: 1.15 },
    { model: 'bld_sky_observatory', x: 284, z: 94, rot: 0, w: 7.4, d: 7.4, s: 1.15 },
    { model: 'bld_arena_colosseum', x: 308, z: 192, rot: 270, w: 9.6, d: 8.4, s: 1.15 },
    { model: 'bld_boss_altar', x: 192, z: 110, rot: 0, w: 5.0, d: 5.0, s: 1.1 },
    { model: 'bld_wind_mill', x: 162, z: 224, rot: 0, w: 5.2, d: 5.2, s: 1.1 },
  ],
  placed: [
    { model: 'prop_sky_pillar', x: 180, z: 132, r: 0.7 },
    { model: 'prop_sky_pillar', x: 204, z: 132, r: 0.7 },
    { model: 'prop_sky_pillar', x: 180, z: 152, r: 0.7 },
    { model: 'prop_sky_pillar', x: 204, z: 152, r: 0.7 },
    { model: 'prop_floating_rock', x: 166, z: 112 },
    { model: 'prop_floating_rock', x: 218, z: 112 },
    { model: 'prop_crystal_switch', x: 192, z: 176, r: 0.5 },
  ],
  treasures: [
    { key: 'sanctum_chest_1', x: 146, z: 176, model: 'prop_treasure_crystal', item: 'ultra_capsule', count: 5, label: 'ウルトラカプセル 5こ' },
    { key: 'sanctum_chest_2', x: 238, z: 176, model: 'prop_treasure_crystal', item: 'elixir', count: 3, money: 5000, label: 'まんたんのくすり 3こと 5000円' },
  ],
  springs: [{ x: 192, z: 224 }],
  jumpPads: [
    { x: 214, z: 192, tx: 274, tz: 192 },
    { x: 192, z: 166, tx: 192, tz: 120 },
  ],
  thermals: [
    { x: 164, z: 192, boostAlt: 18, label: '天穹の上昇気流' },
    { x: 236, z: 146, boostAlt: 20, label: '星風の上昇気流' },
    { x: 148, z: 146, boostAlt: 20, label: '龍脈の上昇気流' },
  ],
  switches: [
    { key: 'sanctum_gate', x: 174, z: 176, gateX: 164, gateZ: 164, rewardItem: 'elixir', rewardCount: 3, rewardMoney: 3000, label: '天穹の封印を解いた！まんたんのくすり 3こと 3000円' },
  ],
  exits: [
    { x: 192, z: 314, r: 3.4, to: 'snow', tx: 192, tz: 76, label: 'ギンセツの とうげ' },
    { x: 66, z: 192, r: 3.4, to: 'volcano', tx: 192, tz: 306, label: 'エンザンと ゆのさと' },
    { x: 302, z: 244, r: 3.4, to: 'ruins', tx: 96, tz: 256, label: 'こだい せいしょういせき' },
    { x: 284, z: 146, r: 3.6, to: 'sky_spire', tx: 192, tz: 308, label: 'てんくうの そらとう' },
  ],
  people: [
    {
      key: 'sanctum_prof', name: 'ハカセ', model: 'chr_professor', x: 182, z: 210, face: 20, role: 'talk',
      lines: ['ここが 伝説の 聖域 テンキュウの せいどう じゃ！', '北西に ウンリュウ、北東に アマカケル、中央の 祭壇に カガミモリが 鎮座して おる。', 'さらに 南東の 道からは「こだい せいしょういせき」へも 進めるぞ！'],
    },
    {
      key: 'sanctum_heal', name: '聖域の いやし手', model: 'chr_healer', x: 204, z: 210, face: 340, role: 'heal',
      lines: ['伝説との 決戦に そなえ、力を 完全に 回復しますね。'],
    },
  ],
  herds: [
    { species: 'hoshiryu', level: 42, count: 2, x: 244, z: 148, behavior: 'territorial' },
    { species: 'watahime', level: 40, count: 2, x: 148, z: 246, behavior: 'docile' },
    { species: 'ryuugane', level: 44, count: 1, x: 142, z: 152, behavior: 'territorial' },
    { species: 'shiroganezuru', level: 43, count: 1, x: 252, z: 234, behavior: 'docile' },
    { species: 'kagegatana', level: 43, count: 1, x: 248, z: 294, behavior: 'territorial' },
    { species: 'ponha', level: 16, count: 1, x: 108, z: 232, behavior: 'docile' },
    { species: 'hokuchi', level: 16, count: 1, x: 120, z: 238, behavior: 'docile' },
    { species: 'pachahashi', level: 16, count: 1, x: 132, z: 232, behavior: 'docile' },
    // 3 大でんせつ級ボス
    { species: 'unryu', level: 50, count: 1, x: 104, z: 112, behavior: 'territorial', boss: true, moves: ['ryuu_no_ibuki', 'hikari_no_wa', 'ryuu_tosshin', 'hoshi_ryuusei'] },
    { species: 'amakakeru', level: 52, count: 1, x: 284, z: 112, behavior: 'territorial', boss: true, moves: ['kaze_kiri', 'kogarashi_yaiba', 'ryuu_tosshin', 'hoshi_ryuusei'] },
    { species: 'kagamimori', level: 55, count: 1, x: 192, z: 104, behavior: 'territorial', boss: true, moves: ['kagami_kousen', 'hagane_issen', 'hikari_no_wa', 'hana_fubuki'] },
    ...PHASE2_HERDS.sanctum,
  ],
  npcs: [
    {
      key: 'champion_homura', name: '決戦の覇者 ホムラ', model: 'chr_trial_leader', role: 'leader', x: 292, z: 192, face: 270, aiLevel: 3, auto: false, prize: 8000,
      party: [{ species: 'hibanagiri', level: 46, heldItem: 'power_band' }, { species: 'narukamo', level: 47, heldItem: 'wise_glasses' }, { species: 'hoshiryu', level: 48, heldItem: 'focus_sash' }],
      lines: ['まさか 天空の コロシアムまで 辿り着くとはな！', 'おれの 全力と きみの 絆、ここで 決着を つけようぜ！'],
      after: ['お見事だ……！ きみこそ この 世界の 真の マスターだ！'],
    },
  ],
};

// ── フェーズ 2 新天地 3 ゾーン（ミハテ地方・新世代・ツワモノ集結！） ──

export const ZONE_CANYON: ZoneDef = {
  id: 'canyon',
  name: 'ミハテの けいこく',
  kind: 'field',
  biome: 'canyon',
  weather: 'sandstorm',
  levelRange: [24, 42],
  desc: '赤土の断崖とオアシスが広がるミハテ地方の玄関口。大地の王者ツチノミヤが眠る。',
  seed: 20261228,
  size: 512,
  relief: 0.65,
  rim: 46,
  woods: 0.65,
  camp: { x: 256, z: 256 },
  start: { x: 256, z: 92 },
  warpStone: { x: 248, z: 248 },
  bgm: 'mh_canyon',
  basins: [
    { x: 156, z: 176, r: 34, depth: 16 },
  ],
  hills: [
    { x: 356, z: 168, r: 54, h: 12 },
    { x: 162, z: 360, r: 50, h: 10 },
  ],
  flats: [
    { x: 256, z: 86, r: 22 },
    { x: 256, z: 256, r: 36 },
    { x: 422, z: 256, r: 22 },
    { x: 256, z: 404, r: 28 },
    { x: 128, z: 256, r: 24 },
  ],
  paths: [
    [[256, 78], [256, 168], [256, 256], [256, 336], [256, 404]],
    [[128, 256], [192, 256], [256, 256], [340, 256], [428, 256]],
  ],
  buildings: [
    { model: 'bld_inn_desert', x: 226, z: 234, rot: 0, w: 7.0, d: 5.8, s: 1.15 },
    { model: 'bld_research_outpost', x: 286, z: 234, rot: 0, w: 6.8, d: 5.8, s: 1.15 },
    { model: 'bld_ancient_pyramid', x: 256, z: 426, rot: 180, w: 10.5, d: 10.5, s: 1.2 },
  ],
  placed: [
    { model: 'bld_camp_gate', x: 256, z: 82, rot: 0 },
    { model: 'prop_nushi_nest', x: 256, z: 404, s: 1.4 },
    { model: 'prop_sky_pillar', x: 242, z: 382, r: 0.7 },
    { model: 'prop_sky_pillar', x: 270, z: 382, r: 0.7 },
    { model: 'prop_wooden_cart', x: 240, z: 266, rot: 40, r: 1.1 },
    { model: 'prop_crystal_switch', x: 152, z: 256, r: 0.5 },
  ],
  treasures: [
    { key: 'canyon_chest_1', x: 132, z: 244, item: 'power_band', count: 1, label: 'ちからのハチマキ（もちもの）' },
    { key: 'canyon_chest_2', x: 350, z: 284, model: 'prop_treasure_crystal', item: 'ultra_capsule', count: 5, money: 2500, label: 'ウルトラカプセル 5こと 2500円' },
  ],
  springs: [{ x: 216, z: 274 }],
  jumpPads: [
    { x: 256, z: 296, tx: 256, tz: 368 },
    { x: 300, z: 256, tx: 376, tz: 256 },
  ],
  thermals: [
    { x: 318, z: 204, boostAlt: 18, label: '渓谷の熱上昇気流' },
    { x: 196, z: 320, boostAlt: 18, label: '岩棚の上昇気流' },
  ],
  switches: [
    { key: 'canyon_gate', x: 152, z: 256, gateX: 138, gateZ: 256, rewardItem: 'wise_glasses', rewardCount: 1, rewardMoney: 2000, label: '渓谷の封印を解いた！ものしりメガネと 2000円' },
  ],
  exits: [
    { x: 256, z: 78, r: 3.6, to: 'harbor', tx: 192, tz: 292, label: 'シオカゼの みなと・さばく' },
    { x: 428, z: 256, r: 3.6, to: 'mist', tx: 96, tz: 256, label: 'きりの こと' },
  ],
  people: [
    {
      key: 'canyon_heal', name: '渓谷宿の いやし手', model: 'chr_healer', x: 226, z: 244, face: 0, role: 'heal',
      lines: ['ミハテの けいこくへ ようこそ！ 砂塵で 疲れた 仲間を 癒やしますね。'],
    },
    {
      key: 'canyon_box', name: '前線基地の ミナ', model: 'chr_keeper', x: 286, z: 244, face: 0, role: 'box',
      lines: ['ミハテ調査基地の あずかりじょ です。新種モンスターの 整理を どうぞ！'],
    },
  ],
  herds: [
    // ヌシ（大地の王）
    { species: 'tsuchinomiya', level: 48, count: 1, x: 256, z: 404, behavior: 'territorial', boss: true, moves: ['daichi_unari', 'ganseki_hou', 'doshin_doshin', 'moushin'] },
    ...PHASE2_HERDS.canyon,
  ],
  npcs: [
    {
      key: 'canyon_hiker', name: '渓谷踏破の ゲンジ', model: 'chr_hiker', x: 326, z: 256, face: 270, aiLevel: 3, prize: 2200,
      party: [{ species: 'horewan', level: 32 }, { species: 'gakeko', level: 34 }, { species: 'zeppeki', level: 36 }],
      lines: ['ミハテの 荒野を 抜けるなら、オレの 岩チームを 越えていけ！'],
      after: ['みごとだ！ 東へ 進めば 幽玄の「きりの こと」に 辿り着くぞ。'],
    },
    {
      key: 'rival_canyon', name: 'ライバル リク', model: 'chr_rival', x: 256, z: 168, face: 180, aiLevel: 3, prize: 3200,
      party: [{ species: 'hanasakainu', level: 36 }, { species: 'arashiwashi', level: 38 }, { species: 'hibanagiri', level: 40 }],
      lines: ['おっ！ ミハテの けいこくまで 来たか！', 'こっちで 仲間にした 新メンバーで 勝負しようぜ！'],
      after: ['やっぱり つよいな！ オレも きりの ことへ 先に 向かうぜ！'],
    },
  ],
};

export const ZONE_MIST: ZoneDef = {
  id: 'mist',
  name: 'きりの こと',
  kind: 'field',
  biome: 'mist',
  weather: 'fog',
  levelRange: [34, 50],
  desc: '幻想的な霧と提灯が揺れる古都の湿原。霊・悪タイプが躍動し、クラゲノとノロシガミが君臨。',
  seed: 20261229,
  size: 512,
  relief: 0.52,
  rim: 46,
  woods: 0.95,
  camp: { x: 256, z: 256 },
  start: { x: 96, z: 256 },
  warpStone: { x: 248, z: 248 },
  bgm: 'mh_fogsea',
  basins: [
    { x: 164, z: 164, r: 34, depth: 15 },
    { x: 348, z: 348, r: 34, depth: 15 },
  ],
  hills: [
    { x: 360, z: 160, r: 46, h: 9 },
  ],
  flats: [
    { x: 86, z: 256, r: 22 },
    { x: 256, z: 256, r: 36 },
    { x: 256, z: 86, r: 22 },
    { x: 256, z: 404, r: 26 },
    { x: 404, z: 256, r: 26 },
  ],
  paths: [
    [[78, 256], [168, 256], [256, 256], [340, 256], [404, 256]],
    [[256, 78], [256, 168], [256, 256], [256, 336], [256, 404]],
  ],
  buildings: [
    { model: 'bld_bamboo_teahouse', x: 226, z: 234, rot: 0, w: 7.0, d: 5.8, s: 1.15 },
    { model: 'bld_shrine', x: 286, z: 234, rot: 0, w: 7.2, d: 6.0, s: 1.15 },
    { model: 'bld_mansion_ruin', x: 424, z: 256, rot: 270, w: 8.6, d: 7.0, s: 1.15 },
  ],
  placed: [
    { model: 'prop_torii', x: 256, z: 96, rot: 0 },
    { model: 'prop_paper_lantern_row', x: 238, z: 268, rot: 0 },
    { model: 'prop_paper_lantern_row', x: 274, z: 268, rot: 0 },
    { model: 'prop_lantern_stone', x: 244, z: 392, r: 0.4 },
    { model: 'prop_lantern_stone', x: 268, z: 392, r: 0.4 },
    { model: 'prop_nushi_nest', x: 256, z: 404, s: 1.35 },
    { model: 'prop_nushi_nest', x: 404, z: 256, s: 1.35 },
    { model: 'prop_crystal_switch', x: 256, z: 222, r: 0.5 },
  ],
  treasures: [
    { key: 'mist_chest_1', x: 298, z: 274, item: 'leftovers', count: 1, label: 'たべのこし（もちもの）' },
    { key: 'mist_chest_2', x: 152, z: 332, model: 'prop_treasure_crystal', item: 'elixir', count: 3, money: 3500, label: 'まんたんのくすり 3こと 3500円' },
  ],
  springs: [{ x: 222, z: 278 }],
  jumpPads: [
    { x: 256, z: 298, tx: 256, tz: 368 },
    { x: 298, z: 256, tx: 368, tz: 256 },
  ],
  switches: [
    { key: 'mist_gate', x: 256, z: 222, gateX: 256, gateZ: 204, rewardItem: 'focus_charm', rewardCount: 1, rewardMoney: 3000, label: '霧古都の封印を解いた！きあいのまもりと 3000円' },
  ],
  exits: [
    { x: 78, z: 256, r: 3.6, to: 'canyon', tx: 416, tz: 256, label: 'ミハテの けいこく' },
    { x: 256, z: 78, r: 3.6, to: 'ruins', tx: 256, tz: 416, label: 'こだい せいしょういせき' },
  ],
  people: [
    {
      key: 'mist_heal', name: '霧茶屋の おかみ', model: 'chr_healer', x: 226, z: 244, face: 0, role: 'heal',
      lines: ['深い 霧の 中、よく お越しに なりました。温かい お茶で 全回復 いたしますね。'],
    },
    {
      key: 'mist_shop', name: '古都の 道具屋', model: 'chr_shopkeeper', x: 286, z: 244, face: 0, role: 'shop',
      lines: ['霧の 古都では ゴーストや あく技が 強くなりますよ。もちものや カプセルを どうぞ！'],
    },
  ],
  herds: [
    // ヌシ 2 体
    { species: 'kurageno', level: 46, count: 1, x: 256, z: 404, behavior: 'territorial', boss: true, moves: ['uzumaki_hadou', 'doku_kiri', 'hedoro_dama', 'suiryuu_hou'] },
    { species: 'noroshigami', level: 48, count: 1, x: 404, z: 256, behavior: 'territorial', boss: true, moves: ['onibi_mai', 'hi_no_tama', 'honoo_no_wa', 'yomi_no_kane'] },
    ...PHASE2_HERDS.mist,
  ],
  npcs: [
    {
      key: 'mist_guardian', name: '霧社の守り手 キリネ', model: 'chr_trial_ice', role: 'leader', x: 256, z: 162, face: 0, aiLevel: 3, auto: false, prize: 4800,
      party: [{ species: 'kurageno', level: 43 }, { species: 'bugakuhime', level: 44 }, { species: 'noroshigami', level: 46 }],
      lines: ['霧の 古都を 守護する キリネと 申します。', '北の 古代星晶遺跡へ 進む 資格、見極めさせて いただきます！'],
      after: ['お見事です……！ 北の 鳥居の 先、こだい せいしょういせきに 伝説たちが 待っています。'],
    },
  ],
};

export const ZONE_RUINS: ZoneDef = {
  id: 'ruins',
  name: 'こだい せいしょういせき',
  kind: 'field',
  biome: 'ruins',
  weather: 'wind',
  levelRange: [44, 62],
  desc: '星晶石が宙に浮かぶ太古の遺跡。カケハシ・ワダツミ・アマノセキ・ホシヨミの四伝説が集う秘境。',
  seed: 20261230,
  size: 512,
  relief: 0.56,
  rim: 46,
  woods: 0.55,
  camp: { x: 256, z: 256 },
  start: { x: 256, z: 416 },
  warpStone: { x: 248, z: 248 },
  bgm: 'ruins',
  basins: [
    { x: 162, z: 348, r: 30, depth: 14 },
    { x: 350, z: 348, r: 30, depth: 14 },
  ],
  hills: [
    { x: 256, z: 142, r: 60, h: 9 },
  ],
  flats: [
    { x: 256, z: 422, r: 22 },
    { x: 86, z: 256, r: 22 },
    { x: 256, z: 256, r: 38 },
    { x: 148, z: 148, r: 24 },
    { x: 364, z: 148, r: 24 },
    { x: 256, z: 108, r: 26 },
    { x: 404, z: 256, r: 26 },
  ],
  paths: [
    [[256, 428], [256, 340], [256, 256], [256, 176], [256, 108]],
    [[78, 256], [168, 256], [256, 256], [340, 256], [404, 256]],
    [[256, 256], [202, 202], [148, 148]],
    [[256, 256], [310, 202], [364, 148]],
  ],
  buildings: [
    { model: 'bld_crystal_sanctum', x: 256, z: 86, rot: 0, w: 9.0, d: 7.4, s: 1.2 },
    { model: 'bld_temple_dragon', x: 148, z: 126, rot: 0, w: 8.6, d: 7.0, s: 1.15 },
    { model: 'bld_sky_observatory', x: 364, z: 126, rot: 0, w: 7.4, d: 7.4, s: 1.15 },
    { model: 'bld_boss_altar', x: 424, z: 256, rot: 270, w: 5.0, d: 5.0, s: 1.15 },
  ],
  placed: [
    { model: 'prop_sky_pillar', x: 242, z: 184, r: 0.7 },
    { model: 'prop_sky_pillar', x: 270, z: 184, r: 0.7 },
    { model: 'prop_floating_rock', x: 214, z: 126 },
    { model: 'prop_floating_rock', x: 298, z: 126 },
    { model: 'prop_crystal_switch', x: 256, z: 214, r: 0.5 },
    { model: 'prop_nushi_nest', x: 256, z: 108, s: 1.4 },
  ],
  treasures: [
    { key: 'ruins_chest_1', x: 214, z: 256, model: 'prop_treasure_crystal', item: 'ultra_capsule', count: 8, label: 'ウルトラカプセル 8こ' },
    { key: 'ruins_chest_2', x: 298, z: 256, model: 'prop_treasure_crystal', item: 'swift_feather', count: 1, money: 5000, label: 'はやてのはねと 5000円' },
  ],
  springs: [{ x: 256, z: 292 }],
  jumpPads: [
    { x: 256, z: 204, tx: 256, tz: 132 },
    { x: 304, z: 256, tx: 376, tz: 256 },
  ],
  thermals: [
    { x: 214, z: 214, boostAlt: 18, label: '星晶の上昇気流' },
    { x: 298, z: 214, boostAlt: 18, label: '星晶の上昇気流' },
    { x: 256, z: 148, boostAlt: 22, label: '遺跡大気流' },
  ],
  switches: [
    { key: 'ruins_gate', x: 256, z: 214, gateX: 256, gateZ: 196, rewardItem: 'elixir', rewardCount: 5, rewardMoney: 6000, label: '星晶遺跡の封印を解いた！まんたんのくすり 5こと 6000円' },
  ],
  exits: [
    { x: 256, z: 428, r: 3.6, to: 'mist', tx: 256, tz: 92, label: 'きりの こと' },
    { x: 78, z: 256, r: 3.6, to: 'sanctum', tx: 290, tz: 240, label: 'テンキュウの せいどう' },
    { x: 256, z: 96, r: 3.6, to: 'sky_spire', tx: 192, tz: 308, label: 'てんくうの そらとう' },
  ],
  people: [
    {
      key: 'ruins_heal', name: '遺跡の 守り手', model: 'chr_healer', x: 236, z: 268, face: 20, role: 'heal',
      lines: ['星晶石の 輝きが、あなたの 仲間たちを 完全に 癒やします。'],
    },
    {
      key: 'ruins_box', name: '星晶基地の ミナ', model: 'chr_keeper', x: 276, z: 268, face: 340, role: 'box',
      lines: ['伝説の 遺跡へ ようこそ！ 294 種の 図鑑完成まで あと一歩ですね！'],
    },
  ],
  herds: [
    // 4 大伝説・幻級ボス
    { species: 'kakehashi', level: 56, count: 1, x: 148, z: 148, behavior: 'territorial', boss: true, moves: ['rune_hikari', 'kagami_kousen', 'hagane_issen', 'hikari_no_wa'] },
    { species: 'wadatsumi', level: 58, count: 1, x: 364, z: 148, behavior: 'territorial', boss: true, moves: ['suiryuu_hou', 'ryuu_tosshin', 'oonami_zabun', 'hoshi_ryuusei'] },
    { species: 'amanoseki', level: 60, count: 1, x: 256, z: 108, behavior: 'territorial', boss: true, moves: ['ganseki_hou', 'hoshi_ryuusei', 'daichi_unari', 'hagane_issen'] },
    { species: 'hoshiyomi', level: 60, count: 1, x: 404, z: 256, behavior: 'territorial', boss: true, moves: ['rune_hikari', 'hoshi_ryuusei', 'hana_fubuki', 'yomi_no_kane'] },
    ...PHASE2_HERDS.ruins,
  ],
  npcs: [
    {
      key: 'kurogane_rematch', name: '星晶の統帥 クロガネ', model: 'chr_antagonist_boss', role: 'leader', x: 256, z: 336, face: 0, aiLevel: 3, auto: false, prize: 10000,
      party: [{ species: 'tsuchinomiya', level: 54, heldItem: 'leftovers' }, { species: 'wadatsumi', level: 55, heldItem: 'wise_glasses' }, { species: 'amanoseki', level: 57, heldItem: 'life_orb' }],
      lines: ['よくぞ 星晶遺跡まで 辿り着いたな！', 'ミハテと 太古の 伝説を 従えた 私の 全力、受け止めて みせろ！'],
      after: ['見事だ……！ すべての 大地と 294 種の 絆を 制する 資格が きみには ある！'],
    },
  ],
};

// ── フェーズ 3 新ダンジョン 2 箇所（水上ライド海底洞窟 ＆ 飛行・滑空ライド天空螺旋塔） ──

export const ZONE_SEA_CAVE: ZoneDef = {
  id: 'sea_cave',
  name: 'うみどりの かいていどうくつ',
  kind: 'field',
  biome: 'sea_cave',
  weather: 'rain',
  levelRange: [30, 50],
  desc: '蒼く発光する海底晶洞ダンジョン。水上ライドで潮の水路を渡り、封印と深海の主ワダツミに挑む。',
  seed: 20261231,
  size: 384,
  relief: 0.5,
  rim: 42,
  woods: 0.2,
  camp: { x: 192, z: 252 },
  start: { x: 192, z: 302 },
  warpStone: { x: 184, z: 258 },
  bgm: 'cave',
  basins: [
    { x: 118, z: 188, r: 34, depth: 14 },
    { x: 266, z: 188, r: 34, depth: 14 },
  ],
  hills: [
    { x: 192, z: 108, r: 44, h: 6 },
  ],
  flats: [
    { x: 192, z: 306, r: 18 },
    { x: 192, z: 252, r: 24 },
    { x: 192, z: 188, r: 22 },
    { x: 192, z: 108, r: 24 },
    { x: 108, z: 120, r: 18 },
    { x: 276, z: 120, r: 18 },
  ],
  paths: [
    [[192, 310], [192, 252], [192, 188], [192, 108]],
    [[192, 188], [148, 152], [108, 120]],
    [[192, 188], [236, 152], [276, 120]],
  ],
  buildings: [
    { model: 'bld_cave_mouth', x: 192, z: 320, rot: 180, w: 7.0, d: 5.5, s: 1.15 },
    { model: 'bld_boss_altar', x: 192, z: 92, rot: 0, w: 5.0, d: 5.0, s: 1.15 },
  ],
  placed: [
    { model: 'prop_crystal_cluster', x: 176, z: 224, r: 0.7 },
    { model: 'prop_crystal_cluster', x: 208, z: 224, r: 0.7 },
    { model: 'prop_crystal_cluster', x: 176, z: 148, r: 0.7, s: 1.3 },
    { model: 'prop_crystal_cluster', x: 208, z: 148, r: 0.7, s: 1.3 },
    { model: 'prop_nushi_nest', x: 192, z: 108, s: 1.35 },
  ],
  treasures: [
    { key: 'sea_cave_chest_1', x: 108, z: 120, model: 'prop_treasure_crystal', item: 'focus_sash', count: 1, label: 'きあいのタスキ（もちもの）' },
    { key: 'sea_cave_chest_2', x: 276, z: 120, model: 'prop_treasure_crystal', item: 'mint_modest', count: 1, money: 3500, label: 'ひかえめミントと 3500円' },
  ],
  springs: [{ x: 210, z: 256 }],
  jumpPads: [
    { x: 192, z: 228, tx: 192, tz: 162 },
  ],
  thermals: [
    { x: 152, z: 188, boostAlt: 15, label: '海底間欠泉の気流' },
    { x: 232, z: 188, boostAlt: 15, label: '海底間欠泉の気流' },
  ],
  switches: [
    { key: 'sea_cave_gate_1', x: 166, z: 188, gateX: 180, gateZ: 176, rewardItem: 'ultra_capsule', rewardCount: 5, rewardMoney: 2500, label: '西の潮封印を解いた！ウルトラカプセル 5こと 2500円' },
    { key: 'sea_cave_gate_2', x: 218, z: 188, gateX: 204, gateZ: 176, rewardItem: 'mat_crystal', rewardCount: 4, rewardMoney: 2500, label: '東の潮封印を解いた！ひかりの欠片 4こと 2500円' },
  ],
  exits: [
    { x: 192, z: 312, r: 3.6, to: 'harbor', tx: 192, tz: 98, label: 'シオカゼの みなと・さばく' },
  ],
  people: [
    {
      key: 'sea_cave_diver', name: '深海調査員 アオイ', model: 'chr_sailor', x: 178, z: 262, face: 20, role: 'heal',
      lines: ['ここは 海底晶洞「うみどりの かいていどうくつ」だ！', '水上ライドで 水脈を 駆け抜けて 探索しよう。傷ついた 仲間を 回復するぞ！'],
    },
  ],
  herds: [
    { species: 'umimou', level: 32, count: 2, x: 168, z: 224, behavior: 'docile' },
    { species: 'sangohime', level: 38, count: 2, x: 216, z: 224, behavior: 'docile' },
    { species: 'tamategame', level: 38, count: 2, x: 156, z: 160, behavior: 'territorial' },
    { species: 'tsurugiuo', level: 40, count: 2, x: 228, z: 160, behavior: 'territorial' },
    { species: 'gangaze', level: 40, count: 2, x: 132, z: 134, behavior: 'territorial' },
    { species: 'shiokaze', level: 42, count: 1, x: 252, z: 134, behavior: 'territorial' },
    { species: 'ikariika', level: 44, count: 1, x: 192, z: 152, behavior: 'territorial', boss: true, moves: ['oonami_zabun', 'hagane_issen', 'mizukiri_yaiba', 'mamori_kamae'] },
    { species: 'wadatsumi', level: 48, count: 1, x: 192, z: 108, behavior: 'territorial', boss: true, moves: ['suiryuu_hou', 'oonami_zabun', 'ryuu_tosshin', 'hoshi_ryuusei'] },
  ],
  npcs: [
    {
      key: 'sea_cave_guard', name: '潮洞の守護者 シオネ', model: 'chr_fisher', role: 'leader', x: 192, z: 188, face: 0, aiLevel: 3, auto: false, prize: 5500,
      party: [{ species: 'sangohime', level: 42 }, { species: 'ikariika', level: 44 }, { species: 'shiokaze', level: 46 }],
      lines: ['海底洞窟の 最深部へ 進むなら、私の 海流チームを 打ち破ってみせなさい！'],
      after: ['お見事……！ 奥の 祭壇には 深海の 守護竜 ワダツミが 眠っています。'],
    },
  ],
};

export const ZONE_SKY_SPIRE: ZoneDef = {
  id: 'sky_spire',
  name: 'てんくうの そらとう',
  kind: 'field',
  biome: 'sky_spire',
  weather: 'wind',
  levelRange: [48, 66],
  desc: '上昇気流リングが幾重にも連なる白亜の空中螺旋塔。滑空・飛行ライドで天頂の星龍に挑む最終ダンジョン。',
  seed: 20261232,
  size: 384,
  relief: 0.48,
  rim: 42,
  woods: 0.25,
  camp: { x: 192, z: 266 },
  start: { x: 192, z: 308 },
  warpStone: { x: 184, z: 272 },
  bgm: 'tower',
  basins: [
    { x: 112, z: 248, r: 28, depth: 12 },
    { x: 272, z: 248, r: 28, depth: 12 },
  ],
  hills: [
    { x: 192, z: 112, r: 64, h: 14 },
  ],
  flats: [
    { x: 192, z: 310, r: 18 },
    { x: 192, z: 266, r: 24 },
    { x: 118, z: 188, r: 20 },
    { x: 266, z: 188, r: 20 },
    { x: 192, z: 188, r: 22 },
    { x: 192, z: 112, r: 28 },
  ],
  paths: [
    [[192, 314], [192, 266], [192, 188], [192, 112]],
    [[192, 188], [118, 188], [150, 140], [192, 112]],
    [[192, 188], [266, 188], [234, 140], [192, 112]],
  ],
  buildings: [
    { model: 'bld_sky_observatory', x: 192, z: 88, rot: 0, w: 7.4, d: 7.4, s: 1.2 },
    { model: 'bld_crystal_sanctum', x: 118, z: 168, rot: 0, w: 9.0, d: 7.4, s: 1.0 },
    { model: 'bld_temple_dragon', x: 266, z: 168, rot: 0, w: 8.6, d: 7.0, s: 1.0 },
    { model: 'bld_boss_altar', x: 192, z: 112, rot: 0, w: 5.0, d: 5.0, s: 1.2 },
  ],
  placed: [
    { model: 'prop_sky_pillar', x: 176, z: 230, r: 0.7 },
    { model: 'prop_sky_pillar', x: 208, z: 230, r: 0.7 },
    { model: 'prop_sky_pillar', x: 172, z: 146, r: 0.7 },
    { model: 'prop_sky_pillar', x: 212, z: 146, r: 0.7 },
    { model: 'prop_floating_rock', x: 150, z: 112 },
    { model: 'prop_floating_rock', x: 234, z: 112 },
    { model: 'prop_nushi_nest', x: 192, z: 112, s: 1.45 },
  ],
  treasures: [
    { key: 'sky_spire_chest_1', x: 118, z: 196, model: 'prop_treasure_crystal', item: 'life_orb', count: 1, label: 'いのちのしずく（もちもの）' },
    { key: 'sky_spire_chest_2', x: 266, z: 196, model: 'prop_treasure_crystal', item: 'amulet_coin', count: 1, money: 8000, label: 'おまもりこばんと 8000円' },
    { key: 'sky_spire_chest_3', x: 192, z: 142, model: 'prop_treasure_crystal', item: 'mint_timid', count: 2, label: 'おくびょうミント 2こ' },
  ],
  springs: [{ x: 212, z: 270 }],
  jumpPads: [
    { x: 192, z: 240, tx: 192, tz: 196 },
    { x: 192, z: 168, tx: 192, tz: 126 },
  ],
  thermals: [
    { x: 158, z: 232, boostAlt: 18, label: '第1層 上昇気流リング' },
    { x: 226, z: 232, boostAlt: 18, label: '第1層 上昇気流リング' },
    { x: 132, z: 188, boostAlt: 22, label: '第2層 天空気流リング' },
    { x: 252, z: 188, boostAlt: 22, label: '第2層 天空気流リング' },
    { x: 192, z: 152, boostAlt: 26, label: '頂上 大気流リング' },
  ],
  switches: [
    { key: 'sky_spire_gate_1', x: 132, z: 178, gateX: 146, gateZ: 178, rewardItem: 'ultra_capsule', rewardCount: 6, rewardMoney: 4000, label: '左翼の星封印を解いた！ウルトラカプセル 6こと 4000円' },
    { key: 'sky_spire_gate_2', x: 252, z: 178, gateX: 238, gateZ: 178, rewardItem: 'elixir', rewardCount: 4, rewardMoney: 4000, label: '右翼の星封印を解いた！まんたんのくすり 4こと 4000円' },
  ],
  exits: [
    { x: 192, z: 314, r: 3.6, to: 'sanctum', tx: 274, tz: 154, label: 'テンキュウの せいどう' },
    { x: 192, z: 98, r: 3.4, to: 'ruins', tx: 256, tz: 112, label: 'こだい せいしょういせき' },
  ],
  people: [
    {
      key: 'sky_spire_sage', name: '天空塔の賢者 ソラ', model: 'chr_professor', x: 176, z: 274, face: 20, role: 'heal',
      lines: ['よくぞ「てんくうの そらとう」へ 辿り着いた！', '上昇気流リングに 飛びこみ、滑空や 飛行ライドで 頂上の 星龍へ 挑むがよい！ 回復してやろう。'],
    },
  ],
  herds: [
    { species: 'arashiwashi', level: 50, count: 2, x: 162, z: 222, behavior: 'territorial' },
    { species: 'birisuzume', level: 50, count: 2, x: 222, z: 222, behavior: 'territorial' },
    { species: 'mizusashi', level: 52, count: 2, x: 138, z: 204, behavior: 'docile' },
    { species: 'tonboryu', level: 54, count: 2, x: 246, z: 204, behavior: 'territorial' },
    { species: 'shidenka', level: 58, count: 1, x: 192, z: 188, behavior: 'territorial', boss: true, moves: ['rakurai', 'ikazuchi_ya', 'hikari_no_wa', 'kaze_kiri'] },
    { species: 'hoshiryu', level: 64, count: 1, x: 192, z: 112, behavior: 'territorial', boss: true, moves: ['hoshi_ryuusei', 'ryuu_tosshin', 'rune_hikari', 'hikari_no_wa'] },
  ],
  npcs: [
    {
      key: 'sky_spire_master', name: '天空塔主 アマツ', model: 'chr_trial_leader', role: 'leader', x: 192, z: 146, face: 0, aiLevel: 3, auto: false, prize: 12000,
      party: [{ species: 'arashiwashi', level: 56, heldItem: 'swift_feather' }, { species: 'amakakeru', level: 58, heldItem: 'focus_sash' }, { species: 'hoshiryu', level: 62, heldItem: 'life_orb' }],
      lines: ['大空を 制する 翼を持つ 者よ……この 天空塔の 頂で、最終試練を 受けよ！'],
      after: ['天晴れだ……！ 大地も 海も 大空も、すべてが きみの 翼の下に 開かれた！'],
    },
  ],
};

export const ZONES: Record<string, ZoneDef> = {
  town: ZONE_TOWN,
  field: ZONE_FIELD,
  harbor: ZONE_HARBOR,
  sea_cave: ZONE_SEA_CAVE,
  snow: ZONE_SNOW,
  volcano: ZONE_VOLCANO,
  sanctum: ZONE_SANCTUM,
  canyon: ZONE_CANYON,
  mist: ZONE_MIST,
  ruins: ZONE_RUINS,
  sky_spire: ZONE_SKY_SPIRE,
};

// ── 放牧牧場（町）＆ 属性フィールドギミック 12 か所 ──
ZONE_TOWN.ranchCenter = { x: 174, z: 146 };
ZONE_FIELD.gimmicks = [
  { id: 'gm_field_vine', kind: 'vine', x: 210, z: 175, reqTypes: ['fire', 'flying', 'steel', 'bug'], label: 'からみつる草壁', rewardItem: 'good_capsule', rewardQty: 3, rewardGold: 500 },
  { id: 'gm_field_rock', kind: 'boulder', x: 318, z: 240, reqTypes: ['fighting', 'water', 'ground', 'steel'], label: 'ひびわれた巨岩', rewardItem: 'vit_atk', rewardQty: 1, rewardGold: 600 },
];
ZONE_HARBOR.gimmicks = [
  { id: 'gm_harbor_rock', kind: 'boulder', x: 185, z: 165, reqTypes: ['fighting', 'water', 'ground', 'steel'], label: '潮に固まった岩塊', rewardItem: 'stealth_capsule', rewardQty: 2, rewardGold: 700 },
];
ZONE_SEA_CAVE.gimmicks = [
  { id: 'gm_sea_crystal', kind: 'crystal', x: 192, z: 190, reqTypes: ['electric', 'psychic', 'fairy'], label: '共鳴する青晶柱', rewardItem: 'tm_amagoi', rewardQty: 1, rewardGold: 1200 },
];
ZONE_SNOW.gimmicks = [
  { id: 'gm_snow_ice', kind: 'ice_wall', x: 205, z: 195, reqTypes: ['fire', 'fighting', 'steel'], label: '凍てついた氷壁', rewardItem: 'tm_kouri_ibuki', rewardQty: 1, rewardGold: 1200 },
];
ZONE_VOLCANO.gimmicks = [
  { id: 'gm_volc_rock', kind: 'boulder', x: 192, z: 188, reqTypes: ['fighting', 'water', 'ground', 'steel'], label: '黒曜石の塞ぎ岩', rewardItem: 'tm_nihonbare', rewardQty: 1, rewardGold: 1200 },
];
ZONE_SANCTUM.gimmicks = [
  { id: 'gm_sanc_seal', kind: 'dark_seal', x: 192, z: 202, reqTypes: ['ghost', 'dark', 'fairy', 'psychic'], label: '古の封印碑', rewardItem: 'choice_specs', rewardQty: 1, rewardGold: 1500 },
  { id: 'gm_sanc_vine', kind: 'vine', x: 162, z: 186, reqTypes: ['fire', 'flying', 'steel', 'bug'], label: '聖域の茨垣', rewardItem: 'vit_spa', rewardQty: 1, rewardGold: 900 },
];
ZONE_CANYON.gimmicks = [
  { id: 'gm_canyon_rock', kind: 'boulder', x: 256, z: 230, reqTypes: ['fighting', 'water', 'ground', 'steel'], label: '赤砂の大岩', rewardItem: 'tm_iwa_wana', rewardQty: 1, rewardGold: 1000 },
];
ZONE_MIST.gimmicks = [
  { id: 'gm_mist_seal', kind: 'dark_seal', x: 245, z: 250, reqTypes: ['ghost', 'dark', 'fairy', 'psychic'], label: '霧の結界石', rewardItem: 'tm_nemuri_uta', rewardQty: 1, rewardGold: 1200 },
];
ZONE_RUINS.gimmicks = [
  { id: 'gm_ruins_crystal', kind: 'crystal', x: 256, z: 245, reqTypes: ['electric', 'psychic', 'fairy'], label: '星晶の観測柱', rewardItem: 'tm_eleki_field', rewardQty: 1, rewardGold: 1400 },
];
ZONE_SKY_SPIRE.gimmicks = [
  { id: 'gm_sky_crystal', kind: 'crystal', x: 192, z: 196, reqTypes: ['electric', 'psychic', 'fairy'], label: '天翔の星碑', rewardItem: 'tm_hoshi_ryuusei', rewardQty: 1, rewardGold: 2000 },
];

export const ZONE_ORDER = ['town', 'field', 'harbor', 'sea_cave', 'snow', 'volcano', 'sanctum', 'canyon', 'mist', 'ruins', 'sky_spire'] as const;

/** 画面なしの 計測と テストで 使う、きまった 手持ち */
export const TEST_PARTY = [
  { species: 'bakedanu', level: 20 },
  { species: 'hiitachi', level: 20 },
  { species: 'namihashi', level: 20 },
];
