#!/usr/bin/env node
// 検品ツール（check.mjs）を試すための、小さな .glb を作る。
//
// 使い方:
//   node tools/art/make_fixture.mjs [書き出し先]     既定は tmp/art-fixtures/（.gitignore ずみ。リポジトリには .glb を入れない）
//
// 箱を組み合わせた二足の模型（高さ 0.5m）を土台に、合格する物と、わざと 1 か所だけ規格から外した物を書き出す。
// tests/art_check.test.ts は、ここの関数（buildFixtureGlb・FIXTURES）を直接よんで合否を確かめる。

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { stringify as toYaml } from 'yaml';

// ───────────────────────── PNG（単色） ─────────────────────────

/** 単色の PNG を作る（本物の PNG。テクスチャの大きさの検品に使う） */
export function makePng(width, height, rgb = [228, 207, 165]) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(8 + data.length + 4);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body) >>> 0, 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 1 色あたり 8 ビット
  ihdr[9] = 2; // RGB
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) row.set(rgb, 1 + x * 3);
  const raw = Buffer.alloc(row.length * height);
  for (let y = 0; y < height; y++) row.copy(raw, y * row.length);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ───────────────────────── .glb を組み立てる ─────────────────────────

const FLOAT = 5126;
const UINT16 = 5123;
const UINT32 = 5125;
const ARRAY_BUFFER = 34962;
const ELEMENT_ARRAY_BUFFER = 34963;

/** glTF の JSON と BIN を少しずつ足していき、最後に .glb にする */
export class GlbBuilder {
  constructor() {
    this.json = {
      asset: { version: '2.0', generator: 'tools/art/make_fixture.mjs' },
      scene: 0,
      scenes: [{ nodes: [] }],
      nodes: [],
      meshes: [],
      materials: [],
      accessors: [],
      bufferViews: [],
      buffers: [{ byteLength: 0 }],
    };
    this.parts = [];
    this.length = 0;
  }

