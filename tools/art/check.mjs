#!/usr/bin/env node
// アート素材の検品（docs/ART_PIPELINE.md §5・§7）。
//
// 使い方:
//   node tools/art/check.mjs                         art/jobs/*.yaml をぜんぶ読み、納品ずみの素材を調べる
//   node tools/art/check.mjs <glb> [--job <yaml>]    1 ファイルだけ調べる
//   どちらも --json で結果を JSON で出す。不合格が 1 つでもあれば終了コード 1。
//
// 依存は Node の標準と yaml だけ。.glb は自前で読む（three.js は使わない）。
// 中身は関数として export し、CLI は末尾の薄い包みだけにする（tests/art_check.test.ts が関数を直接よぶ）。

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse as parseYaml } from 'yaml';

// ───────────────────────── 決まりごと（数値は ART_PIPELINE.md §5.2。仮） ─────────────────────────

/** 発注書の状態（§3）。左から右へ進む。rejected は理由を書き足して ordered に戻す */
export const STATUSES = ['ordered', 'concept', 'delivered', 'checked', 'accepted', 'rejected'];
/** 納品物があるはずの状態 */
const DELIVERED = new Set(['delivered', 'checked', 'accepted']);

export const KINDS = ['style', 'monster', 'character', 'prop', 'prop_set', 'building', 'texture', 'ui', 'portrait', 'effect'];
/** モデル（.glb）を納める種別と、public/models/ の下のフォルダ名 */
export const MODEL_DIR = { monster: 'monster', character: 'character', prop: 'prop', prop_set: 'prop', building: 'building' };

export const SIZE_CLASSES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
export const ARCHETYPES = ['biped', 'quadruped', 'bird', 'serpent', 'floater', 'blob'];
/** 足もとが地面から浮いていてよい類型（原点は地面のまま） */
const HOVER_ARCHETYPES = new Set(['floater', 'bird']);
export const ROUTES = ['X', 'Y', 'Z'];
/** 前作の 18 タイプ（Samplegame/src/data/types.ts） */
export const TYPE_IDS = [
  'normal', 'fire', 'water', 'grass', 'electric', 'ice', 'fighting', 'poison', 'ground',
  'flying', 'psychic', 'bug', 'rock', 'ghost', 'dragon', 'dark', 'steel', 'fairy',
];

export const LIMITS = {
  /** ファイルの大きさの上限（仮）。ヌシ（発注書に boss: true）は 4MB */
  fileBytes: 2 * 1024 * 1024,
  fileBytesBoss: 4 * 1024 * 1024,
  /** テクスチャの枚数の上限（ベースカラー 1 枚） */
  maxTextures: 1,
  /** モンスター: サイズクラスごとの三角形と、テクスチャの一辺 */
  monster: {
    // 2026-12-23：三面図からの 生成（ルート Y′。約 8,000 三角形・1024）に 合わせて 引き上げた。
    // 遠くの 個体は、ゲーム側が 読みこみ時に 作る 軽い 形（約 3 割）で 描く（src/render/models.ts）
    XS: { tris: 8000, tex: 1024 },
    S: { tris: 8000, tex: 1024 },
    M: { tris: 8000, tex: 1024 },
    L: { tris: 10000, tex: 1024 },
    XL: { tris: 12000, tex: 1024 },
    XXL: { tris: 12000, tex: 1024 },
  },
  /** ヌシの三角形 */
  bossTris: 15000,
  /** そのほかの種別（テクスチャの一辺は規格に数字がないので仮に決めた） */
  character: { tris: 8000, tex: 1024 },
  prop: { tris: 1500, tex: 512 },
  building: { tris: 4000, tex: 1024 },
  /** 発注書なしで 1 ファイルを調べるときの目安 */
  fallback: { tris: 8000, tex: 1024 },
};

export const TOLERANCE = {
  /** 高さ: 発注書の height_m の ±10% */
  height: 0.10,
  /** 足もと: y=0 から 高さの ±5% */
  foot: 0.05,
  /** 浮く高さ（発注書に hover_m があるとき）: 高さの ±10% */
  hover: 0.10,
  /** XZ の中心: 横のいちばん長い辺に対する割合。尾が後ろへ伸びる体型があるので Z はゆるめ */
  centerX: 0.15,
  centerZ: 0.25,
  /** 回転・拡大縮小が「適用ずみ」とみなす誤差 */
  trs: 1e-4,
};

/** 部位の決まった名前（§5.5）。leg_L・leg_R（二足の脚）と tuft_L・tuft_R・tuft_01〜 は本ツールで足した */
const PART_NAME = /^(body|head|jaw|arm_(L|R)|leg_(L|R|FL|FR|BL|BR)|wing_(L|R)|tail_\d{2}|tuft(_(L|R|\d{2}))?)$/;
export const SOCKET_NAMES = ['mouth', 'overhead', 'hit_center', 'ground'];
/** 動きの決まった名前（§5.5） */
export const ANIMATION_NAMES = ['idle', 'move', 'attack_a', 'attack_b', 'special', 'hit', 'faint'];
/** 名前の決まり（§5.1）。左右と前後を表す大文字の区切り（_L・_R・_FL・_FR・_BL・_BR）だけは許す（§5.5 の名前がそうなっているため） */
const NAME_RULE = /^[a-z0-9]+(_([a-z0-9]+|L|R|FL|FR|BL|BR))*$/;
const ID_RULE = /^[a-z0-9]+(_[a-z0-9]+)*$/;

export function isValidName(name) {
  return typeof name === 'string' && NAME_RULE.test(name);
}

// ───────────────────────── .glb を読む ─────────────────────────

const GLB_MAGIC = 0x46546c67; // 'glTF'
const CHUNK_JSON = 0x4e4f534a; // 'JSON'
const CHUNK_BIN = 0x004e4942; // 'BIN\0'

/**
 * .glb を JSON と BIN に分ける。形式がおかしければ Error を投げる。
 * @param {Uint8Array} bytes
 */
export function parseGlb(bytes) {
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (buf.length < 12) throw new Error('ファイルが短すぎる（.glb のヘッダは 12 バイト）');
  if (buf.readUInt32LE(0) !== GLB_MAGIC) throw new Error('.glb ではない（先頭が "glTF" でない）');
  const version = buf.readUInt32LE(4);
  if (version !== 2) throw new Error(`glTF の版が 2 ではない（${version}）`);
  const length = buf.readUInt32LE(8);
  if (length > buf.length) throw new Error(`ファイルが途中で切れている（ヘッダの長さ ${length}、実際 ${buf.length}）`);

  let json = null;
  let bin = null;
  let off = 12;
  while (off + 8 <= length) {
    const chunkLength = buf.readUInt32LE(off);
    const chunkType = buf.readUInt32LE(off + 4);
    const start = off + 8;
    const end = start + chunkLength;
    if (end > length) throw new Error('チャンクがファイルの長さをこえている');
    if (chunkType === CHUNK_JSON && json === null) {
      try {
        json = JSON.parse(buf.toString('utf8', start, end));
      } catch (e) {
        throw new Error(`JSON チャンクが読めない（${e.message}）`);
      }
    } else if (chunkType === CHUNK_BIN && bin === null) {
      bin = buf.subarray(start, end);
    }
    off = end;
  }
  if (json === null) throw new Error('JSON チャンクがない');
  if (json.asset?.version !== '2.0') throw new Error(`asset.version が "2.0" ではない（${json.asset?.version}）`);
  return { json, bin, length };
}

