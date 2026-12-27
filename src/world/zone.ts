/**
 * ゾーン（フィールド 1 つ）の 地形を、コードと データから つくる（DESIGN §6.2）。
 * 高さは 2m 格子。土台の ノイズに、スタンプ（池・丘・平地）と 線（道）を 重ねる。
 * three.js には 依存しない（計算と 描画の 両方が 読む）。同じ 定義なら いつも 同じ 地形に なる。
 */
import { clamp, dcos, dsin, hash2 } from '../sim/math';
import type { FieldConfig, Ground, NpcDef, WeatherId, WildSpawn } from '../sim/state';

export interface Prop {
  kind: 'tree' | 'pine' | 'rock';
  x: number;
  z: number;
  /** 大きさの 倍率 */
  s: number;
  /** 向き（0〜1） */
  rot: number;
  /** 当たりの 半径 */
  r: number;
}

/** 建物（箱の 当たり。向きは 90 度きざみ。正面は +Z） */
export interface BuildingDef { model: string; x: number; z: number; rot: 0 | 90 | 180 | 270; w: number; d: number; s?: number }
/** 手で 置く 小物。r は 当たりの 半径（0 なら 通りぬけられる） */
export interface PlacedDef { model: string; x: number; z: number; rot?: number; s?: number; r?: number }
/** ほかの ゾーンへの 出入口 */
export interface ExitDef { x: number; z: number; r: number; to: string; tx: number; tz: number; label: string }
export type Role = 'talk' | 'heal' | 'shop' | 'box' | 'prof' | 'leader' | 'trainer';
/** 立っている 人 */
export interface PersonDef {
  key: string; name: string; model: string; x: number; z: number;
  /** 向き（度。0 で +Z） */
  face: number;
  role: Role;
  lines?: string[];
  /** 勝負の あとの せりふ */
  after?: string[];
  /** 色あい（同じ モデルを 別人に 見せる） */
  tint?: number;
}
export type BiomeId = 'meadow' | 'harbor' | 'snow' | 'volcano' | 'sanctum' | 'canyon' | 'mist' | 'ruins' | 'sea_cave' | 'sky_spire';
export interface TreasureDef {
  key: string;
  x: number;
  z: number;
  model?: string;
  item?: string;
  count?: number;
  money?: number;
  label: string;
}
export interface SpringDef { x: number; z: number }
/** ジャンプ台（乗ると (tx, tz) へ 大ジャンプする ショートカット） */
export interface JumpPadDef { x: number; z: number; tx: number; tz: number }
/** 上昇気流リング（入ると 大きく 舞い上がり 滑空・飛行ライドで 高台や 浮島へ 到達できる） */
export interface ThermalDef { x: number; z: number; r?: number; boostAlt: number; label?: string }
/** フィールド採集ノード（調べて クラフト素材を 手に入れる） */
export interface GatherDef { key: string; x: number; z: number; mat: string; count: number; label: string }
/** クリスタルスイッチ＆封印ゲート（調べると 封印を 解き 報酬を 獲得） */
export interface SwitchDef {
  key: string;
  x: number;
  z: number;
  gateX: number;
  gateZ: number;
  rewardItem?: string;
  rewardCount?: number;
  rewardMoney?: number;
  label: string;
}
/** 勝負を する 人（計算の 側の NpcDef に、見た目と せりふを 足した もの） */
export interface TrainerDef extends NpcDef {
  model: string; face?: number; role?: 'trainer' | 'leader';
  lines?: string[]; after?: string[]; prize: number; tint?: number;
  /** 勝った ときに もらえる あかしの フラグと 名前 */
  badge?: string; badgeName?: string;
}
export interface Person extends PersonDef { npc: number; y: number }
export interface Treasure extends TreasureDef { y: number }
export interface Spring extends SpringDef { y: number }
export interface JumpPad extends JumpPadDef { y: number; ty: number }
export interface Thermal { x: number; z: number; y: number; r: number; boostAlt: number; label: string }
export interface GatherNode extends GatherDef { y: number }
export interface Switch extends SwitchDef { y: number; gateY: number }

