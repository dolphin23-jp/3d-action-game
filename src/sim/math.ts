/**
 * 計算（sim）の中で使う数学。
 * ブラウザ（JavaScriptCore）と Node（V8）で 1 ビットも違わない結果にするため、
 * 四則演算と Math.sqrt / floor / abs / min / max だけで書く（Math.sin などは使わない。DESIGN §5）。
 */

export interface Rng { s: number }

export function rngCreate(seed: number): Rng {
  return { s: seed >>> 0 || 1 };
}

/** 0 以上 1 未満（mulberry32） */
export function rngNext(r: Rng): number {
  r.s = (r.s + 0x6d2b79f5) >>> 0;
  let t = r.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** lo 以上 hi 以下の整数 */
export function rngInt(r: Rng, lo: number, hi: number): number {
  return lo + Math.floor(rngNext(r) * (hi - lo + 1));
}

export const PI = 3.141592653589793;
const TWO_PI = PI * 2;
const HALF_PI = PI / 2;

/** sin（ラジアン）。多項式で求める */
export function dsin(x: number): number {
  // -PI〜PI に たたむ
  x = x - TWO_PI * Math.floor((x + PI) / TWO_PI);
  // -PI/2〜PI/2 に 折り返す
  if (x > HALF_PI) x = PI - x;
  else if (x < -HALF_PI) x = -PI - x;
  const x2 = x * x;
  return x * (1 + x2 * (-1 / 6 + x2 * (1 / 120 + x2 * (-1 / 5040 + x2 * (1 / 362880 + x2 * (-1 / 39916800))))));
}

export function dcos(x: number): number {
  return dsin(x + HALF_PI);
}

export function sinDeg(d: number): number { return dsin((d * PI) / 180); }
export function cosDeg(d: number): number { return dcos((d * PI) / 180); }

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function len(x: number, z: number): number {
  return Math.sqrt(x * x + z * z);
}

export function dist(ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az;
  return Math.sqrt(dx * dx + dz * dz);
}

/** 文字列や数の列から 32 ビットの ハッシュを つくる（状態の 比較・地形の 乱数） */
export function hash2(x: number, y: number, seed: number): number {
  let h = (Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

export function mixHash(h: number, v: number): number {
  // v は 小数も 来るので 1/1024 の 刻みで 整数に する
  const i = Math.floor(v * 1024) | 0;
  h = Math.imul(h ^ i, 0x01000193) >>> 0;
  return (h ^ (h >>> 13)) >>> 0;
}
