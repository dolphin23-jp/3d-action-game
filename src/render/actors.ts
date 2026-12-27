/**
 * モンスターと 人の 仮モデル（P0 用。本物の モデルは P0-3 の あとで 差しかえる）。
 * 体型の 類型ごとに、球や 円すいを 組み合わせて 1 つの メッシュに まとめる（描画の 呼び出しは 1 体 2 回：本体と 輪郭線）。
 * 動きは コードで 付ける（呼吸・歩きの 上下・踏みこみ・のけぞり・ブレイク・倒れる。DESIGN §8.4）。
 */
import * as THREE from 'three';
import { SIZE_HEIGHT, type SpeciesDef } from '../sim/defs';
import type { Actor } from '../sim/state';
import { TYPE_COLORS } from '../sim/types';
import { mergeColored } from './terrain';
import { cloneModel } from './models';
import { PartFx, prepareSpeciesFx } from './partfx';

let gradient: THREE.DataTexture | null = null;
/** トゥーンの 陰影（4 段階・寒色寄りシャドウのアニメ調セルランプ） */
export function toonGradient(): THREE.DataTexture {
  if (!gradient) {
    gradient = new THREE.DataTexture(
      new Uint8Array([
        108, 114, 142, 255, // 深い影（ほんのり藍）
        166, 174, 198, 255, // 中間影
        232, 234, 240, 255, // ベース明部
        255, 255, 252, 255, // ハイライト
      ]),
      4, 1, THREE.RGBAFormat,
    );
    gradient.minFilter = gradient.magFilter = THREE.NearestFilter;
    gradient.needsUpdate = true;
  }
  return gradient;
}

const outlineMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  uniforms: { uT: { value: 0.035 } },
  vertexShader: 'uniform float uT; void main(){ vec3 p = position + normal * uT; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
  fragmentShader: 'void main(){ gl_FragColor = vec4(0.11, 0.086, 0.169, 1.0); }',
});

function shade(hex: string, k: number): number {
  const c = new THREE.Color(hex);
  if (k >= 0) c.lerp(new THREE.Color(0xffffff), k); else c.lerp(new THREE.Color(0x000000), -k);
  return c.getHex();
}

const sph = (r: number, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry => new THREE.SphereGeometry(r, 14, 10).scale(sx, sy, sz);

/** 種族の 仮モデルの 形（+Z が 正面。足もとが 原点） */
export function creatureGeometry(sp: SpeciesDef): { geo: THREE.BufferGeometry; height: number; hover: number } {
  const H = SIZE_HEIGHT[sp.size];
  const main = shade(TYPE_COLORS[sp.types[0]], 0.08);
  const sub = sp.types[1] ? shade(TYPE_COLORS[sp.types[1]], 0.1) : shade(TYPE_COLORS[sp.types[0]], 0.45);
  const dark = 0x1a1820, white = 0xffffff;
  const parts: [THREE.BufferGeometry, number][] = [];
  let hover = 0;
  const eyes = (y: number, z: number, gap: number, r: number): void => {
    parts.push([sph(r).translate(-gap, y, z), dark], [sph(r).translate(gap, y, z), dark]);
    parts.push([sph(r * 0.4).translate(-gap + r * 0.3, y + r * 0.35, z + r * 0.75), white], [sph(r * 0.4).translate(gap + r * 0.3, y + r * 0.35, z + r * 0.75), white]);
  };
  switch (sp.shape) {
    case 'blob':
      parts.push([sph(0.5 * H, 1.15, 0.86, 1.15).translate(0, 0.43 * H, 0), main]);
      parts.push([sph(0.2 * H, 1, 0.6, 1).translate(0, 0.86 * H, -0.05 * H), sub]);
      eyes(0.5 * H, 0.5 * H, 0.17 * H, 0.075 * H);
      break;
    case 'biped':
      parts.push([sph(0.3 * H, 1, 1.2, 0.92).translate(0, 0.4 * H, 0), main]);
      parts.push([sph(0.25 * H).translate(0, 0.8 * H, 0.02 * H), main]);
      parts.push([sph(0.19 * H, 1, 1.05, 0.7).translate(0, 0.38 * H, 0.14 * H), sub]);
      parts.push([sph(0.1 * H, 0.8, 1.4, 0.8).translate(-0.31 * H, 0.45 * H, 0.03 * H), main], [sph(0.1 * H, 0.8, 1.4, 0.8).translate(0.31 * H, 0.45 * H, 0.03 * H), main]);
      parts.push([sph(0.11 * H, 1, 0.6, 1.3).translate(-0.14 * H, 0.06 * H, 0.05 * H), sub], [sph(0.11 * H, 1, 0.6, 1.3).translate(0.14 * H, 0.06 * H, 0.05 * H), sub]);
      parts.push([new THREE.ConeGeometry(0.08 * H, 0.2 * H, 6).translate(-0.15 * H, 1.03 * H, 0), sub], [new THREE.ConeGeometry(0.08 * H, 0.2 * H, 6).translate(0.15 * H, 1.03 * H, 0), sub]);
      eyes(0.83 * H, 0.22 * H, 0.1 * H, 0.05 * H);
      break;
    case 'quadruped': {
      parts.push([sph(0.3 * H, 0.95, 0.9, 1.65).translate(0, 0.5 * H, 0), main]);
      parts.push([sph(0.23 * H).translate(0, 0.7 * H, 0.52 * H), main]);
      parts.push([sph(0.13 * H, 1, 0.8, 1.2).translate(0, 0.63 * H, 0.72 * H), sub]);
      for (const [x, z] of [[-0.18, 0.3], [0.18, 0.3], [-0.18, -0.3], [0.18, -0.3]]) {
        parts.push([new THREE.CylinderGeometry(0.075 * H, 0.085 * H, 0.36 * H, 7).translate(x * H, 0.18 * H, z * H), sub]);
      }
      parts.push([sph(0.1 * H, 0.8, 0.8, 1.8).translate(0, 0.6 * H, -0.55 * H), sub]);
      parts.push([new THREE.ConeGeometry(0.07 * H, 0.2 * H, 6).translate(-0.13 * H, 0.95 * H, 0.48 * H), sub], [new THREE.ConeGeometry(0.07 * H, 0.2 * H, 6).translate(0.13 * H, 0.95 * H, 0.48 * H), sub]);
      if (sp.id === 'moushishi') {
        // きば
        parts.push([new THREE.ConeGeometry(0.05 * H, 0.26 * H, 6).rotateX(-0.9).translate(-0.14 * H, 0.62 * H, 0.82 * H), 0xf4efe0], [new THREE.ConeGeometry(0.05 * H, 0.26 * H, 6).rotateX(-0.9).translate(0.14 * H, 0.62 * H, 0.82 * H), 0xf4efe0]);
        parts.push([sph(0.16 * H, 1.2, 0.6, 2.2).translate(0, 0.8 * H, -0.05 * H), shade(TYPE_COLORS[sp.types[0]], -0.35)]);
      }
      eyes(0.76 * H, 0.7 * H, 0.1 * H, 0.045 * H);
      break;
    }
    case 'bird':
      parts.push([sph(0.3 * H, 0.95, 1.05, 1.2).translate(0, 0.42 * H, 0), main]);
      parts.push([sph(0.21 * H).translate(0, 0.8 * H, 0.16 * H), main]);
      parts.push([new THREE.ConeGeometry(0.07 * H, 0.22 * H, 6).rotateX(Math.PI / 2).translate(0, 0.78 * H, 0.42 * H), 0xf0b030]);
      parts.push([sph(0.24 * H, 0.25, 0.9, 1.3).translate(-0.3 * H, 0.46 * H, -0.03 * H), sub], [sph(0.24 * H, 0.25, 0.9, 1.3).translate(0.3 * H, 0.46 * H, -0.03 * H), sub]);
      parts.push([sph(0.12 * H, 1.2, 0.3, 1.8).translate(0, 0.3 * H, -0.42 * H), sub]);
      parts.push([new THREE.CylinderGeometry(0.03 * H, 0.03 * H, 0.16 * H, 5).translate(-0.1 * H, 0.08 * H, 0), 0xf0b030], [new THREE.CylinderGeometry(0.03 * H, 0.03 * H, 0.16 * H, 5).translate(0.1 * H, 0.08 * H, 0), 0xf0b030]);
      eyes(0.84 * H, 0.33 * H, 0.1 * H, 0.045 * H);
      break;
    default: // floater・serpent
      hover = 0.45 * H;
      parts.push([sph(0.36 * H).translate(0, 0.5 * H, 0), main]);
      parts.push([sph(0.12 * H).translate(-0.5 * H, 0.62 * H, -0.1 * H), sub], [sph(0.12 * H).translate(0.5 * H, 0.62 * H, -0.1 * H), sub], [sph(0.1 * H).translate(0, 0.98 * H, -0.2 * H), sub]);
      eyes(0.55 * H, 0.31 * H, 0.13 * H, 0.06 * H);
      break;
  }
  return { geo: mergeColored(parts), height: H, hover };
}

export function humanGeometry(coat: number, hat: number): THREE.BufferGeometry {
  return mergeColored([
    [new THREE.CylinderGeometry(0.2, 0.28, 0.85, 8).translate(0, 0.95, 0), coat],
    [new THREE.CylinderGeometry(0.1, 0.1, 0.55, 6).translate(-0.12, 0.28, 0), 0x3a3f58],
    [new THREE.CylinderGeometry(0.1, 0.1, 0.55, 6).translate(0.12, 0.28, 0), 0x3a3f58],
    [sph(0.21).translate(0, 1.56, 0), 0xf2c9a0],
    [sph(0.23, 1, 0.55, 1).translate(0, 1.7, -0.02), hat],
    [new THREE.CylinderGeometry(0.06, 0.06, 0.6, 5).rotateZ(0.25).translate(-0.3, 1.02, 0), coat],
    [new THREE.CylinderGeometry(0.06, 0.06, 0.6, 5).rotateZ(-0.25).translate(0.3, 1.02, 0), coat],
    [sph(0.035).translate(-0.08, 1.58, 0.19), 0x1a1820], [sph(0.035).translate(0.08, 1.58, 0.19), 0x1a1820],
    [new THREE.BoxGeometry(0.34, 0.4, 0.16).translate(0, 1.0, -0.26), 0x8a6a40],
  ]);
}

const geoCache = new Map<string, { geo: THREE.BufferGeometry; height: number; hover: number }>();
/** 納品された モデル（あれば 仮モデルの かわりに 使う）。種族の id → もとに なる 1 体（LRU 管理） */
let modelTick = 0;
const delivered = new Map<string, { root: THREE.Object3D; height: number; hover: number; clips: THREE.AnimationClip[]; lastUsed: number }>();

function disposeObjectTree(root: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  const texs = new Set<THREE.Texture>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) geos.add(m.geometry);
    const list = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mat of list) {
      mats.add(mat);
      const std = mat as THREE.MeshStandardMaterial;
      if (std.map) texs.add(std.map);
      if (std.normalMap) texs.add(std.normalMap);
    }
  });
  for (const t of texs) t.dispose();
  for (const m of mats) m.dispose();
  for (const g of geos) g.dispose();
}