export type FieldGimmickKind = 'vine' | 'boulder' | 'ice_wall' | 'crystal' | 'dark_seal';
export interface FieldGimmickDef {
  id: string;
  kind: FieldGimmickKind;
  x: number;
  z: number;
  reqTypes: string[];
  label: string;
  rewardItem: string;
  rewardQty: number;
  rewardGold?: number;
}
export interface FieldGimmick extends FieldGimmickDef { y: number }

export interface ZoneDef {
  id: string;
  name: string;
  seed: number;
  size: number;
  kind: 'field' | 'town';
  biome?: BiomeId;
  /** バイオームの 天候（属性威力補正・環境パーティクル） */
  weather?: WeatherId;
  /** 推奨レベル帯 [最小, 最大]（地図に 表示） */
  levelRange?: [number, number];
  desc?: string;
  /** たき火（フィールド） */
  camp?: { x: number; z: number };
  /** 始まる 場所・全滅した ときに もどる 場所 */
  start: { x: number; z: number };
  home?: { x: number; z: number };
  /** 起伏の 強さ（1 が ふつう）と、ふちの 山の 幅 */
  relief?: number;
  rim?: number;
  /** 木の 多さ（1 が ふつう） */
  woods?: number;
  buildings?: BuildingDef[];
  placed?: PlacedDef[];
  /** 柵（折れ線に そって 並べる） */
  fences?: [number, number][][];
  exits?: ExitDef[];
  people?: PersonDef[];
  treasures?: TreasureDef[];
  springs?: SpringDef[];
  jumpPads?: JumpPadDef[];
  thermals?: ThermalDef[];
  gatherables?: GatherDef[];
  switches?: SwitchDef[];
  gimmicks?: FieldGimmickDef[];
  ranchCenter?: { x: number; z: number };
  warpStone?: { x: number; z: number };
  /** 曲 */
  bgm?: string;
  /** 池・くぼ地（深さ m） */
  basins: { x: number; z: number; r: number; depth: number }[];
  /** 丘 */
  hills: { x: number; z: number; r: number; h: number }[];
  /** 平らに ならす 場所 */
  flats: { x: number; z: number; r: number }[];
  /** 道（折れ線） */
  paths: [number, number][][];
  /** 野生の 群れ（中心と 数。位置は 歩ける 場所に ずらす） */
  herds: { species: string; level: number; count: number; x: number; z: number; behavior: 'territorial' | 'docile'; boss?: boolean; moves?: string[] }[];
  npcs: TrainerDef[];
}

export interface Placed { model: string; x: number; y: number; z: number; rot: number; s: number }

export interface Zone {
  def: ZoneDef;
  size: number;
  /** 高さの 格子の 1 マス（m） */
  cell: number;
  /** 格子の 1 辺の 点の 数 */
  n: number;
  heights: Float32Array;
  sea: number;
  heightAt(x: number, z: number): number;
  /** 道からの 距離（m。遠ければ 99） */
  pathDist(x: number, z: number): number;
  /** 森の 濃さ（0〜1） */
  forest(x: number, z: number): number;
  /** 草むら隠密（ステルス捕獲が 有利になる 茂み） */
  tallGrassAt(x: number, z: number): boolean;
  slopeAt(x: number, z: number): number;
  ground: Ground;
  props: Prop[];
  field: FieldConfig;
  /** 建物と 手置きの 小物（描画用。高さは 地面に 合わせて ある） */
  placed: Placed[];
  people: Person[];
  exits: ExitDef[];
  treasures: Treasure[];
  springs: Spring[];
  jumpPads: JumpPad[];
  thermals: Thermal[];
  gatherables: GatherNode[];
  switches: Switch[];
  gimmicks: FieldGimmick[];
  ranchCenter?: { x: number; z: number };
  buildings: BuildingBox[];
  surfaceAt(x: number, z: number): SurfaceKind;
  warpStone?: { x: number; y: number; z: number };
}