  addView(bytes, target) {
    const pad = (4 - (this.length % 4)) % 4;
    if (pad > 0) { this.parts.push(Buffer.alloc(pad)); this.length += pad; }
    // byteLength はバイト数（要素の数ではない）。shortViews は、わざと要素の数を書く不合格の例
    const view = { buffer: 0, byteOffset: this.length, byteLength: this.shortViews ? bytes.length : bytes.byteLength };
    if (target) view.target = target;
    this.parts.push(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    this.length += bytes.byteLength;
    return this.json.bufferViews.push(view) - 1;
  }

  addAccessor(array, type, componentType, target, minMax = false) {
    const width = { SCALAR: 1, VEC2: 2, VEC3: 3 }[type];
    const acc = { bufferView: this.addView(array, target), componentType, count: array.length / width, type };
    if (minMax) {
      acc.min = new Array(width).fill(Infinity);
      acc.max = new Array(width).fill(-Infinity);
      for (let i = 0; i < array.length; i++) {
        const a = i % width;
        if (array[i] < acc.min[a]) acc.min[a] = array[i];
        if (array[i] > acc.max[a]) acc.max[a] = array[i];
      }
    }
    return this.json.accessors.push(acc) - 1;
  }

  /** 箱のメッシュ。subdiv は 1 面を何分割するか（三角形は 12 × subdiv²） */
  addBoxMesh(name, center, size, subdiv = 1, material = 0) {
    const n = Math.max(1, subdiv);
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    // 面ごとに: 法線の軸と向き、面の中の 2 つの軸
    // u × v が法線の向きになるように軸を選ぶ（三角形の表が外を向く）。flip は、わざと裏返す不合格の例
    const faces = this.flip
      ? [[0, 1, 2, 1], [0, -1, 1, 2], [1, 1, 0, 2], [1, -1, 2, 0], [2, 1, 1, 0], [2, -1, 0, 1]]
      : [[0, 1, 1, 2], [0, -1, 2, 1], [1, 1, 2, 0], [1, -1, 0, 2], [2, 1, 0, 1], [2, -1, 1, 0]];
    for (const [axis, sign, u, v] of faces) {
      const base = positions.length / 3;
      for (let j = 0; j <= n; j++) {
        for (let i = 0; i <= n; i++) {
          const p = [0, 0, 0];
          p[axis] = center[axis] + (sign * size[axis]) / 2;
          p[u] = center[u] + (i / n - 0.5) * size[u];
          p[v] = center[v] + (j / n - 0.5) * size[v];
          positions.push(...p);
          const nrm = [0, 0, 0];
          nrm[axis] = sign;
          normals.push(...nrm);
          uvs.push(i / n, j / n);
        }
      }
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const a = base + j * (n + 1) + i;
          const b = a + 1;
          const c = a + (n + 1);
          const d = c + 1;
          indices.push(a, b, d, a, d, c);
        }
      }
    }
    const big = positions.length / 3 > 65535;
    const prim = {
      attributes: {
        POSITION: this.addAccessor(new Float32Array(positions), 'VEC3', FLOAT, ARRAY_BUFFER, true),
        NORMAL: this.addAccessor(new Float32Array(normals), 'VEC3', FLOAT, ARRAY_BUFFER),
        TEXCOORD_0: this.addAccessor(new Float32Array(uvs), 'VEC2', FLOAT, ARRAY_BUFFER),
      },
      indices: this.addAccessor(big ? new Uint32Array(indices) : new Uint16Array(indices), 'SCALAR', big ? UINT32 : UINT16, ELEMENT_ARRAY_BUFFER),
      material,
      mode: 4,
    };
    return this.json.meshes.push({ name, primitives: [prim] }) - 1;
  }

  /** 画像を BIN に埋めこみ、テクスチャの番号を返す */
  addTexture(png, name) {
    this.json.images ??= [];
    this.json.textures ??= [];
    this.json.samplers ??= [{ magFilter: 9729, minFilter: 9987 }];
    const image = this.json.images.push({ name, mimeType: 'image/png', bufferView: this.addView(png) }) - 1;
    return this.json.textures.push({ source: image, sampler: 0 }) - 1;
  }

  /** ノードを足して番号を返す。parent を渡せばその子に、なければシーンの根にする */
  addNode(node, parent) {
    const index = this.json.nodes.push(node) - 1;
    if (parent === undefined) this.json.scenes[0].nodes.push(index);
    else (this.json.nodes[parent].children ??= []).push(index);
    return index;
  }

  build() {
    const pad = (4 - (this.length % 4)) % 4;
    const bin = Buffer.concat([...this.parts, Buffer.alloc(pad)]);
    this.json.buffers[0].byteLength = bin.length;
    let json = Buffer.from(JSON.stringify(this.json), 'utf8');
    json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
    const header = Buffer.alloc(12);
    header.writeUInt32LE(0x46546c67, 0); // 'glTF'
    header.writeUInt32LE(2, 4);
    header.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
    const jsonHead = Buffer.alloc(8);
    jsonHead.writeUInt32LE(json.length, 0);
    jsonHead.writeUInt32LE(0x4e4f534a, 4); // 'JSON'
    const binHead = Buffer.alloc(8);
    binHead.writeUInt32LE(bin.length, 0);
    binHead.writeUInt32LE(0x004e4942, 4); // 'BIN\0'
    return Buffer.concat([header, jsonHead, json, binHead, bin]);
  }
}

// ───────────────────────── 模型 ─────────────────────────

/** 模型に当てる発注書（check.mjs に渡す形）。二足・S・高さ 0.5m */
export const FIXTURE_JOB = Object.freeze({
  id: 'fixture_biped',
  kind: 'monster',
  name: 'テストの模型（二足）',
  status: 'delivered',
  types: ['normal'],
  motif: '箱を組み合わせた、検品ツールのテスト用の模型',
  style: 'cute',
  palette: ['#e4cfa5', '#99c75a', '#451436'],
  size_class: 'S',
  height_m: 0.5,
  archetype: 'biped',
  attack_style: 'melee',
  parts: ['body', 'head', 'arm_L', 'arm_R', 'tuft'],
  sockets: ['mouth', 'overhead', 'hit_center', 'ground'],
  route: 'X',
  notes: 'tools/art/make_fixture.mjs が作る。ゲームには入れない',
  accept: ['検品コマンドに合格する'],
});