/**
 * 画像の先頭から形式と大きさを読む（PNG・JPEG・WebP・KTX2）。読めなければ null。
 * @param {Uint8Array} bytes
 */
export function imageSize(bytes) {
  const b = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // PNG: 8 バイトの印 → IHDR（幅と高さは 16・20 バイト目から、ビッグエンディアン）
  if (b.length >= 24 && b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a) {
    return { format: 'png', width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  }
  // JPEG: SOF の区切りを探す
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let off = 2;
    while (off + 9 < b.length) {
      if (b[off] !== 0xff) { off++; continue; }
      const marker = b[off + 1];
      if (marker === 0xff) { off++; continue; } // 埋め草
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) { off += 2; continue; } // 長さのない区切り
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { format: 'jpeg', width: b.readUInt16BE(off + 7), height: b.readUInt16BE(off + 5) };
      }
      off += 2 + b.readUInt16BE(off + 2);
    }
    return null;
  }
  // WebP: RIFF....WEBP のあとに VP8 / VP8L / VP8X
  if (b.length >= 30 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const tag = b.toString('latin1', 12, 16);
    if (tag === 'VP8 ') {
      return { format: 'webp', width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    }
    if (tag === 'VP8L') {
      const bits = b.readUInt32LE(21);
      return { format: 'webp', width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    if (tag === 'VP8X') {
      return { format: 'webp', width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
    }
    return null;
  }
  // KTX2（GPU 向けの圧縮。DESIGN.md §8.3 で使うかもしれない）
  if (b.length >= 28 && b.readUInt32BE(0) === 0xab4b5458 && b.readUInt32BE(4) === 0x203230bb) {
    return { format: 'ktx2', width: b.readUInt32LE(20), height: b.readUInt32LE(24) };
  }
  return null;
}

// ───────────────────────── 行列（列優先の 4×4。glTF と同じ） ─────────────────────────

const COMPONENT_BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPE_WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/**
 * アクセサの中身を数の配列で読む。読めない形（sparse・圧縮・外のバッファ・長さ不足）なら null。
 */
function readAccessor(json, bin, index) {
  const a = json.accessors?.[index];
  if (!a || a.bufferView === undefined || a.sparse || !bin) return null;
  const v = json.bufferViews?.[a.bufferView];
  if (!v || (v.buffer ?? 0) !== 0 || json.buffers?.[0]?.uri) return null;
  const width = TYPE_WIDTH[a.type];
  const size = COMPONENT_BYTES[a.componentType];
  if (!width || !size) return null;
  const stride = v.byteStride ?? width * size;
  const start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  if (a.count > 0 && start + stride * (a.count - 1) + width * size > bin.length) return null;
  const out = new Array(a.count * width);
  for (let i = 0; i < a.count; i++) {
    for (let c = 0; c < width; c++) {
      const o = start + i * stride + c * size;
      out[i * width + c] = a.componentType === 5126 ? bin.readFloatLE(o)
        : a.componentType === 5125 ? bin.readUInt32LE(o)
          : a.componentType === 5123 ? bin.readUInt16LE(o)
            : a.componentType === 5122 ? bin.readInt16LE(o)
              : a.componentType === 5121 ? bin.readUInt8(o) : bin.readInt8(o);
    }
  }
  return out;
}

/** 三角形の向き（頂点の並び）と法線が逆になっている数。調べられなければ null */
function countFlipped(json, bin, prim) {
  if ((prim.mode ?? 4) !== 4 || prim.attributes?.NORMAL === undefined || prim.extensions) return null;
  const pos = readAccessor(json, bin, prim.attributes.POSITION);
  const nor = readAccessor(json, bin, prim.attributes.NORMAL);
  if (!pos || !nor) return null;
  const idx = prim.indices !== undefined ? readAccessor(json, bin, prim.indices) : null;
  if (prim.indices !== undefined && !idx) return null;
  const n = idx ? idx.length : pos.length / 3;
  let flipped = 0, tested = 0;
  for (let t = 0; t + 2 < n; t += 3) {
    const a = (idx ? idx[t] : t) * 3, b = (idx ? idx[t + 1] : t + 1) * 3, c = (idx ? idx[t + 2] : t + 2) * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const gx = uy * vz - uz * vy, gy = uz * vx - ux * vz, gz = ux * vy - uy * vx;
    const d = gx * (nor[a] + nor[b] + nor[c]) + gy * (nor[a + 1] + nor[b + 1] + nor[c + 1]) + gz * (nor[a + 2] + nor[b + 2] + nor[c + 2]);
    if (!Number.isFinite(d) || d === 0) continue;
    tested++;
    if (d < 0) flipped++;
  }
  return { flipped, tested };
}

function mat4Mul(a, b) {
  const out = new Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = s;
    }
  }
  return out;
}

function mat4FromTRS(t = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) {
  const [x, y, z, w] = q;
  const xx = x * x, yy = y * y, zz = z * z;
  const xy = x * y, xz = x * z, yz = y * z;
  const wx = w * x, wy = w * y, wz = w * z;
  return [
    (1 - 2 * (yy + zz)) * s[0], 2 * (xy + wz) * s[0], 2 * (xz - wy) * s[0], 0,
    2 * (xy - wz) * s[1], (1 - 2 * (xx + zz)) * s[1], 2 * (yz + wx) * s[1], 0,
    2 * (xz + wy) * s[2], 2 * (yz - wx) * s[2], (1 - 2 * (xx + yy)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}

function transformPoint(m, p) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ];
}

function localMatrix(node) {
  if (Array.isArray(node.matrix) && node.matrix.length === 16) return node.matrix;
  return mat4FromTRS(node.translation, node.rotation, node.scale);
}

/** ノードの回転・拡大縮小が 0・1（適用ずみ）か */
function hasUnappliedTransform(node) {
  const eps = TOLERANCE.trs;
  if (Array.isArray(node.matrix) && node.matrix.length === 16) {
    const m = node.matrix;
    const want = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const got = [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]];
    return got.some((v, i) => Math.abs(v - want[i]) > eps);
  }
  const q = node.rotation;
  if (q && (Math.abs(q[0]) > eps || Math.abs(q[1]) > eps || Math.abs(q[2]) > eps || Math.abs(Math.abs(q[3]) - 1) > eps)) return true;
  const s = node.scale;
  if (s && s.some((v) => Math.abs(v - 1) > eps)) return true;
  return false;
}

// ───────────────────────── .glb の中身を数える ─────────────────────────

/**
 * 三角形・箱・テクスチャ・材質・ノードの名前をまとめて調べる（合否はまだ付けない）。
 * @param {Uint8Array} bytes
 */
