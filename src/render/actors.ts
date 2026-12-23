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
/** トゥーンの 陰影（3 段階） */
export function toonGradient(): THREE.DataTexture {
  if (!gradient) {
    gradient = new THREE.DataTexture(new Uint8Array([110, 110, 110, 255, 190, 190, 190, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
    gradient.minFilter = gradient.magFilter = THREE.NearestFilter;
    gradient.needsUpdate = true;
  }
  return gradient;
}

const outlineMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  uniforms: { uT: { value: 0.035 } },
  vertexShader: 'uniform float uT; void main(){ vec3 p = position + normal * uT; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
  fragmentShader: 'void main(){ gl_FragColor = vec4(0.09, 0.08, 0.1, 1.0); }',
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
/** 納品された モデル（あれば 仮モデルの かわりに 使う）。種族の id → もとに なる 1 体 */
const delivered = new Map<string, { root: THREE.Object3D; height: number; hover: number }>();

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
    else if (/^tail_\d+$/.test(n)) to = P.tail;
    else if (/^tuft(_[LR]|_\d+)?$/.test(n)) to = P.tuft;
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
const rot = (ps: Part[], x: number, y = 0, z = 0): void => { for (const p of ps) rot1(p, x, y, z); };

export class ModelView {
  group = new THREE.Group();
  body = new THREE.Group();
  /** 納品された モデルの 部位（仮モデルには ない） */
  private parts: Parts | null = null;
  /** 腕が 体から 離れて 浮いている（浮遊の 手）。回さずに、上下と 前後に 動かす */
  private looseArms = false;
  /** 納品された モデルが 浮いている（浮く 高さは モデルに 入っている。ふわふわ 上下だけ 足す） */
  floats = false;
  mats: THREE.MeshToonMaterial[] = [];
  /** 近くで 描く 形（輪郭線つき）と、遠くで 描く 軽い 形 */
  private full: THREE.Object3D[] = [];
  private low: THREE.Object3D[] = [];
  private far = false;
  height: number;
  hover: number;
  flash = 0;
  private yaw = 0;
  private shown = 1;
  /** 体の 一部の エフェクト（炎・光の 粒 など。表に ある 種族だけ） */
  private fx: PartFx | null = null;

  constructor(geo: THREE.BufferGeometry | null, height: number, hover = 0) {
    this.height = height; this.hover = hover;
    if (geo) {
      const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() });
      this.mats.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      this.body.add(mesh, new THREE.Mesh(geo, outlineMat));
    }
    this.group.add(this.body);
  }

  /** 納品された モデルを 登録する（その 種族は、これ以後 仮モデルの かわりに これで 出る） */
  static registerModel(speciesId: string, root: THREE.Object3D, height: number, hover = 0): void {
    delivered.set(speciesId, { root, height, hover });
    prepareSpeciesFx(speciesId, root, height);
  }
  static hasModel(id: string): boolean { return delivered.has(id); }

  static forSpecies(sp: SpeciesDef): ModelView {
    const d = delivered.get(sp.id);
    if (d) {
      // 表示の 高さは サイズクラスに 合わせる（図鑑の 高さとは 別。小さい 種族も 操作しやすい 大きさに）
      // 浮いている 種族は、体の 大きさ（いちばん 下から 上まで）を 合わせ、浮く 高さは そのぶん 上に 足す
      const H = SIZE_HEIGHT[sp.size];
      const k = H / Math.max(0.01, d.height - d.hover);
      const v = new ModelView(null, H + d.hover * k, 0);
      v.floats = d.hover > 0;
      const obj = cloneModel(d.root);
      obj.scale.multiplyScalar(k);
      v.adopt(obj, true);
      v.body.add(obj);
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
    return new ModelView(g.geo, g.height, g.hover);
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

  /** 位置と 向きを 置く（向きは なめらかに 追う） */
  place(x: number, y: number, z: number, fx: number, fz: number, dt: number): void {
    this.group.position.set(x, y, z);
    const want = Math.atan2(fx, fz);
    let d = want - this.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    this.yaw += d * Math.min(1, dt * 18);
    this.group.rotation.y = this.yaw;
  }

  /** モンスターの 状態から 動きを 付ける */
  animate(a: Actor, time: number, dt: number): void {
    const b = this.body;
    let sx = 1, sy = 1, sz = 1, py = this.hover + (this.hover > 0 || this.floats ? Math.sin(time * 2.2 + a.id) * 0.08 : 0), pz = 0, rx = 0, rz = 0;
    let show = 1;
    const br = Math.sin(time * 2.4 + a.id * 1.7) * 0.02;
    sy += br; sx -= br * 0.5; sz -= br * 0.5;
    if (a.moving > 0.05) {
      const w = time * (9 + a.speed);
      py += Math.abs(Math.sin(w)) * 0.09 * this.height * Math.min(1, a.moving);
      rx += 0.12 * Math.min(1, a.moving);
    }
    switch (a.state) {
      case 'attack': {
        const m = a.attack!.move;
        if (a.t <= m.startup) {
          // ためる
          const k = Math.min(1, a.t / Math.max(6, m.startup));
          sy *= 1 - 0.18 * k; sx *= 1 + 0.1 * k; sz *= 1 + 0.1 * k; pz -= 0.18 * this.height * k; rx -= 0.15 * k;
        } else if (a.t <= m.startup + m.active) {
          sy *= 1.1; sz *= 1.12; pz += 0.3 * this.height; rx += 0.3;
        } else {
          const k = 1 - Math.min(1, (a.t - m.startup - m.active) / Math.max(1, m.recovery));
          pz += 0.3 * this.height * k; rx += 0.3 * k;
        }
        break;
      }
      case 'dodge': sy *= 0.72; sz *= 1.3; rx += 0.5; break;
      case 'stagger': rx -= 0.45 * (1 - a.t / 16); pz -= 0.12; break;
      case 'break': rz = 0.55 + Math.sin(time * 9) * 0.08; sy *= 0.85; py -= 0.05; break;
      case 'enter': { const k = Math.min(1, a.t / 10); sx *= k; sy *= 0.4 + 0.75 * k; sz *= k; break; }
      case 'faint': { const k = Math.min(1, a.t / 36); rz = 1.4 * k; show = 1 - k; break; }
      default: break;
    }
    this.shown += (show - this.shown) * Math.min(1, dt * 14);
    const s = Math.max(0.001, this.shown);
    b.scale.set(sx * s, sy * s, sz * s);
    b.position.set(0, py, pz);
    b.rotation.set(rx, 0, rz);
    // 当たった ときの 光
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 5);
    const f = this.flash;
    let er = f, eg = f, eb = f * 0.9;
    if (a.state === 'break') { er = 0.35 + f; eg = 0.3 + f; eb = 0.05; }
    else if (a.invul > 0 && a.state !== 'dodge') { er = 0.2; eg = 0.45; eb = 0.6; }
    for (const m of this.mats) m.emissive.setRGB(er, eg, eb);
    if (this.parts) this.animateParts(a, time);
    this.fx?.update(dt, time, this.far, this.shown < 0.3 || a.state === 'enter');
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

  /** 人（主人公・トレーナー）の 動き */
  animateHuman(moving: number, time: number): void {
    this.body.position.y = moving > 0.05 ? Math.abs(Math.sin(time * 11)) * 0.07 : Math.sin(time * 2) * 0.01;
    this.body.rotation.x = moving > 0.05 ? 0.12 : 0;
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
    const v = new ModelView(null, d.height, 0);
    const obj = cloneModel(d.root);
    v.adopt(obj, false, tint);
    v.body.add(obj);
    const parts = findParts(obj);
    if (parts.any) v.parts = parts;
    return v;
  }
}