export const LOOP_CLIPS = new Set([
  'idle', 'move', 'fly_loop', 'break_loop', 'spirit_glide', 'puff_float',
  'onsen_relax', 'swim_dash', 'talk', 'counter_ready',
  'sleep_loop', 'eat', 'ride_sit', 'ride_lean', 'ride_stand', 'crouch_idle', 'crouch_move',
]);

/** 納品された モデルの 部位（発注書の parts の 名前）。付け根で 回して 動きを 付ける */
interface Part {
  node: THREE.Object3D;
  /** 動かす 前の 向き */
  q0: THREE.Quaternion;
  /** 親の、動かす 前の 向き（モデルの 軸から 見た 物）と、その 逆。骨の 軸が モデルの 軸と ずれていても、モデルの 軸で 回せる */
  a: THREE.Quaternion; ai: THREE.Quaternion;
  py: number; pz: number; k: number;
}
interface Parts {
  head: Part[]; jaw: Part[]; armL: Part[]; armR: Part[];
  /** 交互に 出す 2 組（二足の 左と 右、四足の 対角どうし） */
  legA: Part[]; legB: Part[];
  wingL: Part[]; wingR: Part[]; tail: Part[]; tuft: Part[];
  any: boolean;
}

const SOCKET_NAMES = new Set(['mouth', 'hit_center', 'ground', 'overhead']);

function findParts(root: THREE.Object3D): Parts {
  const P: Parts = { head: [], jaw: [], armL: [], armR: [], legA: [], legB: [], wingL: [], wingR: [], tail: [], tuft: [], any: false };
  let k = 0;
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const m = new THREE.Matrix4(), t = new THREE.Vector3(), s = new THREE.Vector3();
  root.traverse((o) => {
    const n = o.name;
    if (!n || o.userData.outline) return;
    let to: Part[] | null = null;
    if (n === 'head') to = P.head;
    else if (n === 'jaw') to = P.jaw;
    else if (n === 'arm_L') to = P.armL;
    else if (n === 'arm_R') to = P.armR;
    else if (n === 'leg_L' || n === 'leg_FL' || n === 'leg_BR') to = P.legA;
    else if (n === 'leg_R' || n === 'leg_FR' || n === 'leg_BL') to = P.legB;
    else if (n === 'wing_L') to = P.wingL;
    else if (n === 'wing_R') to = P.wingR;
    else if (/^tail(_\d+|_[LR])?$/.test(n)) to = P.tail;
    else if (/^(tuft|ear|fin|ribbon|cape|wing_tip)(_[LR]|_\d+)?$/i.test(n)) to = P.tuft;
    if (!to) return;
    const a = new THREE.Quaternion();
    if (o.parent && o.parent !== root) m.multiplyMatrices(inv, o.parent.matrixWorld).decompose(t, a, s);
    to.push({ node: o, q0: o.quaternion.clone(), a, ai: a.clone().invert(), py: o.position.y, pz: o.position.z, k: k++ });
    P.any = true;
  });
  return P;
}