export function inspectGlb(bytes) {
  const { json, bin } = parseGlb(bytes);
  const nodes = json.nodes ?? [];
  const meshes = json.meshes ?? [];
  const accessors = json.accessors ?? [];
  const notes = []; // 数えるあいだに見つけた { code, message }

  // データの長さのつじつま。ここが合わないと、検品は通ってもゲーム側の読みこみで落ちる
  const views = json.bufferViews ?? [];
  const binLength = bin ? bin.length : 0;
  const broken = [];
  views.forEach((v, i) => {
    if ((v.buffer ?? 0) === 0 && !json.buffers?.[0]?.uri && (v.byteOffset ?? 0) + (v.byteLength ?? 0) > binLength) {
      broken.push(`bufferView ${i} が BIN の長さ（${binLength} バイト）をこえている`);
    }
  });
  accessors.forEach((a, i) => {
    if (a.bufferView === undefined) return;
    const v = views[a.bufferView];
    const elem = (COMPONENT_BYTES[a.componentType] ?? 0) * (TYPE_WIDTH[a.type] ?? 0);
    if (!v || elem === 0) { broken.push(`アクセサ ${i} の bufferView・型が読めない`); return; }
    const need = (a.byteOffset ?? 0) + (a.count > 0 ? (v.byteStride ?? elem) * (a.count - 1) + elem : 0);
    if (need > v.byteLength) broken.push(`アクセサ ${i} のデータが足りない（必要 ${need} バイト、bufferView ${a.bufferView} は ${v.byteLength} バイト）`);
  });
  if (broken.length > 0) notes.push({ code: 'format', message: `データの長さが合わない（書き出しをやり直す）: ${broken.slice(0, 3).join('、')}${broken.length > 3 ? ` ほか ${broken.length - 3} 件` : ''}` });

  // 根のノード（シーンがなければ、だれの子でもないノード）
  let rootIndices = json.scenes?.[json.scene ?? 0]?.nodes;
  if (!Array.isArray(rootIndices)) {
    const isChild = new Set(nodes.flatMap((n) => n.children ?? []));
    rootIndices = nodes.map((_, i) => i).filter((i) => !isChild.has(i));
  }
  const joints = new Set((json.skins ?? []).flatMap((s) => s.joints ?? []));

  // ノードをたどり、世界での変換を出す
  const world = new Map(); // ノードの番号 → 行列
  const parentOf = new Map();
  const stack = rootIndices.map((i) => ({ index: i, parent: IDENTITY, parentIndex: -1 }));
  while (stack.length > 0) {
    const { index, parent, parentIndex } = stack.pop();
    const node = nodes[index];
    if (!node || world.has(index)) continue; // 壊れた参照・輪になった参照は読みとばす
    const m = mat4Mul(parent, localMatrix(node));
    world.set(index, m);
    parentOf.set(index, parentIndex);
    for (const c of node.children ?? []) stack.push({ index: c, parent: m, parentIndex: index });
  }

  // 三角形と箱
  let triangles = 0;
  let skinned = false;
  let vertexColors = false;
  const badModes = new Set();
  let flippedTris = 0;
  let testedTris = 0;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const [index, matrix] of world) {
    const node = nodes[index];
    const mesh = meshes[node.mesh];
    if (!mesh) continue;
    // 骨で動かすメッシュは、ノード自身の変換を使わない（glTF の決まり）
    const m = node.skin !== undefined ? IDENTITY : matrix;
    if (node.skin !== undefined) skinned = true;
    for (const prim of mesh.primitives ?? []) {
      const pos = accessors[prim.attributes?.POSITION];
      const idx = prim.indices !== undefined ? accessors[prim.indices] : undefined;
      const count = idx ? idx.count : (pos?.count ?? 0);
      if (prim.attributes?.COLOR_0 !== undefined) vertexColors = true;
      const fl = countFlipped(json, bin, prim);
      if (fl) { flippedTris += fl.flipped; testedTris += fl.tested; }
      const mode = prim.mode ?? 4;
      if (mode === 4) triangles += Math.floor(count / 3);
      else if (mode === 5 || mode === 6) { triangles += Math.max(0, count - 2); badModes.add(mode); }
      else badModes.add(mode);
      if (!pos) continue;
      if (!Array.isArray(pos.min) || !Array.isArray(pos.max)) {
        notes.push({ code: 'bounds', message: `メッシュ「${mesh.name ?? node.mesh}」の POSITION に min・max がない` });
        continue;
      }
      for (let c = 0; c < 8; c++) {
        const p = transformPoint(m, [
          c & 1 ? pos.max[0] : pos.min[0],
          c & 2 ? pos.max[1] : pos.min[1],
          c & 4 ? pos.max[2] : pos.min[2],
        ]);
        for (let a = 0; a < 3; a++) {
          if (p[a] < min[a]) min[a] = p[a];
          if (p[a] > max[a]) max[a] = p[a];
        }
      }
    }
  }
  const bounds = Number.isFinite(min[0]) ? { min, max } : null;

  // 画像（.glb の中に埋めこむ。外のファイルを参照していたら external）
  const images = (json.images ?? []).map((img, i) => {
    const name = img.name ?? `image_${i}`;
    let data = null;
    if (img.bufferView !== undefined) {
      const view = json.bufferViews?.[img.bufferView];
      if (view && bin && (view.buffer ?? 0) === 0) {
        const start = view.byteOffset ?? 0;
        data = bin.subarray(start, start + view.byteLength);
      }
    } else if (typeof img.uri === 'string' && img.uri.startsWith('data:')) {
      const comma = img.uri.indexOf(',');
      data = Buffer.from(img.uri.slice(comma + 1), 'base64');
    } else if (typeof img.uri === 'string') {
      return { name, external: true, uri: img.uri };
    }
    const size = data ? imageSize(data) : null;
    return { name, external: false, bytes: data?.length ?? 0, ...(size ?? { format: null, width: 0, height: 0 }) };
  });
  const externalBuffers = (json.buffers ?? []).filter((b) => typeof b.uri === 'string' && !b.uri.startsWith('data:')).map((b) => b.uri);

  // 材質（ベースカラーのほかの地図を使っていないか）
  const materials = (json.materials ?? []).map((mat, i) => {
    const extra = [];
    if (mat.pbrMetallicRoughness?.metallicRoughnessTexture) extra.push('metallicRoughnessTexture');
    if (mat.normalTexture) extra.push('normalTexture');
    if (mat.occlusionTexture) extra.push('occlusionTexture');
    if (mat.emissiveTexture) extra.push('emissiveTexture');
    const extensions = Object.keys(mat.extensions ?? {}).filter((k) => k !== 'KHR_materials_unlit');
    return { name: mat.name ?? `material_${i}`, named: typeof mat.name === 'string', extra, extensions, hasBaseColorTexture: !!mat.pbrMetallicRoughness?.baseColorTexture };
  });

  const nodeInfos = nodes.map((node, index) => ({
    index,
    name: node.name,
    inScene: world.has(index),
    isRoot: rootIndices.includes(index),
    isJoint: joints.has(index),
    hasMesh: node.mesh !== undefined,
    childCount: (node.children ?? []).length,
    unapplied: hasUnappliedTransform(node),
    position: world.has(index) ? transformPoint(world.get(index), [0, 0, 0]) : null,
  }));

  return {
    generator: json.asset?.generator ?? null,
    triangles,
    flippedTris,
    testedTris,
    badModes: [...badModes],
    bounds,
    skinned,
    vertexColors,
    images,
    externalBuffers,
    materials,
    nodes: nodeInfos,
    meshNames: meshes.map((m) => m.name).filter((n) => typeof n === 'string'),
    animations: (json.animations ?? []).map((a, i) => a.name ?? `animation_${i}`),
    extensionsRequired: json.extensionsRequired ?? [],
    notes,
  };
}