/** 浮遊の模型に当てる発注書。体の高さは同じ 0.5m で、地面から 0.3m 浮く */
export const FIXTURE_JOB_FLOATER = Object.freeze({
  ...FIXTURE_JOB,
  id: 'fixture_floater',
  name: 'テストの模型（浮遊）',
  archetype: 'floater',
  hover_m: 0.3,
});

/**
 * 箱の模型の .glb を作る。何も渡さなければ FIXTURE_JOB に合格する形になる。
 * @param {object} [o]
 * @param {number} [o.bodySubdiv] 胴の分割（三角形をふやす）。既定 1
 * @param {number[]} [o.rootTranslation] 根のノードの移動（原点ずれ）
 * @param {number[]} [o.rootRotation] 根のノードの回転（四元数）
 * @param {number[]} [o.rootScale] 根のノードの拡大縮小
 * @param {number} [o.geomScale] 形そのものの倍率（頂点に焼きこむ）。高さが変わる
 * @param {number} [o.hover] 地面から浮かせる高さ
 * @param {string[]} [o.omit] 入れないノードの名前
 * @param {Record<string, string>} [o.rename] ノードの名前の付けかえ
 * @param {number} [o.textureSize] ベースカラーのテクスチャの一辺。0 でテクスチャなし。既定 256
 * @param {boolean} [o.normalMap] 法線の地図を付ける（不合格の例）
 * @param {boolean} [o.metallicRoughnessMap] 金属・粗さの地図を付ける（不合格の例）
 * @param {number} [o.mouthZ] mouth の前後の位置。負にすると後ろ向き
 * @param {boolean} [o.flip] 面を裏返す（頂点の並びと法線が逆。不合格の例）
 * @param {boolean} [o.shortViews] bufferView の長さを短く書く（中身と合わない。不合格の例）
 */
export function buildFixtureGlb(o = {}) {
  const g = new GlbBuilder();
  g.shortViews = !!o.shortViews;
  g.flip = !!o.flip;
  const k = o.geomScale ?? 1;
  const hover = o.hover ?? 0;
  const omit = new Set(o.omit ?? []);
  const nameOf = (n) => o.rename?.[n] ?? n;
  const v = (a) => a.map((x) => x * k);

  // 材質とテクスチャ
  const material = { name: 'body_mat', pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 1 } };
  const textureSize = o.textureSize ?? 256;
  if (textureSize > 0) material.pbrMetallicRoughness.baseColorTexture = { index: g.addTexture(makePng(textureSize, textureSize), 'base_color') };
  if (o.normalMap) material.normalTexture = { index: g.addTexture(makePng(64, 64, [128, 128, 255]), 'normal') };
  if (o.metallicRoughnessMap) material.pbrMetallicRoughness.metallicRoughnessTexture = { index: g.addTexture(makePng(64, 64, [0, 255, 0]), 'metal_rough') };
  g.json.materials.push(material);

  // 根
  const rootNode = { name: nameOf('root') };
  if (o.rootTranslation) rootNode.translation = o.rootTranslation;
  if (o.rootRotation) rootNode.rotation = o.rootRotation;
  if (o.rootScale) rootNode.scale = o.rootScale;
  const root = g.addNode(rootNode);

  // 部位（箱）。部位の原点は、回る付け根に置く。[名前, 親, 親からの位置, 箱の中心, 箱の大きさ, 分割]
  const index = { root };
  const parts = [
    ['body', 'root', [0, 0.1 + hover / k, 0], [0, 0.05, 0], [0.3, 0.3, 0.24], o.bodySubdiv ?? 1],
    ['head', 'body', [0, 0.2, 0], [0, 0.08, 0], [0.2, 0.16, 0.2], 1],
    ['arm_L', 'body', [0.15, 0.12, 0], [0.04, -0.05, 0], [0.08, 0.14, 0.08], 1],
    ['arm_R', 'body', [-0.15, 0.12, 0], [-0.04, -0.05, 0], [0.08, 0.14, 0.08], 1],
    ['tuft', 'head', [0, 0.16, 0], [0, 0.02, 0], [0.04, 0.04, 0.04], 1],
  ];
  for (const [name, parent, at, center, size, subdiv] of parts) {
    if (omit.has(name) || index[parent] === undefined) continue;
    const mesh = g.addBoxMesh(`${nameOf(name)}_mesh`, v(center), v(size), subdiv);
    index[name] = g.addNode({ name: nameOf(name), translation: v(at), mesh }, index[parent]);
  }
  // 目印（空のノード）
  const sockets = [
    ['mouth', 'head', [0, 0.06, o.mouthZ ?? 0.1]],
    ['overhead', 'root', [0, 0.6 + hover / k, 0]],
    ['hit_center', 'root', [0, 0.25 + hover / k, 0]],
    ['ground', 'root', [0, 0, 0]],
  ];
  for (const [name, parent, at] of sockets) {
    if (omit.has(name) || index[parent] === undefined) continue;
    g.addNode({ name: nameOf(name), translation: v(at) }, index[parent]);
  }
  return g.build();
}