const rotE = new THREE.Euler(), rotQ = new THREE.Quaternion();
/** 部位を、モデルの 軸（x 横・y 上・z 正面）で 回す。親が 動いていれば、その 動きに 乗る */
const rot1 = (p: Part, x: number, y: number, z: number): void => {
  rotQ.setFromEuler(rotE.set(x, y, z));
  p.node.quaternion.copy(p.ai).multiply(rotQ).multiply(p.a).multiply(p.q0);
};
/** ミキサーの 姿勢に 上乗せして モデルの 軸で 少し 回す（SpringBone・視線追従用） */
const rotAdd = (p: Part, x: number, y: number, z: number): void => {
  rotQ.setFromEuler(rotE.set(x, y, z));
  p.node.quaternion.multiply(p.ai).multiply(rotQ).multiply(p.a);
};
const rot = (ps: Part[], x: number, y = 0, z = 0): void => { for (const p of ps) rot1(p, x, y, z); };

export class ModelView {
  group = new THREE.Group();
  body = new THREE.Group();
  /** 納品された モデルの 部位（仮モデルには ない） */
  private parts: Parts | null = null;
  /** 納品された モデルの ソケット（mouth / hit_center / ground / overhead） */
  private sockets = new Map<string, THREE.Object3D>();
  /** 納品された glTF の 骨格アニメーション */
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private curClip = '';
  private lastAttackId = -1;
  private lastState = '';
  private humanClipTimer = 0;
  private monsterClip = '';
  private monsterClipT = 0;
  private victoryT = 0;
  private fidgetT = 0;
  private fidgetCd = 5.5;
  /** 腕が 体から 離れて 浮いている（浮遊の 手）。回さずに、上下と 前後に 動かす */
  private looseArms = false;
  /** 納品された モデルが 浮いている（浮く 高さは モデルに 入っている。ふわふわ 上下だけ 足す） */
  floats = false;
  mats: THREE.MeshToonMaterial[] = [];
  private ownedMats: THREE.Material[] = [];
  /** 近くで 描く 形（輪郭線つき）と、遠くで 描く 軽い 形 */
  private full: THREE.Object3D[] = [];
  private low: THREE.Object3D[] = [];
  private far = false;
  wasFar = false;
  height: number;
  hover: number;
  flash = 0;
  /** 直近の フレームで 足が 地面に 付いたか（砂ぼこり・重低音足音用） */
  justStepped = false;
  sizeClass: 'S' | 'M' | 'L' | 'XL' = 'M';
  private yaw = 0;
  private yawVel = 0;
  private stridePhase = 0;
  private prevStepSin = 0;
  private prevY = 0;
  private hasPrevY = false;
  private recoilX = 0;
  private recoilZ = 0;
  private recoilTiltX = 0;
  private recoilTiltZ = 0;
  private springYaw = 0;
  private springPitch = 0;
  private headYaw = 0;
  private headPitch = 0;
  private savedQs: { node: THREE.Object3D; x: number; y: number; z: number; w: number }[] = [];
  private savedQCount = 0;
  private shown = 1;
  /** 体の 一部の エフェクト（炎・光の 粒 など。表に ある 種族だけ） */
  private fx: PartFx | null = null;