// ───────────────────────── 1 つのモデルの合否 ─────────────────────────

const num = (n) => n.toLocaleString('en-US');
const m3 = (n) => `${(Math.round(n * 1000) / 1000).toFixed(3)}m`;
const kb = (n) => `${num(Math.ceil(n / 1024))}KB`;

/** 発注書（または小物セットの 1 点）から、三角形とテクスチャの上限を決める */
export function limitsFor(spec) {
  if (!spec) return { ...LIMITS.fallback, fileBytes: LIMITS.fileBytes, label: '発注書なしの目安' };
  const boss = spec.boss === true;
  const fileBytes = boss ? LIMITS.fileBytesBoss : LIMITS.fileBytes;
  let base;
  let label;
  if (spec.kind === 'monster') {
    base = LIMITS.monster[spec.size_class] ?? LIMITS.fallback;
    label = boss ? `ヌシ（${spec.size_class}）` : `サイズクラス ${spec.size_class}`;
    if (boss) base = { ...base, tris: LIMITS.bossTris };
  } else if (spec.kind === 'prop' || spec.kind === 'prop_set') {
    base = LIMITS.prop; label = '小物';
  } else if (spec.kind === 'character') {
    base = LIMITS.character; label = '人物';
  } else if (spec.kind === 'building') {
    base = LIMITS.building; label = '建物';
  } else {
    base = LIMITS.fallback; label = '目安';
  }
  // 発注書で個別に決めた上限（tri_max・texture_max）があれば、そちらを使う
  return {
    tris: Number.isFinite(spec.tri_max) ? spec.tri_max : base.tris,
    tex: Number.isFinite(spec.texture_max) ? spec.texture_max : base.tex,
    fileBytes,
    label,
  };
}

/**
 * .glb を 1 つ調べる。
 * @param {Uint8Array} bytes .glb の中身
 * @param {object|null} spec 発注書（モンスター）か、小物セットの 1 点を { kind: 'prop', ... } にしたもの。なければ null
 * @param {{ fileName?: string }} [opts]
 * @returns {{ verdict: 'pass'|'warn'|'fail', items: {level: 'ok'|'warn'|'fail', code: string, message: string}[], stats: object|null }}
 */