/**
 * テストの一覧。fail は「不合格になるはずの検査の符号」（check.mjs の items の code）、warn は「注意になるはずの符号」。
 * どちらも空なら合格。
 */
export const FIXTURES = [
  { name: 'ok_biped', about: '合格する二足の模型', job: 'biped', opts: {}, fail: [], warn: [] },
  { name: 'ok_floater', about: '合格する浮遊の模型（地面から 0.3m）', job: 'floater', opts: { hover: 0.3 }, fail: [], warn: [] },
  { name: 'fail_too_many_tris', about: '三角形が多すぎ（胴を細かく割った。S の上限は 8,000）', job: 'biped', opts: { bodySubdiv: 27 }, fail: ['triangles'], warn: [] },
  { name: 'fail_origin_side', about: '原点ずれ（横に 0.5m）', job: 'biped', opts: { rootTranslation: [0.5, 0, 0] }, fail: ['center'], warn: ['sockets'] },
  { name: 'fail_origin_floating', about: '原点ずれ（二足なのに 0.2m 浮いている）', job: 'biped', opts: { rootTranslation: [0, 0.2, 0] }, fail: ['foot'], warn: ['sockets'] },
  { name: 'fail_origin_sunk', about: '原点ずれ（体のまん中が原点。地面にめりこむ）', job: 'biped', opts: { rootTranslation: [0, -0.25, 0] }, fail: ['foot'], warn: ['sockets'] },
  { name: 'fail_missing_part', about: '部位の名前が足りない（arm_R がない）', job: 'biped', opts: { omit: ['arm_R'] }, fail: ['parts'], warn: [] },
  { name: 'fail_missing_socket', about: '目印が足りない（overhead がない）', job: 'biped', opts: { omit: ['overhead'] }, fail: ['sockets'], warn: [] },
  { name: 'fail_normal_map', about: '法線マップ付き（テクスチャも 2 枚になる）', job: 'biped', opts: { normalMap: true }, fail: ['material', 'textures'], warn: [] },
  { name: 'fail_metal_rough_map', about: '金属・粗さの地図付き', job: 'biped', opts: { metallicRoughnessMap: true }, fail: ['material', 'textures'], warn: [] },
  { name: 'fail_big_texture', about: 'テクスチャが大きすぎ（2048。S の上限は 1024）', job: 'biped', opts: { textureSize: 2048 }, fail: ['texture_size'], warn: [] },
  { name: 'fail_too_tall', about: '高さが発注書と合わない（1.5 倍）', job: 'biped', opts: { geomScale: 1.5 }, fail: ['height'], warn: [] },
  { name: 'fail_root_scale', about: 'ルートの拡大縮小が適用されていない（100 倍の形に 0.01 倍）', job: 'biped', opts: { geomScale: 100, rootScale: [0.01, 0.01, 0.01] }, fail: ['root_transform'], warn: [] },
  { name: 'fail_root_rotation', about: 'ルートの回転が適用されていない（Y 軸に 180 度。後ろ向きにもなる）', job: 'biped', opts: { rootRotation: [0, 1, 0, 0] }, fail: ['root_transform', 'facing'], warn: [] },
  { name: 'fail_facing_back', about: '向きが逆（mouth が −Z 側）', job: 'biped', opts: { mouthZ: -0.1 }, fail: ['facing'], warn: [] },
  { name: 'fail_bad_name', about: '名前の決まりに合わない（Blender の既定の名前が残っている）', job: 'biped', opts: { rename: { tuft: 'Cube.001' } }, fail: ['parts', 'names'], warn: ['names'] },
  { name: 'fail_floater_on_ground', about: '浮遊なのに発注書の hover_m と合わない（地面に付いている）', job: 'floater', opts: {}, fail: ['foot'], warn: [] },
  { name: 'fail_short_buffer', about: 'データの長さが合わない（bufferView が短い。ゲームの読みこみで落ちる）', job: 'biped', opts: { shortViews: true }, fail: ['format'], warn: [] },
  { name: 'fail_flipped_faces', about: '面が裏返っている（頂点の並びと法線が逆。内がわが見える）', job: 'biped', opts: { flip: true }, fail: ['normals'], warn: [] },
  { name: 'warn_no_texture', about: 'テクスチャなし（注意）', job: 'biped', opts: { textureSize: 0 }, fail: [], warn: ['textures'] },
];