export type SurfaceKind = 'grass' | 'stone' | 'sand' | 'snow' | 'water' | 'rock';
export interface BuildingBox { x: number; z: number; hw: number; hd: number; h: number }

/** 値ノイズ（-1〜1）。四則演算だけで 書く */
function vnoise(x: number, z: number, seed: number): number {
  const xi = Math.floor(x), zi = Math.floor(z);
  const fx = x - xi, fz = z - zi;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const h = (a: number, b: number): number => hash2(a, b, seed) / 4294967295;
  const a = h(xi, zi), b = h(xi + 1, zi), c = h(xi, zi + 1), d = h(xi + 1, zi + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}

function falloff(d: number, r: number): number {
  if (d >= r) return 0;
  const t = d / r, k = 1 - t * t;
  return k * k;
}

function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax, vz = bz - az;
  const l2 = vx * vx + vz * vz;
  const t = l2 > 0 ? clamp(((px - ax) * vx + (pz - az) * vz) / l2, 0, 1) : 0;
  const dx = px - (ax + vx * t), dz = pz - (az + vz * t);
  return Math.sqrt(dx * dx + dz * dz);
}

export function buildZone(def: ZoneDef): Zone {
  const size = def.size, cell = 2, n = size / cell + 1;
  const heights = new Float32Array(n * n);
  const sea = 0;
  const seed = def.seed;
  const relief = def.relief ?? 1, rim = def.rim ?? 56, woods = def.woods ?? 1;

  const pathDist = (x: number, z: number): number => {
    let best = 99;
    for (const p of def.paths) {
      for (let i = 0; i + 1 < p.length; i++) {
        const d = segDist(x, z, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]);
        if (d < best) best = d;
      }
    }
    return best;
  };

  const raw = (x: number, z: number): number => {
    let h = 8 + relief * (6.5 * vnoise(x / 170, z / 170, seed) + 2.4 * vnoise(x / 55, z / 55, seed + 1) + 0.45 * vnoise(x / 13, z / 13, seed + 2));
    for (const b of def.basins) h -= b.depth * falloff(Math.sqrt((x - b.x) * (x - b.x) + (z - b.z) * (z - b.z)), b.r);
    for (const k of def.hills) {
      const d = Math.sqrt((x - k.x) * (x - k.x) + (z - k.z) * (z - k.z));
      h += k.h * falloff(d, k.r) * (1 + 0.25 * vnoise(x / 9, z / 9, seed + 3));
    }
    // ふちは 山で 囲む
    const edge = Math.min(x, z, size - x, size - z);
    if (edge < rim) { const t = 1 - edge / rim; h += 38 * t * t * (1 + 0.3 * vnoise(x / 20, z / 20, seed + 4)); }
    return h;
  };

  // 平地は、中心の 高さへ ならす
  const flatH = def.flats.map((f) => raw(f.x, f.z));
  const shaped = (x: number, z: number): number => {
    let h = raw(x, z);
    for (let i = 0; i < def.flats.length; i++) {
      const f = def.flats[i];
      const d = Math.sqrt((x - f.x) * (x - f.x) + (z - f.z) * (z - f.z));
      const k = d < f.r ? 1 : falloff(d - f.r, f.r * 0.8);
      h += (flatH[i] - h) * k;
    }
    // 道は 細かい でこぼこを へらす
    const pd = pathDist(x, z);
    if (pd < 4) h -= relief * 0.45 * vnoise(x / 13, z / 13, seed + 2) * (1 - pd / 4);
    return h;
  };

  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) heights[j * n + i] = shaped(i * cell, j * cell);

  const heightAt = (x: number, z: number): number => {
    const gx = clamp(x / cell, 0, n - 1.0001), gz = clamp(z / cell, 0, n - 1.0001);
    const i = Math.floor(gx), j = Math.floor(gz);
    const fx = gx - i, fz = gz - j;
    const a = heights[j * n + i], b = heights[j * n + i + 1], c = heights[(j + 1) * n + i], d = heights[(j + 1) * n + i + 1];
    // 描画の 三角形（格子の ななめの 分け方）と 同じ 面で 補う
    return fx + fz <= 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
  };

  const slopeAt = (x: number, z: number): number => {
    const e = 1.5;
    const dx = heightAt(x + e, z) - heightAt(x - e, z), dz = heightAt(x, z + e) - heightAt(x, z - e);
    return Math.sqrt(dx * dx + dz * dz) / (2 * e);
  };

  const forest = (x: number, z: number): number => clamp(0.5 + 0.9 * vnoise(x / 70, z / 70, seed + 9) + 0.3 * vnoise(x / 22, z / 22, seed + 10), 0, 1);

  // 歩ける 場所（1m 格子）：水の 中・急な 斜面・ふちは 歩けない
  const wn = size;
  const walk = new Uint8Array(wn * wn);
  const waterWalk = new Uint8Array(wn * wn);
  for (let j = 0; j < wn; j++) {
    for (let i = 0; i < wn; i++) {
      const x = i + 0.5, z = j + 0.5;
      const inside = x > 8 && z > 8 && x < size - 8 && z < size - 8;
      const h = heightAt(x, z);
      const gentle = slopeAt(x, z) < 0.95;
      walk[j * wn + i] = inside && h > sea - 0.25 && gentle ? 1 : 0;
      waterWalk[j * wn + i] = inside && (h <= sea + 0.1 || gentle) ? 1 : 0;
    }
  }
  const walkable = (x: number, z: number): boolean => {
    if (x < 0 || z < 0 || x >= size || z >= size) return false;
    return walk[Math.floor(z) * wn + Math.floor(x)] === 1;
  };
  const waterWalkable = (x: number, z: number): boolean => {
    if (x < 0 || z < 0 || x >= size || z >= size) return false;
    return waterWalk[Math.floor(z) * wn + Math.floor(x)] === 1;
  };
  const flyWalkable = (x: number, z: number): boolean => x > 10 && z > 10 && x < size - 10 && z < size - 10;
  const isWater = (x: number, z: number): boolean => heightAt(x, z) < sea + 0.05;

  // 草木と 岩（規則で 置く）
  const props: Prop[] = [];
  const rnd = (i: number, j: number, k: number): number => hash2(i, j, seed + 100 + k) / 4294967295;
  const clearOf = (x: number, z: number): boolean => {
    if (pathDist(x, z) < 4.5) return false;
    for (const f of def.flats) if ((x - f.x) * (x - f.x) + (z - f.z) * (z - f.z) < (f.r + 2) * (f.r + 2)) return false;
    for (const b of def.buildings ?? []) if (Math.abs(x - b.x) < b.w + 3 && Math.abs(z - b.z) < b.w + 3) return false;
    for (const q of def.placed ?? []) if ((x - q.x) * (x - q.x) + (z - q.z) * (z - q.z) < 9) return false;
    for (const e of def.exits ?? []) if ((x - e.x) * (x - e.x) + (z - e.z) * (z - e.z) < 64) return false;
    for (const q of def.people ?? []) if ((x - q.x) * (x - q.x) + (z - q.z) * (z - q.z) < 9) return false;
    for (const q of def.treasures ?? []) if ((x - q.x) * (x - q.x) + (z - q.z) * (z - q.z) < 12) return false;
    for (const q of def.springs ?? []) if ((x - q.x) * (x - q.x) + (z - q.z) * (z - q.z) < 16) return false;
    for (const q of def.jumpPads ?? []) {
      if ((x - q.x) * (x - q.x) + (z - q.z) * (z - q.z) < 16) return false;
      if ((x - q.tx) * (x - q.tx) + (z - q.tz) * (z - q.tz) < 16) return false;
    }
    for (const q of def.switches ?? []) {
      if ((x - q.x) * (x - q.x) + (z - q.z) * (z - q.z) < 16) return false;
      if ((x - q.gateX) * (x - q.gateX) + (z - q.gateZ) * (z - q.gateZ) < 25) return false;
    }
    if (def.warpStone && (x - def.warpStone.x) * (x - def.warpStone.x) + (z - def.warpStone.z) * (z - def.warpStone.z) < 16) return false;
    return true;
  };
  const step = 7;
  for (let j = 2; j < size / step - 2; j++) {
    for (let i = 2; i < size / step - 2; i++) {
      const x = (i + 0.15 + 0.7 * rnd(i, j, 0)) * step, z = (j + 0.15 + 0.7 * rnd(i, j, 1)) * step;
      if (!walkable(x, z) || heightAt(x, z) < sea + 0.9 || !clearOf(x, z)) continue;
      const f = forest(x, z);
      const p = rnd(i, j, 2);
      if (p < f * f * 0.95 * woods) {
        const pine = heightAt(x, z) > 15 || rnd(i, j, 5) < 0.22;
        props.push({ kind: pine ? 'pine' : 'tree', x, z, s: 0.8 + 0.6 * rnd(i, j, 3), rot: rnd(i, j, 4), r: 0.45 });
      } else if (p > 0.965 || (slopeAt(x, z) > 0.45 && p > 0.8)) {
        const s = 0.7 + 1.3 * rnd(i, j, 3);
        props.push({ kind: 'rock', x, z, s, rot: rnd(i, j, 4), r: 0.75 * s });
      }
    }
  }

  // 建物・手置きの 小物・柵・人
  const placed: Placed[] = [];
  /** 当たり：円（hw < 0）か、軸に そった 箱 */
  const obst: { x: number; z: number; r: number; hw: number; hd: number }[] = props.map((p) => ({ x: p.x, z: p.z, r: p.r, hw: -1, hd: 0 }));
  for (const b of def.buildings ?? []) {
    const k = b.s ?? 1, turned = b.rot === 90 || b.rot === 270;
    const hw = ((turned ? b.d : b.w) * k) / 2, hd = ((turned ? b.w : b.d) * k) / 2;
    obst.push({ x: b.x, z: b.z, r: Math.sqrt(hw * hw + hd * hd), hw, hd });
    // 建物は、足もとの いちばん 低い ところに 合わせて 置く（浮かない ように）
    const y = Math.min(heightAt(b.x - hw, b.z - hd), heightAt(b.x + hw, b.z - hd), heightAt(b.x - hw, b.z + hd), heightAt(b.x + hw, b.z + hd), heightAt(b.x, b.z));
    placed.push({ model: b.model, x: b.x, y: y - 0.05, z: b.z, rot: b.rot, s: k });
  }
  for (const q of def.placed ?? []) {
    placed.push({ model: q.model, x: q.x, y: heightAt(q.x, q.z), z: q.z, rot: q.rot ?? 0, s: q.s ?? 1 });
    if (q.r) obst.push({ x: q.x, z: q.z, r: q.r, hw: -1, hd: 0 });
  }
  for (const line of def.fences ?? []) {
    for (let i = 0; i + 1 < line.length; i++) {
      const [ax, az] = line[i], [bx, bz] = line[i + 1];
      const L = Math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az));
      const nseg = Math.max(1, Math.round(L / 2));
      const rot = (Math.atan2(-(bz - az), bx - ax) * 180) / Math.PI;
      for (let k = 0; k < nseg; k++) {
        const t = (k + 0.5) / nseg, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        placed.push({ model: 'prop_fence', x, y: heightAt(x, z), z, rot, s: L / nseg / 2 });
      }
      const nc = Math.max(1, Math.ceil(L));
      for (let k = 0; k <= nc; k++) { const t = k / nc; obst.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, r: 0.5, hw: -1, hd: 0 }); }
    }
  }
  const people: Person[] = [];
  for (const q of def.people ?? []) people.push({ ...q, npc: -1, y: heightAt(q.x, q.z) });
  for (const q of people) obst.push({ x: q.x, z: q.z, r: 0.5, hw: -1, hd: 0 });

  // 障害物を 8m の ます目に 入れて、近くだけを 調べる
  const B = 8, bn = Math.ceil(size / B);
  const buckets: number[][] = Array.from({ length: bn * bn }, () => []);
  obst.forEach((p, idx) => {
    const ex = (p.hw >= 0 ? p.hw : p.r) + 1.5, ez = (p.hw >= 0 ? p.hd : p.r) + 1.5;
    const i0 = Math.max(0, Math.floor((p.x - ex) / B)), i1 = Math.min(bn - 1, Math.floor((p.x + ex) / B));
    const j0 = Math.max(0, Math.floor((p.z - ez) / B)), j1 = Math.min(bn - 1, Math.floor((p.z + ez) / B));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) buckets[j * bn + i].push(idx);
  });
  const pushOut = (p: { x: number; z: number }, r: number): void => {
    const i = Math.floor(p.x / B), j = Math.floor(p.z / B);
    if (i < 0 || j < 0 || i >= bn || j >= bn) return;
    for (const idx of buckets[j * bn + i]) {
      const o = obst[idx];
      if (o.hw >= 0) {
        // 箱：いちばん 近い 点から 押し出す。中に 入っていたら、近い 辺へ
        const lx = p.x - o.x, lz = p.z - o.z;
        const cx = clamp(lx, -o.hw, o.hw), cz = clamp(lz, -o.hd, o.hd);
        const dx = lx - cx, dz = lz - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 > 0.000001) {
          const d = Math.sqrt(d2);
          p.x = o.x + cx + (dx / d) * r; p.z = o.z + cz + (dz / d) * r;
        } else {
          const px = o.hw - Math.abs(lx), pz = o.hd - Math.abs(lz);
          if (px < pz) p.x = o.x + (lx < 0 ? -1 : 1) * (o.hw + r);
          else p.z = o.z + (lz < 0 ? -1 : 1) * (o.hd + r);
        }
        continue;
      }
      const dx = p.x - o.x, dz = p.z - o.z;
      const need = o.r + r;
      const d2 = dx * dx + dz * dz;
      if (d2 >= need * need) continue;
      const d = Math.sqrt(d2);
      if (d < 0.0001) { p.x += need; continue; }
      p.x = o.x + (dx / d) * need; p.z = o.z + (dz / d) * need;
    }
  };
  const tallGrassAt = (x: number, z: number): boolean =>
    def.kind === 'field' && heightAt(x, z) > sea + 0.5 && pathDist(x, z) > 4.2 && forest(x, z) > 0.32;
  const ground: Ground = { walkable, waterWalkable, flyWalkable, isWater, tallGrassAt, pushOut };

  // 歩ける 場所へ ずらす（うずまきに 探す）
  const settle = (x: number, z: number): { x: number; z: number } => {
    for (let k = 0; k < 400; k++) {
      const ang = k * 2.4, r = Math.sqrt(k) * 0.9;
      const cx = x + r * dcos(ang), cz = z + r * dsin(ang);
      if (!walkable(cx, cz) || heightAt(cx, cz) < sea + 0.3) continue;
      const q = { x: cx, z: cz };
      pushOut(q, 0.8);
      if (walkable(q.x, q.z)) return q;
    }
    return { x, z };
  };

  const wild: WildSpawn[] = [];
  def.herds.forEach((h, group) => {
    for (let k = 0; k < h.count; k++) {
      const ang = (k / h.count) * 6.2832 + group, r = h.count > 1 ? 3 + (k % 2) * 1.5 : 0;
      const p = settle(h.x + r * dcos(ang), h.z + r * dsin(ang));
      wild.push({ species: h.species, level: h.level, x: p.x, z: p.z, group, behavior: h.behavior, boss: h.boss, moves: h.moves });
    }
  });
  const camp = def.camp ? settle(def.camp.x, def.camp.z) : undefined;
  const npcs: NpcDef[] = def.npcs.map((npc, i) => {
    const q = settle(npc.x, npc.z);
    people.push({
      key: npc.key ?? npc.name, name: npc.name, model: npc.model, x: q.x, z: q.z, face: npc.face ?? 0, role: npc.role ?? 'trainer',
      lines: npc.lines, after: npc.after, tint: npc.tint, npc: i, y: heightAt(q.x, q.z),
    });
    return { name: npc.name, x: q.x, z: q.z, party: npc.party, aiLevel: npc.aiLevel, key: npc.key ?? npc.name, auto: npc.auto, defeated: npc.defeated };
  });

  // フィールドの 宝箱・いやしの泉・ワープストーン・ジャンプ台・クリスタルスイッチを 配置
  const treasures: Treasure[] = (def.treasures ?? []).map((t) => {
    const q = settle(t.x, t.z);
    const y = heightAt(q.x, q.z);
    placed.push({ model: t.model ?? 'prop_chest', x: q.x, y, z: q.z, rot: 0, s: 1.05 });
    return { ...t, x: q.x, z: q.z, y };
  });
  const springs: Spring[] = (def.springs ?? []).map((s) => {
    const q = settle(s.x, s.z);
    const y = heightAt(q.x, q.z);
    placed.push({ model: 'prop_healing_spring', x: q.x, y, z: q.z, rot: 0, s: 1.15 });
    return { x: q.x, z: q.z, y };
  });
  const jumpPads: JumpPad[] = (def.jumpPads ?? []).map((jp) => {
    const q = settle(jp.x, jp.z);
    const tq = settle(jp.tx, jp.tz);
    const y = heightAt(q.x, q.z);
    const ty = heightAt(tq.x, tq.z);
    placed.push({ model: 'prop_jump_pad', x: q.x, y, z: q.z, rot: 0, s: 1.15 });
    return { x: q.x, z: q.z, y, tx: tq.x, tz: tq.z, ty };
  });
  const switches: Switch[] = (def.switches ?? []).map((sw) => {
    const q = settle(sw.x, sw.z);
    const gq = settle(sw.gateX, sw.gateZ);
    const y = heightAt(q.x, q.z);
    const gateY = heightAt(gq.x, gq.z);
    placed.push({ model: 'prop_crystal_switch', x: q.x, y, z: q.z, rot: 0, s: 1.15 });
    placed.push({ model: 'prop_locked_gate', x: gq.x, y: gateY, z: gq.z, rot: 0, s: 1.25 });
    return { ...sw, x: q.x, z: q.z, y, gateX: gq.x, gateZ: gq.z, gateY };
  });
  const thermals: Thermal[] = (def.thermals ?? []).map((th) => {
    const q = heightAt(th.x, th.z) < sea + 0.2 ? { x: th.x, z: th.z } : settle(th.x, th.z);
    const y = Math.max(sea, heightAt(q.x, q.z));
    return { x: q.x, z: q.z, y, r: th.r ?? 3.6, boostAlt: th.boostAlt, label: th.label ?? '上昇気流' };
  });

  // フィールド採集ノード（明示配置 ＋ バイオーム別の自動生成 6 箇所）
  const BIOME_MATS: Record<string, [string, string][]> = {
    meadow: [['mat_herb', 'やくそうの葉'], ['mat_berry', 'あまい木の実']],
    harbor: [['mat_shell', 'しんじゅ貝'], ['mat_ore', 'せいれい鉱石']],
    sea_cave: [['mat_shell', 'しんじゅ貝'], ['mat_crystal', 'ひかりの欠片']],
    snow: [['mat_crystal', 'ひかりの欠片'], ['mat_herb', 'やくそうの葉']],
    volcano: [['mat_ore', 'せいれい鉱石'], ['mat_crystal', 'ひかりの欠片']],
    canyon: [['mat_ore', 'せいれい鉱石'], ['mat_feather', 'かぜの羽']],
    mist: [['mat_herb', 'やくそうの葉'], ['mat_feather', 'かぜの羽']],
    sanctum: [['mat_crystal', 'ひかりの欠片'], ['mat_feather', 'かぜの羽']],
    ruins: [['mat_crystal', 'ひかりの欠片'], ['mat_ore', 'せいれい鉱石']],
    sky_spire: [['mat_feather', 'かぜの羽'], ['mat_crystal', 'ひかりの欠片']],
  };
  const gatherables: GatherNode[] = (def.gatherables ?? []).map((g) => {
    const q = settle(g.x, g.z);
    return { ...g, x: q.x, z: q.z, y: heightAt(q.x, q.z) };
  });
  if (def.kind === 'field') {
    const pool = BIOME_MATS[def.biome ?? 'meadow'] ?? BIOME_MATS.meadow;
    const cx = camp?.x ?? size * 0.5, cz = camp?.z ?? size * 0.5;
    for (let k = 0; k < 6; k++) {
      const ang = (k / 6) * 6.2832 + (hash2(k, seed, 31) % 100) * 0.01;
      const dist = 22 + (hash2(k, seed, 47) % 42);
      const q = settle(cx + dcos(ang) * dist, cz + dsin(ang) * dist);
      const [mat, label] = pool[k % pool.length];
      gatherables.push({
        key: `${def.id}_mat_${k}`, x: q.x, z: q.z, y: heightAt(q.x, q.z),
        mat, count: 2 + (k % 2), label,
      });
    }
  }

  const gimmicks: FieldGimmick[] = (def.gimmicks ?? []).map((gm) => {
    const q = settle(gm.x, gm.z);
    return { ...gm, x: q.x, z: q.z, y: heightAt(q.x, q.z) };
  });

  let warpStone: { x: number; y: number; z: number } | undefined;
  if (def.warpStone) {
    const q = settle(def.warpStone.x, def.warpStone.z);
    const y = heightAt(q.x, q.z);
    placed.push({ model: 'prop_warp_stone', x: q.x, y, z: q.z, rot: 0, s: 1.1 });
    warpStone = { x: q.x, y, z: q.z };
  }

  const buildings: BuildingBox[] = (def.buildings ?? []).map((b) => {
    const rot90 = b.rot === 90 || b.rot === 270;
    return {
      x: b.x,
      z: b.z,
      hw: (rot90 ? b.d : b.w) * 0.5,
      hd: (rot90 ? b.w : b.d) * 0.5,
      h: 7.2 * (b.s ?? 1),
    };
  });
  const surfaceAt = (x: number, z: number): SurfaceKind => {
    const h = heightAt(x, z);
    if (h < sea + 0.05) return 'water';
    const b = def.biome ?? 'meadow';
    if (b === 'snow' && h > 4) return 'snow';
    if (def.kind === 'town' && pathDist(x, z) < 3.6) return 'stone';
    if (h < 1.6 || b === 'harbor') return 'sand';
    if (slopeAt(x, z) > 0.48 || h > 24 || b === 'volcano' || b === 'canyon' || b === 'ruins' || b === 'sea_cave') return 'rock';
    return 'grass';
  };

  return {
    def, size, cell, n, heights, sea, heightAt, pathDist, forest, tallGrassAt, slopeAt, ground, props,
    field: { camp, start: settle(def.start.x, def.start.z), home: def.home ? settle(def.home.x, def.home.z) : undefined, wild, npcs },
    placed, people, exits: def.exits ?? [], treasures, springs, jumpPads, thermals, gatherables, switches,
    gimmicks, ranchCenter: def.ranchCenter, buildings, surfaceAt, warpStone,
  };
}