export function checkModel(bytes, spec = null, opts = {}) {
  const items = [];
  const ok = (code, message) => items.push({ level: 'ok', code, message });
  const warn = (code, message) => items.push({ level: 'warn', code, message });
  const fail = (code, message) => items.push({ level: 'fail', code, message });
  const finish = (stats) => ({ verdict: verdictOf(items), items, stats });

  // 形式
  let info;
  try {
    info = inspectGlb(bytes);
  } catch (e) {
    fail('format', `glTF 2.0 の .glb として読めない: ${e.message}`);
    return finish(null);
  }
  ok('format', `glTF 2.0 の .glb${info.generator ? `（${info.generator}）` : ''}`);
  if (info.externalBuffers.length > 0) fail('format', `外のファイルを参照している（1 ファイルにまとめる）: ${info.externalBuffers.join('、')}`);
  if (opts.fileName) {
    const stem = basename(opts.fileName).replace(/\.glb$/i, '');
    if (!/\.glb$/.test(opts.fileName)) fail('names', `拡張子が .glb ではない: ${basename(opts.fileName)}`);
    else if (!ID_RULE.test(stem)) fail('names', `ファイル名は半角の英小文字・数字・アンダースコア: ${basename(opts.fileName)}`);
  }

  const limits = limitsFor(spec);

  // ファイルの大きさ
  if (bytes.length > limits.fileBytes) fail('file_size', `ファイルが大きすぎる: ${kb(bytes.length)}（上限 ${kb(limits.fileBytes)}）`);
  else ok('file_size', `ファイルの大きさ ${kb(bytes.length)}（上限 ${kb(limits.fileBytes)}）`);

  // 三角形
  if (info.triangles === 0) fail('triangles', '三角形が 1 つもない（メッシュがシーンに入っていない）');
  else if (info.triangles > limits.tris) {
    if (spec) fail('triangles', `三角形が多すぎる: ${num(info.triangles)}（上限 ${num(limits.tris)}。${limits.label}）`);
    else warn('triangles', `三角形 ${num(info.triangles)}（${limits.label} ${num(limits.tris)} をこえる。発注書を --job で渡すと合否が出る）`);
  } else ok('triangles', `三角形 ${num(info.triangles)}（上限 ${num(limits.tris)}。${limits.label}）`);
  // 面の向き：裏返った面は、ゲームでは見えない（内がわが見える）
  if (info.testedTris > 0) {
    const ratio = info.flippedTris / info.testedTris;
    if (ratio > 0.5) fail('normals', `面が裏返っている（三角形の ${Math.round(ratio * 100)}% で、頂点の並びと法線が逆）。Blender で法線の向きをそろえてから書き出す`);
    else if (ratio > 0.03) warn('normals', `一部の面が裏返っている（三角形の ${Math.round(ratio * 100)}%）。Blender で法線の向きを外向きにそろえる`);
    else ok('normals', '面の向き（頂点の並びと法線）がそろっている');
  }
  if (info.badModes.length > 0) warn('mode', `TRIANGLES 以外の描きかた（mode ${info.badModes.join('・')}）がある。三角形のリストで書き出す`);
  for (const n of info.notes) fail(n.code, n.message);
  if (info.extensionsRequired.length > 0) warn('format', `必須の拡張がある（ゲーム側が読めるか確かめる）: ${info.extensionsRequired.join('、')}`);

  // テクスチャ
  const external = info.images.filter((i) => i.external);
  if (external.length > 0) fail('textures', `テクスチャが外のファイルになっている（.glb に埋めこむ）: ${external.map((i) => i.uri).join('、')}`);
  if (info.images.length > LIMITS.maxTextures) fail('textures', `テクスチャが ${info.images.length} 枚ある（ベースカラーの 1 枚だけ）`);
  else if (info.images.length === 0) {
    // 頂点の色（COLOR_0）で塗ってあれば、モンスターでもテクスチャなしでよい（ルート X。Blender でコードから造形した物）
    if (info.vertexColors) ok('textures', 'テクスチャなし（頂点の色で塗ってある）');
    else if (spec && spec.kind !== 'monster') ok('textures', 'テクスチャなし（頂点の色もない。色は材質の色だけ）');
    else warn('textures', 'テクスチャがない（頂点の色で塗るか、ベースカラーのテクスチャを 1 枚入れる）');
  } else ok('textures', `テクスチャ ${info.images.length} 枚`);
  for (const img of info.images) {
    if (img.external) continue;
    if (!img.format) { fail('texture_size', `テクスチャ「${img.name}」の形式が読めない（PNG・JPEG・WebP・KTX2 のどれか）`); continue; }
    const side = Math.max(img.width, img.height);
    if (side > limits.tex) fail('texture_size', `テクスチャ「${img.name}」が大きすぎる: ${img.width}×${img.height}（上限 ${limits.tex}）`);
    else ok('texture_size', `テクスチャ「${img.name}」${img.width}×${img.height}（${img.format}、上限 ${limits.tex}）`);
    const pow2 = (v) => v > 0 && (v & (v - 1)) === 0;
    if (!pow2(img.width) || !pow2(img.height)) warn('texture_size', `テクスチャ「${img.name}」の辺が 2 の累乗でない（${img.width}×${img.height}）`);
  }

  // 材質
  const badMaterials = info.materials.filter((mat) => mat.extra.length > 0);
  if (badMaterials.length > 0) {
    for (const mat of badMaterials) fail('material', `材質「${mat.name}」がベースカラー以外の地図を使っている: ${mat.extra.join('、')}`);
  } else ok('material', `材質 ${info.materials.length} 個。ベースカラーだけ`);
  for (const mat of info.materials) {
    if (mat.extensions.length > 0) warn('material', `材質「${mat.name}」に拡張がある（ゲーム側では使わない）: ${mat.extensions.join('、')}`);
  }

  // 回転・拡大縮小
  const sceneNodes = info.nodes.filter((n) => n.inScene);
  const badRoots = sceneNodes.filter((n) => n.isRoot && n.unapplied);
  if (badRoots.length > 0) fail('root_transform', `ルートのノードに回転・拡大縮小が残っている（適用して 0・1 にそろえる）: ${listNames(badRoots)}`);
  else ok('root_transform', 'ルートのノードの回転・拡大縮小は適用ずみ');
  const badInner = sceneNodes.filter((n) => !n.isRoot && !n.isJoint && n.unapplied);
  if (badInner.length > 0) warn('node_transform', `回転・拡大縮小が残っているノードがある（骨を除く）: ${listNames(badInner)}`);

  // 原点と大きさ
  const b = info.bounds;
  if (!b) {
    fail('foot', 'メッシュの箱が出せない（原点と大きさを調べられない）');
  } else {
    const size = [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]];
    const center = [(b.max[0] + b.min[0]) / 2, (b.max[1] + b.min[1]) / 2, (b.max[2] + b.min[2]) / 2];
    const refHeight = Number.isFinite(spec?.height_m) && spec.height_m > 0 ? spec.height_m : size[1];
    const footTol = refHeight * TOLERANCE.foot;
    const minY = b.min[1];

    // 足もと
    const hoverOk = spec && (HOVER_ARCHETYPES.has(spec.archetype) || Number.isFinite(spec.hover_m));
    if (spec && Number.isFinite(spec.hover_m)) {
      const tol = refHeight * TOLERANCE.hover;
      if (Math.abs(minY - spec.hover_m) > tol) fail('foot', `浮く高さが発注書と合わない: いちばん下が y=${m3(minY)}（hover_m ${m3(spec.hover_m)} の ±${m3(tol)}）`);
      else ok('foot', `いちばん下が y=${m3(minY)}（hover_m ${m3(spec.hover_m)}）。原点は地面`);
    } else if (minY < -footTol) {
      fail('foot', `地面にめりこんでいる: いちばん下が y=${m3(minY)}（原点は足もと。±${m3(footTol)} まで）`);
    } else if (minY > footTol && !hoverOk) {
      fail('foot', `足もとが浮いている: いちばん下が y=${m3(minY)}（原点は足もと。±${m3(footTol)} まで）`);
    } else if (minY > footTol) {
      ok('foot', `地面から ${m3(minY)} 浮いている（浮く類型なので可。原点は地面）`);
    } else ok('foot', `足もと y=${m3(minY)}（±${m3(footTol)} 以内）`);

    // XZ の中心
    const wide = Math.max(size[0], size[2]);
    const tolX = wide * TOLERANCE.centerX;
    const tolZ = wide * TOLERANCE.centerZ;
    if (Math.abs(center[0]) > tolX || Math.abs(center[2]) > tolZ) {
      fail('center', `原点が足もとの中心からずれている: 箱の中心 x=${m3(center[0])}、z=${m3(center[2])}（x は ±${m3(tolX)}、z は ±${m3(tolZ)} まで）`);
    } else ok('center', `箱の中心 x=${m3(center[0])}、z=${m3(center[2])}（原点の近く）`);

    // 高さ
    if (spec && Number.isFinite(spec.height_m)) {
      const tol = spec.height_m * TOLERANCE.height;
      if (Math.abs(size[1] - spec.height_m) > tol) fail('height', `高さが発注書と合わない: ${m3(size[1])}（height_m ${m3(spec.height_m)} の ±10%）`);
      else ok('height', `高さ ${m3(size[1])}（height_m ${m3(spec.height_m)} の ±10% 以内）`);
    } else ok('height', `高さ ${m3(size[1])}、幅 ${m3(size[0])}、奥行き ${m3(size[2])}（発注書の height_m がないので比べない）`);

    // 向き（正面が +Z）と、目印の置き場所
    const byName = new Map(sceneNodes.filter((n) => typeof n.name === 'string').map((n) => [n.name, n]));
    const mouth = byName.get('mouth');
    if (mouth) {
      if (mouth.position[2] > center[2]) ok('facing', `mouth が箱の中心より +Z 側（z=${m3(mouth.position[2])}）。正面は +Z`);
      else fail('facing', `向きが逆の疑い: mouth（z=${m3(mouth.position[2])}）が箱の中心（z=${m3(center[2])}）より +Z 側にない。正面は +Z`);
    } else if (spec?.kind === 'monster' || !spec) {
      warn('facing', '向き（正面が +Z）は mouth の目印がないので機械では確かめられない。目で確認する');
    }
    const overhead = byName.get('overhead');
    if (overhead && overhead.position[1] < b.max[1] - size[1] * 0.1) warn('sockets', `overhead が頭より低い（y=${m3(overhead.position[1])}、てっぺん ${m3(b.max[1])}）`);
    const hit = byName.get('hit_center');
    if (hit && hit.position.some((v, a) => v < b.min[a] || v > b.max[a])) warn('sockets', 'hit_center が体の箱の外にある');
    const ground = byName.get('ground');
    if (ground && (Math.abs(ground.position[1]) > footTol || Math.hypot(ground.position[0], ground.position[2]) > Math.max(tolX, footTol))) {
      warn('sockets', `ground が原点（足もとの中心）から離れている（x=${m3(ground.position[0])}、y=${m3(ground.position[1])}、z=${m3(ground.position[2])}）`);
    }
  }
  if (info.skinned) ok('skin', '骨の入ったメッシュがある（箱は骨を動かす前の形で出した）');

  // 部位と目印
  if (spec) {
    const names = new Map();
    for (const n of sceneNodes) if (typeof n.name === 'string') names.set(n.name, [...(names.get(n.name) ?? []), n]);
    for (const [key, code, label] of [['parts', 'parts', '部位'], ['sockets', 'sockets', '目印']]) {
      const wanted = Array.isArray(spec[key]) ? spec[key] : [];
      if (wanted.length === 0) continue;
      const missing = wanted.filter((w) => !names.has(w));
      if (missing.length > 0) fail(code, `${label}が足りない: ${missing.join('、')}（発注書の ${key}: ${wanted.join('、')}）`);
      else ok(code, `${label}がそろっている: ${wanted.join('、')}`);
      const dup = wanted.filter((w) => (names.get(w)?.length ?? 0) > 1);
      if (dup.length > 0) warn(code, `同じ名前のノードが 2 つ以上ある: ${dup.join('、')}`);
      if (key === 'parts') {
        const empty = wanted.filter((w) => names.has(w) && names.get(w).every((n) => !n.hasMesh && !n.isJoint && n.childCount === 0));
        if (empty.length > 0) warn(code, `部位のノードが空（メッシュも骨も子もない）: ${empty.join('、')}`);
      } else {
        const meshy = wanted.filter((w) => names.has(w) && names.get(w).some((n) => n.hasMesh));
        if (meshy.length > 0) warn(code, `目印は空のノードにする（メッシュが付いている）: ${meshy.join('、')}`);
      }
    }
  }

  // 名前
  const badNodeNames = info.nodes.filter((n) => typeof n.name === 'string' && !isValidName(n.name));
  const unnamed = info.nodes.filter((n) => typeof n.name !== 'string');
  if (badNodeNames.length > 0) fail('names', `ノードの名前は半角の英小文字・数字・アンダースコア（左右の _L・_R などは可）: ${listNames(badNodeNames)}`);
  else ok('names', `ノード ${info.nodes.length} 個の名前は決まりどおり`);
  if (unnamed.length > 0) warn('names', `名前のないノードが ${unnamed.length} 個ある`);
  const badOther = [
    ...info.meshNames.filter((n) => !isValidName(n)).map((n) => `メッシュ「${n}」`),
    ...info.materials.filter((mat) => mat.named && !isValidName(mat.name)).map((mat) => `材質「${mat.name}」`),
  ];
  if (badOther.length > 0) warn('names', `名前が決まりに合わない: ${clip(badOther)}`);
  const oddAnimations = info.animations.filter((a) => !ANIMATION_NAMES.includes(a));
  if (oddAnimations.length > 0) warn('names', `動きの名前が決まり（${ANIMATION_NAMES.join('・')}）にない: ${clip(oddAnimations)}`);

  const b2 = info.bounds;
  return finish({
    bytes: bytes.length,
    triangles: info.triangles,
    textures: info.images.map((i) => ({ name: i.name, format: i.format ?? null, width: i.width ?? 0, height: i.height ?? 0 })),
    materials: info.materials.length,
    bounds: b2,
    height: b2 ? b2.max[1] - b2.min[1] : null,
    nodes: info.nodes.filter((n) => typeof n.name === 'string').map((n) => n.name),
    animations: info.animations,
    skinned: info.skinned,
  });
}

