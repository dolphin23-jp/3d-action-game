/**
 * ゾーン（フィールド 1 つ）の 地形を、コードと データから つくる（DESIGN §6.2）。
 * 高さは 2m 格子。土台の ノイズに、スタンプ（池・丘・平地）と 線（道）を 重ねる。
 * three.js には 依存しない（計算と 描画の 両方が 読む）。同じ 定義なら いつも 同じ 地形に なる。
 */
import { clamp, dcos, dsin, hash2 } from '../sim/math';
import type { FieldConfig, Ground, NpcDef, WildSpawn } from '../sim/state';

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

export interface ZoneDef {
  id: string;
  name: string;
  seed: number;
  size: number;
  camp: { x: number; z: number };
  /** 池・くぼ地（深さ m） */
  basins: { x: number; z: number; r: number; depth: number }[];
  /** 丘 */
  hills: { x: number; z: number; r: number; h: number }[];
  /** 平らに ならす 場所 */
  flats: { x: number; z: number; r: number }[];
  /** 道（折れ線） */
  paths: [number, number][][];
  /** 野生の 群れ（中心と 数。位置は 歩ける 場所に ずらす） */
  herds: { species: string; level: number; count: number; x: number; z: number; behavior: 'territorial' | 'docile' }[];
  npcs: NpcDef[];
}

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
  slopeAt(x: number, z: number): number;
  ground: Ground;
  props: Prop[];
  field: FieldConfig;
}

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
    let h = 8 + 6.5 * vnoise(x / 170, z / 170, seed) + 2.4 * vnoise(x / 55, z / 55, seed + 1) + 0.45 * vnoise(x / 13, z / 13, seed + 2);
    for (const b of def.basins) h -= b.depth * falloff(Math.sqrt((x - b.x) * (x - b.x) + (z - b.z) * (z - b.z)), b.r);
    for (const k of def.hills) {
      const d = Math.sqrt((x - k.x) * (x - k.x) + (z - k.z) * (z - k.z));
      h += k.h * falloff(d, k.r) * (1 + 0.25 * vnoise(x / 9, z / 9, seed + 3));
    }
    // ふちは 山で 囲む
    const edge = Math.min(x, z, size - x, size - z);
    if (edge < 56) { const t = 1 - edge / 56; h += 38 * t * t * (1 + 0.3 * vnoise(x / 20, z / 20, seed + 4)); }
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
    if (pd < 4) h -= 0.45 * vnoise(x / 13, z / 13, seed + 2) * (1 - pd / 4);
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
  for (let j = 0; j < wn; j++) {
    for (let i = 0; i < wn; i++) {
      const x = i + 0.5, z = j + 0.5;
      const ok = heightAt(x, z) > sea - 0.25 && slopeAt(x, z) < 0.95 && x > 8 && z > 8 && x < size - 8 && z < size - 8;
      walk[j * wn + i] = ok ? 1 : 0;
    }
  }
  const walkable = (x: number, z: number): boolean => {
    if (x < 0 || z < 0 || x >= size || z >= size) return false;
    return walk[Math.floor(z) * wn + Math.floor(x)] === 1;
  };

  // 草木と 岩（規則で 置く）
  const props: Prop[] = [];
  const rnd = (i: number, j: number, k: number): number => hash2(i, j, seed + 100 + k) / 4294967295;
  const clearOf = (x: number, z: number): boolean => {
    if (pathDist(x, z) < 4.5) return false;
    for (const f of def.flats) if ((x - f.x) * (x - f.x) + (z - f.z) * (z - f.z) < (f.r + 2) * (f.r + 2)) return false;
    return true;
  };
  const step = 7;
  for (let j = 2; j < size / step - 2; j++) {
    for (let i = 2; i < size / step - 2; i++) {
      const x = (i + 0.15 + 0.7 * rnd(i, j, 0)) * step, z = (j + 0.15 + 0.7 * rnd(i, j, 1)) * step;
      if (!walkable(x, z) || heightAt(x, z) < sea + 0.9 || !clearOf(x, z)) continue;
      const f = forest(x, z);
      const p = rnd(i, j, 2);
      if (p < f * f * 0.95) {
        const pine = heightAt(x, z) > 15 || rnd(i, j, 5) < 0.22;
        props.push({ kind: pine ? 'pine' : 'tree', x, z, s: 0.8 + 0.6 * rnd(i, j, 3), rot: rnd(i, j, 4), r: 0.45 });
      } else if (p > 0.965 || (slopeAt(x, z) > 0.45 && p > 0.8)) {
        const s = 0.7 + 1.3 * rnd(i, j, 3);
        props.push({ kind: 'rock', x, z, s, rot: rnd(i, j, 4), r: 0.75 * s });
      }
    }
  }

  // 障害物を 8m の ます目に 入れて、近くだけを 調べる
  const B = 8, bn = Math.ceil(size / B);
  const buckets: number[][] = Array.from({ length: bn * bn }, () => []);
  props.forEach((p, idx) => {
    const i0 = Math.max(0, Math.floor((p.x - p.r - 1.5) / B)), i1 = Math.min(bn - 1, Math.floor((p.x + p.r + 1.5) / B));
    const j0 = Math.max(0, Math.floor((p.z - p.r - 1.5) / B)), j1 = Math.min(bn - 1, Math.floor((p.z + p.r + 1.5) / B));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) buckets[j * bn + i].push(idx);
  });
  const pushOut = (p: { x: number; z: number }, r: number): void => {
    const i = Math.floor(p.x / B), j = Math.floor(p.z / B);
    if (i < 0 || j < 0 || i >= bn || j >= bn) return;
    for (const idx of buckets[j * bn + i]) {
      const o = props[idx];
      const dx = p.x - o.x, dz = p.z - o.z;
      const need = o.r + r;
      const d2 = dx * dx + dz * dz;
      if (d2 >= need * need) continue;
      const d = Math.sqrt(d2);
      if (d < 0.0001) { p.x += need; continue; }
      p.x = o.x + (dx / d) * need; p.z = o.z + (dz / d) * need;
    }
  };
  const ground: Ground = { walkable, pushOut };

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
      wild.push({ species: h.species, level: h.level, x: p.x, z: p.z, group, behavior: h.behavior });
    }
  });
  const camp = settle(def.camp.x, def.camp.z);
  const npcs = def.npcs.map((npc) => ({ ...npc, ...settle(npc.x, npc.z) }));

  return {
    def, size, cell, n, heights, sea, heightAt, pathDist, forest, slopeAt, ground, props,
    field: { camp, wild, npcs },
  };
}
