/**
 * パイロット用の フィールド（P0-1・P0-2）。名前は 仮。
 * 512m 四方。まんなかに たき火、西に 池、東に 岩山、南東の くぼ地に ヌシ。
 */
import type { ZoneDef } from './zone';

export const ZONE_PILOT: ZoneDef = {
  id: 'pilot',
  name: 'ためしの はら',
  seed: 20261222,
  size: 512,
  camp: { x: 256, z: 270 },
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
  ],
  paths: [
    [[256, 270], [276, 250], [296, 236], [330, 224], [356, 216]],
    [[256, 270], [236, 288], [214, 302], [200, 286], [196, 268]],
    [[256, 270], [286, 290], [326, 310], [366, 322], [402, 332]],
    [[256, 270], [254, 236], [250, 200], [248, 178]],
  ],
  herds: [
    { species: 'kororin', level: 14, count: 3, x: 296, z: 236, behavior: 'territorial' },
    { species: 'kanoko', level: 15, count: 3, x: 326, z: 300, behavior: 'docile' },
    { species: 'numapyon', level: 15, count: 2, x: 198, z: 262, behavior: 'territorial' },
    { species: 'chikari', level: 15, count: 3, x: 248, z: 184, behavior: 'territorial' },
    { species: 'pokapii', level: 16, count: 2, x: 352, z: 214, behavior: 'territorial' },
    { species: 'jariko', level: 16, count: 2, x: 366, z: 226, behavior: 'docile' },
    { species: 'watabo', level: 13, count: 3, x: 270, z: 284, behavior: 'docile' },
    { species: 'runemask', level: 17, count: 1, x: 292, z: 268, behavior: 'docile' },
    { species: 'moushishi', level: 23, count: 1, x: 402, z: 332, behavior: 'territorial' },
  ],
  npcs: [
    {
      name: 'みならい トレーナー', x: 214, z: 302, aiLevel: 2,
      party: [{ species: 'tsumujidori', level: 19 }, { species: 'dontsuku', level: 19 }, { species: 'kamakko', level: 20 }],
    },
  ],
};

export const PLAYER_PARTY = [
  { species: 'bakedanu', level: 20 },
  { species: 'hiitachi', level: 20 },
  { species: 'namihashi', level: 20 },
];