  constructor(geo: THREE.BufferGeometry | null, height: number, hover = 0) {
    this.height = height; this.hover = hover;
    if (geo) {
      const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() });
      this.mats.push(mat);
      this.ownedMats.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      this.body.add(mesh, new THREE.Mesh(geo, outlineMat));
    }
    this.group.add(this.body);
  }

  /** インスタンス固有の複製材質と AnimationMixer キャッシュを解放 */
  dispose(): void {
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer.uncacheRoot(this.group);
      this.mixer = null;
    }
    for (const m of this.ownedMats) m.dispose();
    this.ownedMats.length = 0;
    this.mats.length = 0;
  }

  /** 放牧モンスターなど簡易表示時の AnimationMixer 更新 */
  stepMixerOnly(dt: number): void {
    if (!this.mixer) return;
    if (this.curClip !== 'move' && this.hasClip('move')) this.playClip('move', 0.85, 0.2);
    this.mixer.update(Math.min(dt, 0.05));
  }

  /** 納品された モデルを 登録する（その 種族は、これ以後 仮モデルの かわりに これで 出る） */
  static registerModel(speciesId: string, root: THREE.Object3D, height: number, hover = 0, clips: THREE.AnimationClip[] = []): void {
    const prev = delivered.get(speciesId);
    if (prev && prev.root !== root) disposeObjectTree(prev.root);
    delivered.set(speciesId, { root, height, hover, clips, lastUsed: ++modelTick });
    prepareSpeciesFx(speciesId, root, height);
  }
  static hasModel(id: string): boolean { return delivered.has(id); }
  static getDeliveredRoot(id: string): THREE.Object3D | undefined {
    const d = delivered.get(id);
    if (d) d.lastUsed = ++modelTick;
    return d?.root;
  }
  static touchModel(id: string): void {
    const d = delivered.get(id);
    if (d) d.lastUsed = ++modelTick;
  }
  static cachedModelCount(): number { return delivered.size; }
  /** 指定した保持セット外の古いモデルを LRU 順で GPU から解放する */
  static evictUnused(keepIds: Set<string>, maxCached = 48): string[] {
    if (delivered.size <= maxCached) return [];
    const candidates: [string, number][] = [];
    for (const [id, entry] of delivered) {
      if (!keepIds.has(id)) candidates.push([id, entry.lastUsed]);
    }
    candidates.sort((a, b) => a[1] - b[1]);
    const need = delivered.size - maxCached;
    const evicted: string[] = [];
    for (let i = 0; i < candidates.length && evicted.length < need; i++) {
      const id = candidates[i][0];
      const entry = delivered.get(id);
      if (!entry) continue;
      disposeObjectTree(entry.root);
      delivered.delete(id);
      evicted.push(id);
    }
    return evicted;
  }

  private cacheSockets(obj: THREE.Object3D): void {
    this.sockets.clear();
    obj.traverse((o) => {
      if (o.name && SOCKET_NAMES.has(o.name) && !this.sockets.has(o.name)) {
        this.sockets.set(o.name, o);
      }
    });
  }

  /** ソケットの 世界座標を out に 書き出す（無ければ 体格からの 近似位置を 入れて false） */
  socketWorldPos(name: 'mouth' | 'hit_center' | 'ground' | 'overhead', out: THREE.Vector3): boolean {
    const node = this.sockets.get(name);
    if (node) {
      this.group.updateMatrixWorld(true);
      node.getWorldPosition(out);
      return true;
    }
    const p = this.group.position;
    if (name === 'ground') {
      out.set(p.x, p.y, p.z);
    } else if (name === 'overhead') {
      out.set(p.x, p.y + this.height + this.hover + 0.35, p.z);
    } else if (name === 'mouth') {
      const fwd = this.height * 0.32;
      out.set(p.x + Math.sin(this.yaw) * fwd, p.y + this.hover + this.height * 0.68, p.z + Math.cos(this.yaw) * fwd);
    } else {
      out.set(p.x, p.y + this.hover + this.height * 0.55, p.z);
    }
    return false;
  }

  /** 被弾方向の 物理反動インパルスを 与える（ボスや アーマー状態でも 効く） */
  applyHitImpulse(dirX: number, dirZ: number, strength: number): void {
    const len = Math.hypot(dirX, dirZ) || 1;
    const wx = dirX / len, wz = dirZ / len;
    const c = Math.cos(-this.yaw), s = Math.sin(-this.yaw);
    const lx = wx * c - wz * s;
    const lz = wx * s + wz * c;
    const mag = Math.min(0.45, Math.max(0.06, strength));
    this.recoilX = Math.max(-0.42, Math.min(0.42, this.recoilX + lx * mag));
    this.recoilZ = Math.max(-0.42, Math.min(0.42, this.recoilZ + lz * mag));
    this.recoilTiltX = Math.max(-0.34, Math.min(0.34, this.recoilTiltX + lz * mag * 0.8));
    this.recoilTiltZ = Math.max(-0.34, Math.min(0.34, this.recoilTiltZ - lx * mag * 0.7));
  }

  private bindClips(obj: THREE.Object3D, clips: THREE.AnimationClip[]): void {
    if (!clips || clips.length === 0) return;
    this.mixer = new THREE.AnimationMixer(obj);
    for (const c of clips) {
      const act = this.mixer.clipAction(c);
      if (LOOP_CLIPS.has(c.name)) {
        act.setLoop(THREE.LoopRepeat, Infinity);
      } else {
        act.setLoop(THREE.LoopOnce, 1);
        act.clampWhenFinished = true;
      }
      this.actions.set(c.name, act);
    }
    this.playClip('idle', 1, 0);
  }

  private hasClip(name: string): boolean { return this.actions.has(name); }

  private pickClip(...names: string[]): string | null {
    for (const n of names) if (this.actions.has(n)) return n;
    return null;
  }

  private playClip(name: string, speed = 1, fade = 0.12, forceRestart = false): void {
    const next = this.actions.get(name);
    if (!next) return;
    if (this.curClip === name && !forceRestart) {
      next.timeScale = speed;
      return;
    }
    const prev = this.curClip ? this.actions.get(this.curClip) : null;
    next.reset();
    next.timeScale = speed;
    next.enabled = true;
    next.setEffectiveWeight(1);
    if (prev && prev !== next && fade > 0) {
      next.play();
      prev.crossFadeTo(next, fade, false);
    } else {
      if (prev && prev !== next) prev.stop();
      next.play();
    }
    this.curClip = name;
  }

  /** 人間キャラの単発アクション（ボール投げ・会話・応援・指示）を再生する */
  triggerHumanClip(name: string, duration = 0.8): void {
    if (!this.mixer || !this.actions.has(name)) return;
    this.playClip(name, 1.15, 0.08, true);
    this.humanClipTimer = duration;
  }

  /** モンスターの単発感情・咆哮クリップ（roar / happy / eat / victory など）を再生する */
  triggerMonsterClip(name: string, duration = 1.0): void {
    if (!this.mixer || !this.actions.has(name)) return;
    this.monsterClip = name;
    this.monsterClipT = duration;
    this.playClip(name, 1.0, 0.08, true);
  }

  /** 勝利・レベルアップ時の喜びポーズを再生する */
  playVictory(duration = 1.6): void {
    this.victoryT = duration;
    if (!this.mixer) return;
    const clip = this.pickClip('victory', 'happy', 'roar');
    if (clip) this.playClip(clip, 1.0, 0.08, true);
  }

  /** 騎乗中のサドル位置・向きをマウントの実際の慣性・上下揺れ・バンク角から算出する */
  getSeatWorldTransform(seatY: number, seatZ: number, outPos: THREE.Vector3): { yaw: number; pitch: number; roll: number } {
    const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw);
    const pitch = this.body.rotation.x;
    const roll = this.body.rotation.z;
    // ローカルサドル座標 (0, seatY, seatZ) を body.rotation (x:pitch, z:roll) と yaw で回転
    const sideShift = -Math.sin(roll) * seatY;
    const upAfterRoll = Math.cos(roll) * seatY;
    const localY = upAfterRoll * Math.cos(pitch) - seatZ * Math.sin(pitch);
    const localZ = upAfterRoll * Math.sin(pitch) + seatZ * Math.cos(pitch);
    const wx = this.group.position.x + sinY * localZ + cosY * sideShift;
    const wz = this.group.position.z + cosY * localZ - sinY * sideShift;
    const wy = this.group.position.y + this.body.position.y + localY;
    outPos.set(wx, wy, wz);
    return { yaw: this.yaw, pitch, roll };
  }

  static forSpecies(sp: SpeciesDef): ModelView {
    const d = delivered.get(sp.id);
    if (d) {
      d.lastUsed = ++modelTick;
      // 表示の 高さは サイズクラスに 合わせる（図鑑の 高さとは 別。小さい 種族も 操作しやすい 大きさに）
      // 浮いている 種族は、体の 大きさ（いちばん 下から 上まで）を 合わせ、浮く 高さは そのぶん 上に 足す
      const H = SIZE_HEIGHT[sp.size];
      const k = H / Math.max(0.01, d.height - d.hover);
      const v = new ModelView(null, H + d.hover * k, 0);
      v.sizeClass = sp.size;
      v.floats = d.hover > 0;
      const obj = cloneModel(d.root);
      obj.scale.multiplyScalar(k);
      v.adopt(obj, true);
      v.body.add(obj);
      v.cacheSockets(obj);
      v.bindClips(obj, d.clips);
      const parts = findParts(obj);
      if (parts.any) {
        v.parts = parts;
        v.looseArms = sp.shape === 'floater' && parts.legA.length === 0;
      }
      v.fx = PartFx.create(sp.id, obj, v.group);
      return v;
    }
    let g = geoCache.get(sp.id);
    if (!g) { g = creatureGeometry(sp); geoCache.set(sp.id, g); }
    const v = new ModelView(g.geo, g.height, g.hover);
    v.sizeClass = sp.size;
    return v;
  }

  /** 読みこんだ モデルの 材質を 自分用に 写し、近く用・遠く用の 形を 覚える */
  private adopt(obj: THREE.Object3D, cloneMats: boolean, tint?: number): void {
    const own = new Map<THREE.Material, THREE.MeshToonMaterial>();
    obj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m.userData.outline) return;
      const src = m.material as THREE.MeshToonMaterial;
      let mat = own.get(src);
      if (!mat) {
        mat = src;
        if (cloneMats || tint !== undefined) {
          mat = src.clone();
          mat.onBeforeCompile = src.onBeforeCompile;
          mat.customProgramCacheKey = src.customProgramCacheKey;
          mat.defines = { ...src.defines };
          if (tint !== undefined) mat.color.multiply(new THREE.Color(tint));
          this.ownedMats.push(mat);
        }
        own.set(src, mat);
        this.mats.push(mat);
      }
      m.material = mat;
      (m.userData.lod ? this.low : this.full).push(m);
    });
  }

  /** 遠い ときは、軽い 形だけを 描く（輪郭線も 出さない） */
  setFar(far: boolean): void {
    if (far === this.far || this.low.length === 0) return;
    this.far = far;
    for (const o of this.full) o.visible = !far;
    for (const o of this.low) o.visible = far;
  }

  /** 位置と 向きを 置く（体格・ボス別の 重厚な 旋回慣性で なめらかに 追う） */
  place(x: number, y: number, z: number, fx: number, fz: number, dt: number, boss = false): void {
    this.group.position.set(x, y, z);
    const want = Math.atan2(fx, fz);
    let d = want - this.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const turnRate = boss ? 5.5
      : this.sizeClass === 'XL' ? 6.8
      : this.sizeClass === 'L' ? 9.5
      : this.sizeClass === 'S' ? 21
      : 15;
    const step = d * Math.min(1, dt * turnRate);
    this.yaw += step;
    const instVel = dt > 0.0001 ? Math.max(-6, Math.min(6, step / dt)) : 0;
    this.yawVel += (instVel - this.yawVel) * Math.min(1, dt * 10);
    this.group.rotation.y = this.yaw;
  }

  /** モンスターの 状態から 動きを 付ける（重厚な 慣性・反動・SpringBone・視線追従・生態クリップ） */
  animate(
    a: Actor, time: number, dt: number,
    opts?: { night?: number; lookAt?: { x: number; y: number; z: number } | null },
  ): void {
    const b = this.body;
    const rigged = !!this.mixer;
    const damp = rigged ? 0.35 : 1;
    let sx = 1, sy = 1, sz = 1;
    let py = this.hover + (this.hover > 0 || this.floats ? Math.sin(time * 2.2 + a.id) * 0.08 : 0);
    let pz = 0, rx = 0, rz = 0;
    let show = 1;
    const bankMag = a.boss ? 0.09 : this.sizeClass === 'XL' ? 0.08 : this.sizeClass === 'L' ? 0.07 : 0.05;
    rz -= Math.max(-0.22, Math.min(0.22, this.yawVel * bankMag * (rigged ? 0.5 : 1)));

    // 歩調と 接地検出（砂ぼこり・重低音足音・微振動用）
    this.justStepped = false;
    if (!this.floats && this.hover <= 0 && a.state === 'idle' && a.moving > 0.18) {
      this.stridePhase += dt * (7.5 + a.speed * 0.85);
      const sNow = Math.sin(this.stridePhase);
      if ((this.prevStepSin > 0 && sNow <= 0) || (this.prevStepSin < 0 && sNow >= 0)) {
        this.justStepped = true;
      }
      this.prevStepSin = sNow;
    } else {
      this.prevStepSin = 0;
    }

    if (!rigged) {
      const br = Math.sin(time * 2.4 + a.id * 1.7) * 0.02;
      sy += br; sx -= br * 0.5; sz -= br * 0.5;
    }
    if (a.moving > 0.05) {
      const w = time * (9 + a.speed);
      py += Math.abs(Math.sin(w)) * 0.09 * this.height * Math.min(1, a.moving) * damp;
      rx += 0.12 * Math.min(1, a.moving) * damp;
    }
    switch (a.state) {
      case 'attack': {
        const m = a.attack!.move;
        if (a.t <= m.startup) {
          const k = Math.min(1, a.t / Math.max(6, m.startup));
          sy *= 1 - 0.18 * k * damp; sx *= 1 + 0.1 * k * damp; sz *= 1 + 0.1 * k * damp;
          pz -= 0.18 * this.height * k * damp; rx -= 0.15 * k * damp;
        } else if (a.t <= m.startup + m.active) {
          sy *= 1 + 0.1 * damp; sz *= 1 + 0.12 * damp; pz += 0.3 * this.height * damp; rx += 0.3 * damp;
        } else {
          const k = 1 - Math.min(1, (a.t - m.startup - m.active) / Math.max(1, m.recovery));
          pz += 0.3 * this.height * k * damp; rx += 0.3 * k * damp;
        }
        break;
      }
      case 'dodge': sy *= 1 - 0.28 * damp; sz *= 1 + 0.3 * damp; rx += 0.5 * damp; break;
      case 'stagger': rx -= 0.45 * (1 - a.t / 16) * damp; pz -= 0.12 * damp; break;
      case 'break': rz = (0.55 + Math.sin(time * 9) * 0.08) * damp; sy *= 1 - 0.15 * damp; py -= 0.05 * damp; break;
      case 'enter': { const k = Math.min(1, a.t / 10); sx *= k; sy *= 0.4 + 0.75 * k; sz *= k; break; }
      case 'faint': { const k = Math.min(1, a.t / 36); rz = 1.4 * k * damp; show = 1 - k; break; }
      default: break;
    }

    // 被弾方向の 物理反動（減衰スプリング）
    const decay = Math.exp(-dt * 11);
    this.recoilX *= decay;
    this.recoilZ *= decay;
    this.recoilTiltX *= decay;
    this.recoilTiltZ *= decay;
    if (Math.abs(this.recoilX) < 0.001) this.recoilX = 0;
    if (Math.abs(this.recoilZ) < 0.001) this.recoilZ = 0;

    this.shown += (show - this.shown) * Math.min(1, dt * 14);
    const s = Math.max(0.001, this.shown);
    b.scale.set(sx * s, sy * s, sz * s);
    b.position.set(this.recoilX, py, pz + this.recoilZ);
    b.rotation.set(rx + this.recoilTiltX, 0, rz + this.recoilTiltZ);

    // 当たった ときの 光
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 6.5);
    const f = this.flash;
    let er = f, eg = f, eb = f * 0.9;
    if (a.state === 'break') { er = 0.35 + f; eg = 0.3 + f; eb = 0.05; }
    else if (a.invul > 0 && a.state !== 'dodge') { er = 0.2; eg = 0.45; eb = 0.6; }
    else if (a.enraged) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 8.5);
      er = Math.max(er, 0.28 + 0.22 * pulse);
      eg = Math.max(eg, 0.06 + 0.08 * pulse);
    } else if (a.shiny) {
      const sp = 0.5 + 0.5 * Math.sin(time * 5.2 + a.id);
      er = Math.max(er, 0.14 + 0.16 * sp);
      eg = Math.max(eg, 0.11 + 0.14 * sp);
      eb = Math.max(eb, 0.02 + 0.08 * (1 - sp));
    }
    for (const m of this.mats) m.emissive.setRGB(er, eg, eb);

    // SpringBone 用 遅れ角の 更新
    const targetSY = Math.max(-0.35, Math.min(0.35, -this.yawVel * 0.14));
    const curY = this.group.position.y;
    const dy = this.hasPrevY ? (curY - this.prevY) : 0;
    this.prevY = curY;
    this.hasPrevY = true;
    const targetSP = Math.max(-0.2, Math.min(0.2, dy * 1.4));
    const spK = Math.min(1, dt * 8);
    this.springYaw += (targetSY - this.springYaw) * spK;
    this.springPitch += (targetSP - this.springPitch) * spK;

    if (this.mixer) {
      this.restoreSecondary();
      this.updateMixer(a, dt, time, opts?.night ?? 0);
      if (this.parts) this.applySecondaryMotion(a, time, dt, opts?.lookAt ?? null);
    } else if (this.parts) {
      this.animateParts(a, time);
      this.applySecondaryMotion(a, time, dt, opts?.lookAt ?? null);
    }
    this.fx?.update(dt, time, this.far, this.shown < 0.3 || a.state === 'enter');
  }

  private restoreSecondary(): void {
    for (let i = 0; i < this.savedQCount; i++) {
      const s = this.savedQs[i];
      s.node.quaternion.set(s.x, s.y, s.z, s.w);
    }
    this.savedQCount = 0;
  }

  private saveSecondary(node: THREE.Object3D): void {
    const q = node.quaternion;
    const i = this.savedQCount++;
    if (i < this.savedQs.length) {
      const s = this.savedQs[i];
      s.node = node; s.x = q.x; s.y = q.y; s.z = q.z; s.w = q.w;
    } else {
      this.savedQs.push({ node, x: q.x, y: q.y, z: q.z, w: q.w });
    }
  }

  /** ミキサー更新後の SpringBone 揺れ（尻尾・耳・ヒレ・羽先）と 滑らかな 視線追従 */
  private applySecondaryMotion(a: Actor, time: number, dt: number, lookAt: { x: number; y: number; z: number } | null): void {
    const P = this.parts!;
    const alive = a.state !== 'faint' && a.state !== 'break';
    if (P.tail.length > 0 && alive) {
      const sway = Math.sin(time * 3.1 + a.id) * (0.04 + a.moving * 0.06);
      for (let i = 0; i < P.tail.length; i++) {
        const w = 1 + i * 0.32;
        if (this.mixer) this.saveSecondary(P.tail[i].node);
        rotAdd(P.tail[i], this.springPitch * 0.65 * w, (this.springYaw + sway) * 0.55 * w, 0);
      }
    }
    if (P.tuft.length > 0 && alive) {
      for (let i = 0; i < P.tuft.length; i++) {
        const p = P.tuft[i];
        const flutter = Math.sin(time * 4.2 + a.id + p.k * 1.1) * 0.035;
        if (this.mixer) this.saveSecondary(p.node);
        rotAdd(p, this.springPitch * 0.45 + flutter, this.springYaw * 0.35, flutter * 0.5);
      }
    }
    if (P.head.length > 0) {
      let wantY = 0, wantP = 0;
      if (lookAt && (a.state === 'idle' || a.state === 'attack')) {
        const dx = lookAt.x - this.group.position.x;
        const dz = lookAt.z - this.group.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.6 && dist < 24) {
          let relY = Math.atan2(dx, dz) - this.yaw;
          while (relY > Math.PI) relY -= Math.PI * 2;
          while (relY < -Math.PI) relY += Math.PI * 2;
          wantY = Math.max(-0.42, Math.min(0.42, relY));
          const eyeY = this.group.position.y + this.hover + this.height * 0.72;
          wantP = Math.max(-0.22, Math.min(0.22, -Math.atan2(lookAt.y - eyeY, dist)));
        }
      }
      const lk = Math.min(1, dt * 6.5);
      this.headYaw += (wantY - this.headYaw) * lk;
      this.headPitch += (wantP - this.headPitch) * lk;
      if (Math.abs(this.headYaw) > 0.005 || Math.abs(this.headPitch) > 0.005) {
        if (this.mixer) this.saveSecondary(P.head[0].node);
        rotAdd(P.head[0], this.headPitch, this.headYaw, 0);
      }
    }
  }

  /** モンスターライド騎乗中の 生き生きとした 動き（走行・水上・滑空・飛行・バンク傾き） */
  animateRide(
    moving: number, alt: number, vy: number, gliding: boolean, flying: boolean, onWater: boolean,
    bank: number, time: number, dt: number,
  ): void {
    const b = this.body;
    const rigged = !!this.mixer;
    const damp = rigged ? 0.35 : 1;
    const airborne = flying || gliding || alt > 0.35;
    let py = this.hover;
    let rx = 0;
    const rz = -bank * (airborne ? 0.42 : 0.22);

    if (airborne) {
      py += Math.sin(time * (gliding ? 3.4 : 6.2)) * (gliding ? 0.12 : 0.16);
      rx = Math.max(-0.34, Math.min(0.28, -vy * 0.042 + (gliding ? 0.08 : 0)));
    } else if (onWater) {
      py += Math.sin(time * 4.5) * 0.07;
      rx = 0.05 + moving * 0.08;
    } else if (moving > 0.06) {
      py += Math.abs(Math.sin(time * 13)) * 0.1 * this.height * Math.min(1.2, moving) * damp;
      rx = 0.11 * Math.min(1.2, moving) * damp;
    } else {
      py += Math.sin(time * 2.4) * 0.025;
    }
    b.scale.set(1, 1, 1);
    b.position.set(0, py, 0);
    b.rotation.set(rx, 0, rz);
    for (const m of this.mats) m.emissive.setRGB(0, 0, 0);

    if (this.mixer) {
      this.restoreSecondary();
      let clip: string | null = null;
      let speed = 1;
      if (airborne) {
        clip = this.pickClip('fly_loop', 'spirit_glide', 'move', 'idle');
        speed = gliding ? 0.72 : (vy > 1 ? 1.45 : 1.05);
      } else if (onWater) {
        clip = this.pickClip('swim_dash', 'move', 'idle');
        speed = 0.85 + Math.min(0.85, moving * 0.7);
      } else if (moving > 0.06) {
        clip = this.pickClip('move', 'fly_loop', 'idle');
        speed = 0.95 + Math.min(0.9, moving * 0.75);
      } else {
        clip = this.pickClip('idle');
      }
      if (clip) this.playClip(clip, speed, 0.14);
      this.mixer.update(Math.min(dt, 0.05));
      if (this.parts) {
        const spK = Math.min(1, dt * 8);
        this.springYaw += (Math.max(-0.35, Math.min(0.35, -this.yawVel * 0.14)) - this.springYaw) * spK;
        for (let i = 0; i < this.parts.tail.length; i++) {
          this.saveSecondary(this.parts.tail[i].node);
          rotAdd(this.parts.tail[i], 0, this.springYaw * 0.5 * (1 + i * 0.3), 0);
        }
      }
    } else if (this.parts) {
      const P = this.parts;
      const step = !airborne && moving > 0.06 ? Math.sin(time * 13) * Math.min(1.1, moving) : 0;
      rot(P.legA, 0.75 * step); rot(P.legB, -0.75 * step);
      const wing = airborne
        ? (gliding ? 0.18 + Math.sin(time * 3.2) * 0.12 : 0.45 + Math.sin(time * 12) * 0.65)
        : (0.14 + Math.sin(time * 4) * 0.08);
      rot(P.wingL, 0, 0, -wing); rot(P.wingR, 0, 0, wing);
      for (const p of P.tail) rot1(p, 0, Math.sin(time * 4.2 - p.k * 0.7) * (0.2 + moving * 0.2), 0);
    }
    this.fx?.update(dt, time, this.far, false);
  }

  /** 1,332 種の glTF 骨格モーションを 状態・技の形・生態・種族固有技に 合わせて 再生する */
  private updateMixer(a: Actor, dt: number, time: number, night: number): void {
    const stateChanged = a.state !== this.lastState;
    this.lastState = a.state;
    if (a.state !== 'idle' && this.monsterClipT > 0) this.monsterClipT = 0;
    let clip: string | null = null;
    let speed = 1;
    let fade = 0.11;
    let force = false;

    switch (a.state) {
      case 'faint':
        clip = this.pickClip('faint', 'hit_heavy', 'hit');
        fade = 0.08;
        force = stateChanged;
        break;
      case 'break':
        clip = this.pickClip('break_loop', 'hit_heavy', 'idle');
        fade = 0.1;
        break;
      case 'enter':
        clip = this.pickClip('enter', 'takeoff', 'idle');
        fade = 0.05;
        force = stateChanged;
        break;
      case 'stagger':
        clip = a.hp < a.maxHp * 0.45
          ? this.pickClip('hit_heavy', 'hit')
          : this.pickClip('hit', 'hit_heavy');
        fade = 0.05;
        force = stateChanged || a.t <= 1;
        break;
      case 'dodge':
        clip = this.pickClip('dodge', 'move');
        speed = 1.3;
        fade = 0.06;
        force = stateChanged;
        break;
      case 'attack': {
        const inst = a.attack!;
        const m = inst.move;
        const sk = m.shape.kind;
        const isNewAttack = inst.id !== this.lastAttackId;
        this.lastAttackId = inst.id;
        if (m.power >= 80 && this.hasClip('special')) {
          clip = 'special';
        } else if (sk === 'dash') {
          clip = this.pickClip('dive_attack', 'roll_tackle', 'pounce', 'super_hop', 'skill_dash', 'attack_b', 'attack_a');
        } else if (sk === 'shot') {
          clip = this.pickClip('skill_shot', 'orbit_cast', 'attack_a');
        } else if (sk === 'beam') {
          clip = this.pickClip('skill_beam', 'special', 'attack_b', 'attack_a');
        } else if (sk === 'ring') {
          clip = this.pickClip('earth_stomp', 'spore_spin', 'shiko_stomp', 'drum_beat', 'chest_drum', 'bell_toll', 'splash_shake', 'skill_ring', 'special', 'attack_b');
        } else if (sk === 'spot') {
          clip = this.pickClip('orbit_cast', 'antler_rear', 'skill_spot', 'special', 'attack_b');
        } else if (sk === 'self') {
          clip = this.pickClip('mirror_guard', 'belly_drum', 'joy_twirl', 'pulse_rise', 'skill_buff', 'idle');
        } else if (sk === 'guard') {
          clip = this.pickClip('counter_ready', 'mirror_guard', 'guard', 'idle');
        } else if (sk === 'trap' || sk === 'field') {
          clip = this.pickClip('special', 'roar', 'attack_b', 'idle');
        } else {
          clip = (m.combo === 3 || m.power >= 55)
            ? this.pickClip('blade_combo', 'attack_b', 'attack_a')
            : this.pickClip('attack_a', 'attack_b');
        }
        const totalSec = Math.max(0.28, (m.startup + m.active + m.recovery) / 60);
        const raw = clip ? this.actions.get(clip)?.getClip().duration ?? 0.8 : 0.8;
        speed = Math.min(2.2, Math.max(0.65, raw / totalSec));
        fade = 0.07;
        force = isNewAttack;
        break;
      }
      default:
        if (this.victoryT > 0) {
          this.victoryT = Math.max(0, this.victoryT - dt);
          clip = this.pickClip('victory', 'happy', 'roar', 'idle');
          fade = 0.1;
        } else if (this.monsterClipT > 0 && this.monsterClip) {
          this.monsterClipT = Math.max(0, this.monsterClipT - dt);
          clip = this.monsterClip;
          fade = 0.1;
        } else if ((a.counterT > 0 || (a.guardFrames ?? 0) > 0) && a.moving <= 0.15 && this.hasClip('counter_ready')) {
          clip = 'counter_ready';
          fade = 0.08;
        } else if (a.moving > 0.07) {
          this.fidgetT = 0;
          const isAerialOrFloat = this.floats || this.hover > 0.08 || a.species.shape === 'bird' || a.species.shape === 'floater';
          clip = isAerialOrFloat
            ? this.pickClip('fly_loop', 'spirit_glide', 'move', 'idle')
            : this.pickClip('move', 'idle');
          speed = 0.85 + Math.min(0.65, a.moving * 0.5);
          fade = 0.14;
        } else if (a.side !== 0 && !a.engaged && !a.boss && night > 0.55 && this.hasClip('sleep_loop')) {
          clip = 'sleep_loop';
          fade = 0.25;
        } else if (a.side !== 0 && !a.engaged && !a.boss && ((time + a.id * 7.3) % 18) < 3.6 && this.hasClip('eat')) {
          clip = 'eat';
          fade = 0.22;
        } else if (this.fidgetT > 0 && this.hasClip('fidget')) {
          this.fidgetT = Math.max(0, this.fidgetT - dt);
          clip = 'fidget';
          fade = 0.14;
        } else {
          if (this.hasClip('fidget') && a.state === 'idle' && !a.engaged) {
            this.fidgetCd -= dt;
            if (this.fidgetCd <= 0) {
              const h = ((a.id * 2654435761) >>> 0) % 100 / 100;
              this.fidgetT = 1.5;
              this.fidgetCd = 6.5 + h * 7.5;
              clip = 'fidget';
              fade = 0.14;
              force = true;
            } else {
              clip = this.pickClip('idle');
              fade = 0.16;
            }
          } else {
            clip = this.pickClip('idle');
            fade = 0.16;
          }
        }
        break;
    }
    if (clip) this.playClip(clip, speed, fade, force);
    this.mixer!.update(Math.min(dt, 0.05));
  }

  /** 部位を 付け根で 回す（歩く・攻める・ひるむ・ゆれる）。体ぜんたいの のびちぢみに 重ねる */
  private animateParts(a: Actor, time: number): void {
    const P = this.parts!;
    const mv = Math.min(1, a.moving);
    const w = time * (9 + a.speed);
    const step = mv > 0.05 ? Math.sin(w) * mv : 0;
    let legSwing = 0.7 * step, armSwing = -0.55 * step;
    let armL = armSwing, armR = -armSwing, armLift = 0, head = Math.sin(time * 1.7 + a.id) * 0.04, jaw = 0, reach = 0;
    let wing = 0.12 + Math.sin(time * 3 + a.id) * 0.06, tailSwing = 0.16, tailLift = 0;
    if (this.hover > 0 || this.floats || mv > 0.05) wing = 0.35 + Math.sin(time * 16) * 0.5;
    if (mv > 0.05) tailSwing = 0.3;
    switch (a.state) {
      case 'attack': {
        const m = a.attack!.move;
        const sk = m.shape.kind;
        const melee = sk === 'arc' || sk === 'dash' || sk === 'ring';
        if (a.t <= m.startup) {
          const k = Math.min(1, a.t / Math.max(6, m.startup));
          head = -0.3 * k; tailLift = 0.4 * k; reach = -0.4 * k;
          if (melee) { armLift = -1.5 * k; } else { armLift = -1.2 * k; }
          armL = armR = 0;
        } else if (a.t <= m.startup + m.active) {
          head = 0.45; jaw = 0.6; reach = 1;
          armLift = melee ? 0.9 : -1.45; armL = armR = 0; tailLift = -0.3; wing = 0.9;
        } else {
          const k = 1 - Math.min(1, (a.t - m.startup - m.active) / Math.max(1, m.recovery));
          head = 0.45 * k; jaw = 0.6 * k; reach = k; armLift = (melee ? 0.9 : -1.45) * k; armL = armR = 0;
        }
        legSwing = 0;
        break;
      }
      case 'dodge': legSwing = 0.9; armL = armR = 0; armLift = 0.9; head = 0.3; wing = 1.0; break;
      case 'stagger': head = -0.5; armLift = -0.6; armL = armR = 0; legSwing = 0; break;
      case 'break': head = 0.5 + Math.sin(time * 9) * 0.06; armLift = 0.4; armL = armR = 0; legSwing = 0; tailSwing = 0.04; wing = 0.05; break;
      case 'faint': head = 0.6; armLift = 0.5; armL = armR = 0; legSwing = 0; tailSwing = 0; wing = 0; break;
      default: break;
    }
    rot(P.legA, legSwing); rot(P.legB, -legSwing);
    if (this.looseArms) {
      // 浮いた 手：ふわふわ 上下し、攻めの ときに 前へ 突き出す
      for (const p of [...P.armL, ...P.armR]) {
        p.node.position.y = p.py + Math.sin(time * 2.6 + p.k * 1.9) * 0.05 * this.height - armLift * 0.06 * this.height;
        p.node.position.z = p.pz + reach * 0.22 * this.height;
      }
    } else {
      rot(P.armL, armL + armLift); rot(P.armR, armR + armLift);
    }
    rot(P.head, head);
    rot(P.jaw, jaw);
    rot(P.wingL, 0, 0, -wing); rot(P.wingR, 0, 0, wing);
    // しっぽは 付け根から 順に、少しずつ 遅れて 振れる
    for (const p of P.tail) rot1(p, -tailLift * 0.5, Math.sin(time * 3.2 + a.id - p.k * 0.7) * tailSwing, 0);
    for (const p of P.tuft) rot1(p, Math.sin(time * 2.3 + p.k * 1.3) * 0.1 + step * 0.12, 0, Math.sin(time * 1.9 + p.k * 2.1) * 0.08);
  }

  /** 位置と 向きを そのまま 置く（騎乗中の ライダー同期用） */
  placeLocked(pos: THREE.Vector3, yaw: number): void {
    this.group.position.copy(pos);
    this.yaw = yaw;
    this.yawVel = 0;
    this.group.rotation.y = yaw;
  }

  /** 人（主人公・トレーナー）の 動き（ライド種別・しゃがみ隠密・単発アクションに対応） */
  animateHuman(
    moving: number, time: number, dt = 1 / 60,
    opts?: { bank?: number; airborne?: boolean; rideKind?: 'land' | 'water' | 'glide' | 'fly'; crouching?: boolean; mountPitch?: number; mountRoll?: number; locked?: boolean },
  ): void {
    const riding = !!opts?.rideKind || opts?.airborne !== undefined || opts?.bank !== undefined;
    if (riding) {
      const bank = opts?.bank ?? 0;
      const airborne = !!opts?.airborne;
      const rk = opts?.rideKind ?? 'land';
      if (this.mixer) {
        const want = (airborne || rk === 'fly' || rk === 'glide' || (rk === 'land' && moving > 0.6))
          ? this.pickClip('ride_lean', 'ride_sit', 'idle')
          : rk === 'water'
          ? this.pickClip('ride_stand', 'ride_sit', 'idle')
          : this.pickClip('ride_sit', 'idle');
        if (want) this.playClip(want, moving > 0.05 ? 1.05 : 1, 0.16);
        this.mixer.update(Math.min(dt, 0.05));
      }
      if (opts?.locked) {
        // マウントのサドル座標に完全同期済み。二重の上下揺れは加えず姿勢傾きだけ合わせる
        this.body.position.y = 0;
        const leanPitch = (opts.mountPitch ?? 0) * 0.65 + (airborne ? 0.14 : 0.08 + Math.min(1, moving) * 0.06);
        const leanRoll = (opts.mountRoll ?? -bank * 0.25) * 0.78;
        this.body.rotation.set(leanPitch, 0, leanRoll);
      } else {
        this.body.position.y = airborne ? Math.sin(time * 5.2) * 0.08 : Math.abs(Math.sin(time * 13)) * 0.06 * Math.min(1, moving);
        this.body.rotation.set(airborne ? 0.24 : 0.16 + Math.min(1, moving) * 0.08, 0, -bank * (airborne ? 0.35 : 0.2));
      }
      return;
    }
    this.body.rotation.z = 0;
    const crouching = !!opts?.crouching;
    if (this.mixer) {
      if (this.humanClipTimer > 0) {
        this.humanClipTimer = Math.max(0, this.humanClipTimer - dt);
      } else if (crouching) {
        const want = moving > 0.05
          ? (this.pickClip('crouch_move', 'move', 'idle') ?? 'idle')
          : (this.pickClip('crouch_idle', 'idle') ?? 'idle');
        this.playClip(want, moving > 0.05 ? 0.9 : 1, 0.16);
      } else {
        const want = moving > 0.05 ? (this.pickClip('move', 'idle') ?? 'idle') : 'idle';
        this.playClip(want, moving > 0.05 ? 1.1 : 1, 0.14);
      }
      const hasCrouchClip = this.hasClip('crouch_idle') || this.hasClip('crouch_move');
      const crouchDip = crouching && !hasCrouchClip ? -0.14 : 0;
      this.body.position.y = (moving > 0.05 ? Math.abs(Math.sin(time * 11)) * 0.03 : 0) + crouchDip;
      this.body.rotation.x = crouching ? 0.14 : (moving > 0.05 ? 0.05 : 0);
      this.mixer.update(Math.min(dt, 0.05));
      return;
    }
    this.body.position.y = (moving > 0.05 ? Math.abs(Math.sin(time * 11)) * 0.07 : Math.sin(time * 2) * 0.01) + (crouching ? -0.14 : 0);
    this.body.rotation.x = crouching ? 0.22 : (moving > 0.05 ? 0.12 : 0);
    const P = this.parts;
    if (!P) return;
    const step = moving > 0.05 ? Math.sin(time * 11) * Math.min(1, moving) : 0;
    rot(P.legA, 0.75 * step); rot(P.legB, -0.75 * step);
    rot(P.armL, -0.6 * step); rot(P.armR, 0.6 * step);
    rot(P.head, Math.sin(time * 1.5) * 0.03);
  }

  /** 人物（主人公・トレーナー）。納品された モデルが あれば それを、無ければ 仮の 形を 使う */
  static forHuman(id: string, coat: number, hat: number, height: number, tint?: number): ModelView {
    const d = delivered.get(id);
    if (!d) return new ModelView(humanGeometry(coat, hat), height);
    d.lastUsed = ++modelTick;
    const v = new ModelView(null, d.height, 0);
    const obj = cloneModel(d.root);
    v.adopt(obj, false, tint);
    v.body.add(obj);
    v.cacheSockets(obj);
    v.bindClips(obj, d.clips);
    const parts = findParts(obj);
    if (parts.any) v.parts = parts;
    return v;
  }
}