export function jobFor(fixture) {
  return fixture.job === 'floater' ? FIXTURE_JOB_FLOATER : FIXTURE_JOB;
}

// ───────────────────────── 書き出し ─────────────────────────

const REPO_TMP = resolve(dirname(fileURLToPath(import.meta.url)), '../../tmp');

/** リポジトリの tmp/（.gitignore ずみ）の下に、作業フォルダを作って返す */
export function makeWorkDir(prefix = 'art-fixtures-') {
  mkdirSync(REPO_TMP, { recursive: true });
  return mkdtempSync(join(REPO_TMP, prefix));
}

/** files（root からのパス → 中身）を書き出す。仮のリポジトリを作るのに使う */
export function writeTree(root, files) {
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), body);
  }
  return root;
}

/** 作業フォルダを消す（tmp/ の下だけ） */
export function removeWorkDir(dir) {
  if (!resolve(dir).startsWith(REPO_TMP)) throw new Error(`tmp/ の外は消さない: ${dir}`);
  rmSync(dir, { recursive: true, force: true });
}

/** 一覧の .glb と発注書（YAML）を dir に書き出し、書いたファイルの一覧を返す */
export function writeFixtures(dir) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'job_biped.yaml'), toYaml(FIXTURE_JOB));
  writeFileSync(join(dir, 'job_floater.yaml'), toYaml(FIXTURE_JOB_FLOATER));
  const written = [];
  for (const f of FIXTURES) {
    const path = join(dir, `${f.name}.glb`);
    writeFileSync(path, buildFixtureGlb(f.opts));
    written.push({ ...f, path, jobPath: join(dir, `job_${f.job}.yaml`) });
  }
  // .glb でないもの（形式の検査）
  const broken = join(dir, 'fail_not_glb.glb');
  writeFileSync(broken, 'これは .glb ではありません\n');
  written.push({ name: 'fail_not_glb', about: '.glb ではないファイル', job: 'biped', opts: null, fail: ['format'], warn: [], path: broken, jobPath: join(dir, 'job_biped.yaml') });
  return written;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const dir = resolve(process.argv[2] ?? join(REPO_TMP, 'art-fixtures'));
  const written = writeFixtures(dir);
  console.log(`テスト用の .glb を ${written.length} 個、${dir} に書き出しました。`);
  for (const w of written) {
    const want = w.fail.length > 0 ? `不合格（${w.fail.join('・')}）` : w.warn.length > 0 ? `注意（${w.warn.join('・')}）` : '合格';
    console.log(`  ${w.name}.glb: ${w.about} → ${want}`);
  }
  console.log('調べるには: node tools/art/check.mjs <glb> --job <書き出し先>/job_biped.yaml（浮遊は job_floater.yaml）');
}