function clip(list, n = 6) {
  return list.length > n ? `${list.slice(0, n).join('、')} ほか ${list.length - n} 個` : list.join('、');
}
function listNames(nodes) {
  return clip(nodes.map((n) => n.name ?? `（名前なし #${n.index}）`));
}
function verdictOf(items) {
  if (items.some((i) => i.level === 'fail')) return 'fail';
  if (items.some((i) => i.level === 'warn')) return 'warn';
  return 'pass';
}

// ───────────────────────── 発注書と台帳 ─────────────────────────

const isStr = (v) => typeof v === 'string' && v.trim() !== '';
const isPos = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;

/**
 * 発注書の書きかたを調べる（art/jobs/README.md）。
 * @param {any} job YAML を読んだもの
 * @param {string} [fileName] 発注書のファイル名（決まりどおりかを見る）
 */
export function validateJob(job, fileName) {
  const items = [];
  const fail = (message) => items.push({ level: 'fail', code: 'job', message: `発注書: ${message}` });
  const warn = (message) => items.push({ level: 'warn', code: 'job', message: `発注書: ${message}` });
  if (!job || typeof job !== 'object' || Array.isArray(job)) {
    fail('中身が読めない（YAML の対応表になっていない）');
    return items;
  }
  if (!isStr(job.id) || !ID_RULE.test(job.id)) fail(`id は半角の英小文字・数字・アンダースコア（${job.id}）`);
  if (!KINDS.includes(job.kind)) fail(`kind は ${KINDS.join(' / ')} のどれか（${job.kind}）`);
  if (!STATUSES.includes(job.status)) fail(`status は ${STATUSES.join(' / ')} のどれか（${job.status}）`);
  if (!isStr(job.name)) fail('name（日本語の名前）がない');
  if (!Array.isArray(job.accept) || job.accept.length === 0) fail('accept（合格の条件）がない');
  if (fileName && isStr(job.id)) {
    const want = job.kind === 'monster' ? `mon_${job.id}.yaml` : `${job.id}.yaml`;
    if (basename(fileName) !== want) fail(`ファイル名は ${want} にする（いまは ${basename(fileName)}）`);
  }
  if (job.kind !== 'style' && !ROUTES.includes(job.route) && MODEL_DIR[job.kind]) fail(`route は ${ROUTES.join(' / ')} のどれか（${job.route}）`);
  if (job.also_route !== undefined && (!ROUTES.includes(job.also_route) || job.also_route === job.route)) fail(`also_route は route と別の ${ROUTES.join(' / ')}（${job.also_route}）`);

  if (job.kind === 'monster') {
    if (!Array.isArray(job.types) || job.types.length < 1 || job.types.length > 2 || job.types.some((t) => !TYPE_IDS.includes(t))) {
      fail(`types は前作のタイプの id を 1〜2 個（${JSON.stringify(job.types)}）`);
    }
    if (!isStr(job.motif)) fail('motif がない');
    if (!['cute', 'cool'].includes(job.style)) fail(`style は cute / cool（${job.style}）`);
    if (!Array.isArray(job.palette) || job.palette.length < 3 || job.palette.length > 5 || job.palette.some((c) => !/^#[0-9a-f]{6}$/i.test(String(c)))) {
      fail('palette は #rrggbb を 3〜5 色');
    }
    if (!SIZE_CLASSES.includes(job.size_class)) fail(`size_class は ${SIZE_CLASSES.join(' / ')}（${job.size_class}）`);
    if (!isPos(job.height_m)) fail(`height_m は正の数（${job.height_m}）`);
    if (job.hover_m !== undefined && !(typeof job.hover_m === 'number' && job.hover_m >= 0)) fail(`hover_m は 0 以上の数（${job.hover_m}）`);
    if (!ARCHETYPES.includes(job.archetype)) fail(`archetype は ${ARCHETYPES.join(' / ')}（${job.archetype}）`);
    if (!['melee', 'ranged'].includes(job.attack_style)) fail(`attack_style は melee / ranged（${job.attack_style}）`);
    if (!Array.isArray(job.parts) || job.parts.length === 0) fail('parts がない');
    else {
      if (!job.parts.includes('body')) fail('parts に body がない');
      const odd = job.parts.filter((p) => !PART_NAME.test(String(p)));
      if (odd.length > 0) warn(`parts に決まった名前でないものがある: ${odd.join('、')}`);
    }
    if (!Array.isArray(job.sockets) || job.sockets.length === 0) fail('sockets がない');
    else {
      const odd = job.sockets.filter((s) => !SOCKET_NAMES.includes(s));
      if (odd.length > 0) warn(`sockets に決まった名前でないものがある: ${odd.join('、')}`);
    }
  }
  if (job.kind === 'prop_set') {
    if (!Array.isArray(job.items) || job.items.length === 0) fail('items（セットの中身）がない');
    else {
      const seen = new Set();
      for (const it of job.items) {
        if (!it || !isStr(it.id) || !ID_RULE.test(it.id)) { fail(`items の id は半角の英小文字・数字・アンダースコア（${it?.id}）`); continue; }
        if (seen.has(it.id)) fail(`items の id が重なっている: ${it.id}`);
        seen.add(it.id);
        if (!isStr(it.name)) fail(`items の ${it.id} に name がない`);
        if (!isPos(it.height_m)) fail(`items の ${it.id} の height_m は正の数`);
      }
    }
  }
  if ((job.kind === 'prop' || job.kind === 'character' || job.kind === 'building') && !isPos(job.height_m)) fail(`height_m は正の数（${job.height_m}）`);
  if (job.deliverables !== undefined && (!Array.isArray(job.deliverables) || job.deliverables.some((d) => !isStr(d)))) fail('deliverables はリポジトリの直下からのパスの一覧');
  return items;
}

/** 発注書と台帳の 1 行を見くらべる */
export function checkLedgerEntry(job, entry) {
  const items = [];
  if (!entry) {
    items.push({ level: 'fail', code: 'ledger', message: `台帳（art/ledger.json）に id「${job.id}」がない` });
    return items;
  }
  if (entry.status !== job.status) items.push({ level: 'fail', code: 'ledger', message: `状態が食いちがう: 発注書は ${job.status}、台帳は ${entry.status}` });
  if ((entry.route ?? null) !== (job.route ?? null)) items.push({ level: 'fail', code: 'ledger', message: `ルートが食いちがう: 発注書は ${job.route ?? 'なし'}、台帳は ${entry.route ?? 'なし'}` });
  if ((entry.also_route ?? null) !== (job.also_route ?? null)) items.push({ level: 'fail', code: 'ledger', message: `also_route が食いちがう: 発注書は ${job.also_route ?? 'なし'}、台帳は ${entry.also_route ?? 'なし'}` });
  if (!Number.isInteger(entry.retries) || entry.retries < 0) items.push({ level: 'fail', code: 'ledger', message: `台帳の retries（やり直しの回数）は 0 以上の整数（${entry.retries}）` });
  if (!Array.isArray(entry.cost)) items.push({ level: 'fail', code: 'ledger', message: '台帳の cost は配列（使った費用を 1 件ずつ足す。なければ空）' });
  if (items.length === 0) items.push({ level: 'ok', code: 'ledger', message: `台帳と合っている（${job.status}）` });
  return items;
}

/** 発注書から、納めるモデルの一覧（パスと、調べるときの条件）を出す */
export function modelsOf(job) {
  const dir = MODEL_DIR[job.kind];
  if (!dir) return [];
  if (job.kind === 'prop_set') {
    return (job.items ?? []).filter((it) => it && isStr(it.id)).map((it) => ({
      id: it.id,
      path: `public/models/${dir}/${it.id}.glb`,
      // 上限は、発注書の全体の指定 → 1 点ごとの指定 の順で上書きする
      spec: { parts: [], sockets: [], tri_max: job.tri_max, texture_max: job.texture_max, ...it, kind: 'prop' },
    }));
  }
  return [{ id: job.id, path: `public/models/${dir}/${job.id}.glb`, spec: job }];
}

// ───────────────────────── リポジトリ全体 ─────────────────────────

const here = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(here, '../..');

/** 発注書（YAML）を読む */
export function readJob(path) {
  return parseYaml(readFileSync(path, 'utf8'));
}
const readYaml = readJob;

/**
 * art/jobs/*.yaml と art/ledger.json を読み、納品ずみの素材を調べる。
 * @param {string} [root] リポジトリの直下
 */
export function checkAll(root = REPO_ROOT) {
  const results = [];
  const jobsDir = join(root, 'art/jobs');
  const jobFiles = existsSync(jobsDir) ? readdirSync(jobsDir).filter((f) => /\.ya?ml$/.test(f)).sort() : [];

  // 台帳
  const ledgerPath = join(root, 'art/ledger.json');
  const ledgerItems = [];
  let entries = [];
  if (!existsSync(ledgerPath)) {
    ledgerItems.push({ level: 'fail', code: 'ledger', message: '台帳（art/ledger.json）がない' });
  } else {
    try {
      const ledger = JSON.parse(readFileSync(ledgerPath, 'utf8'));
      if (!Array.isArray(ledger.items)) throw new Error('items が配列でない');
      entries = ledger.items;
    } catch (e) {
      ledgerItems.push({ level: 'fail', code: 'ledger', message: `台帳が読めない: ${e.message}` });
    }
  }
  const entryById = new Map();
  for (const e of entries) {
    if (entryById.has(e?.id)) ledgerItems.push({ level: 'fail', code: 'ledger', message: `台帳に同じ id が 2 つある: ${e.id}` });
    entryById.set(e?.id, e);
  }

  // 発注書
  const jobIds = new Set();
  for (const file of jobFiles) {
    const rel = `art/jobs/${file}`;
    let job;
    try {
      job = readYaml(join(jobsDir, file));
    } catch (e) {
      results.push({ id: file, kind: null, status: null, file: rel, verdict: 'fail', items: [{ level: 'fail', code: 'job', message: `発注書が読めない: ${e.message}` }] });
      continue;
    }
    const jobItems = validateJob(job, file);
    const id = job?.id ?? file;
    if (jobIds.has(id)) jobItems.push({ level: 'fail', code: 'job', message: `発注書: 同じ id の発注書が 2 つある（${id}）` });
    jobIds.add(id);
    if (job && typeof job === 'object' && isStr(job.id)) jobItems.push(...checkLedgerEntry(job, entryById.get(job.id)));

    const delivered = DELIVERED.has(job?.status);
    if (!delivered) {
      // まだ納品なし。発注書と台帳だけを見る
      const v = verdictOf(jobItems);
      results.push({ id, kind: job?.kind ?? null, status: job?.status ?? null, file: rel, verdict: v === 'fail' ? 'fail' : 'pending', items: jobItems });
      continue;
    }

    // 追加の納品物（絵柄の基準画像、ルート Z の絵など）があるか
    for (const d of Array.isArray(job.deliverables) ? job.deliverables : []) {
      if (!isStr(d)) continue;
      if (existsSync(join(root, d))) jobItems.push({ level: 'ok', code: 'deliverables', message: `納品物がある: ${d}` });
      else jobItems.push({ level: 'fail', code: 'deliverables', message: `納品物がない: ${d}` });
    }

    const models = modelsOf(job);
    if (models.length === 0 && !jobItems.some((i) => i.code === 'deliverables')) {
      jobItems.push({ level: 'warn', code: 'deliverables', message: '機械で調べる納品物がない（発注書に deliverables を書くと、あるかどうかを調べる）。目で確認する' });
    }
    // モデルが 1 つの発注書は、発注書・台帳・モデルを 1 つの結果にまとめる。
    // モデルがない（絵柄など）か、いくつもある（小物セット）ときは、発注書の結果を 1 つ出し、モデルは 1 点ずつ別に出す
    const single = models.length === 1 && models[0].id === id;
    if (!single) results.push({ id, kind: job.kind, status: job.status, file: rel, verdict: verdictOf(jobItems), items: jobItems });
    for (const model of models) {
      const items = single ? jobItems : [];
      const abs = join(root, model.path);
      let stats = null;
      if (!existsSync(abs)) {
        items.push({ level: 'fail', code: 'missing', message: `納品物がない: ${model.path}（状態は ${job.status}）` });
      } else {
        const r = checkModel(readFileSync(abs), model.spec, { fileName: model.path });
        items.push(...r.items);
        stats = r.stats;
      }
      results.push({ id: model.id, job: id, kind: job.kind, status: job.status, file: model.path, verdict: verdictOf(items), items, stats });
    }
  }

  // 台帳にあって発注書がないもの
  for (const e of entries) {
    if (!jobIds.has(e?.id)) ledgerItems.push({ level: 'warn', code: 'ledger', message: `台帳の「${e?.id}」に当たる発注書がない` });
  }
  if (ledgerItems.length > 0) {
    results.push({ id: 'ledger', kind: null, status: null, file: 'art/ledger.json', verdict: verdictOf(ledgerItems), items: ledgerItems });
  }
  if (jobFiles.length === 0) {
    results.push({ id: 'jobs', kind: null, status: null, file: 'art/jobs/', verdict: 'warn', items: [{ level: 'warn', code: 'job', message: '発注書が 1 つもない' }] });
  }
  return { results, summary: summarize(results) };
}

/**
 * .glb を 1 つだけ調べる。
 * @param {string} glbPath
 * @param {string} [jobPath] 発注書（YAML）。小物セットなら、ファイル名（拡張子なし）が items の id に当たるものを使う
 */
export function checkFile(glbPath, jobPath) {
  const items = [];
  let spec = null;
  let job = null;
  if (jobPath) {
    try {
      job = readYaml(jobPath);
      items.push(...validateJob(job).filter((i) => i.level !== 'ok'));
      if (job?.kind === 'prop_set') {
        const stem = basename(glbPath).replace(/\.glb$/i, '');
        const found = modelsOf(job).find((mo) => mo.id === stem);
        if (found) spec = found.spec;
        else items.push({ level: 'fail', code: 'job', message: `発注書の items に「${stem}」がない` });
      } else spec = job;
    } catch (e) {
      items.push({ level: 'fail', code: 'job', message: `発注書が読めない: ${e.message}` });
    }
  }
  let stats = null;
  if (!existsSync(glbPath)) {
    items.push({ level: 'fail', code: 'missing', message: `ファイルがない: ${glbPath}` });
  } else {
    const r = checkModel(readFileSync(glbPath), spec, { fileName: glbPath });
    items.push(...r.items);
    stats = r.stats;
  }
  if (!jobPath) items.push({ level: 'warn', code: 'job', message: '発注書なしで調べた（高さ・部位・目印は比べていない。--job <yaml> を付ける）' });
  const result = { id: spec?.id ?? basename(glbPath), kind: job?.kind ?? null, status: job?.status ?? null, file: glbPath, verdict: verdictOf(items), items, stats };
  return { results: [result], summary: summarize([result]) };
}

function summarize(results) {
  const count = (v) => results.filter((r) => r.verdict === v).length;
  return { total: results.length, pass: count('pass'), warn: count('warn'), fail: count('fail'), pending: count('pending') };
}

// ───────────────────────── 表示 ─────────────────────────

const VERDICT_LABEL = { pass: '合格', warn: '注意', fail: '不合格', pending: 'まだ納品なし' };
const LEVEL_LABEL = { ok: '合格', warn: '注意', fail: '不合格' };

/** 結果を日本語の文にする。素材ごとに合否を 1 行、その下に理由を 1 行ずつ */
export function formatReport(report) {
  const lines = [];
  for (const r of report.results) {
    const state = r.status ? `、状態 ${r.status}` : '';
    lines.push(`【${VERDICT_LABEL[r.verdict]}】${r.id}（${r.file}${state}）`);
    for (const it of r.items) lines.push(`  ${LEVEL_LABEL[it.level]}: ${it.message}`);
  }
  const s = report.summary;
  lines.push('');
  lines.push(`まとめ: 合格 ${s.pass}、注意 ${s.warn}、不合格 ${s.fail}、まだ納品なし ${s.pending}（ぜんぶで ${s.total}）`);
  lines.push(s.fail > 0 ? '不合格があります。理由を直してから、もう一度 npm run art:check を走らせてください。' : '不合格はありません。');
  return lines.join('\n');
}

// ───────────────────────── CLI ─────────────────────────

const USAGE = `使い方:
  node tools/art/check.mjs                        art/jobs/*.yaml をぜんぶ読み、納品ずみの素材を調べる
  node tools/art/check.mjs <glb> [--job <yaml>]   1 ファイルだけ調べる
  --json        結果を JSON で出す
  --root <dir>  リポジトリの直下を指定する（既定はこのツールの 2 つ上）`;

/** @param {string[]} argv process.argv.slice(2) に当たるもの。終了コードを返す */
export function main(argv, out = console.log) {
  let json = false;
  let jobPath;
  let root = REPO_ROOT;
  const files = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') json = true;
    else if (a === '--job') jobPath = argv[++i];
    else if (a === '--root') root = resolve(argv[++i] ?? '.');
    else if (a === '-h' || a === '--help') { out(USAGE); return 0; }
    else if (a.startsWith('--')) { out(`知らない指定: ${a}\n${USAGE}`); return 2; }
    else files.push(a);
  }
  if (files.length > 1 || (jobPath && files.length === 0) || (argv.includes('--job') && !jobPath)) { out(USAGE); return 2; }
  const report = files.length === 1 ? checkFile(files[0], jobPath) : checkAll(root);
  out(json ? JSON.stringify(report, null, 2) : formatReport(report));
  return report.summary.fail > 0 ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
