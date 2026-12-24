/**
 * 体の 一部を「エフェクト」で 見せる（炎・光・湯気・火花・葉 など）。
 * 絵から 作った モデルは、炎や 光まで 固い ポリゴンの かたまりに なる。そこを、
 *   - 炎：ポリゴンを 消して、ゆらめく 炎（カメラを 向く 板に、シェーダで 描く）に 置きかえる
 *   - 光：テクスチャの 色で 場所を 決めて、その 色の 所だけ 自分で 光らせ、明るさを ゆらす
 *   - うすい 羽：網目で 透かす
 *   - 粒：火の粉・火花・湯気・葉・花びら・きらめきを、部位の 位置から 出す
 * で 直す。どの 種族の どこを どう するかは、下の 表（SPECIES_FX）に 書く。位置は 骨の 名前で 決め、数字は 持たない。
 */
import * as THREE from 'three';
import type { TypeId } from '../sim/types';
import { Particles, type ParticleShape } from './particles';

/** エフェクトの 時計（すべての 材質で 共有する） */
export const fxTime = { value: 0 };
const camPos = new THREE.Vector3();
const camUp = new THREE.Vector3(0, 1, 0);
let sink: Particles | null = null;

/** 毎フレーム、描く 前に 呼ぶ（時計と カメラ、粒の 出し先） */
export function setFxFrame(time: number, camera: THREE.Camera, particles: Particles | null): void {
  fxTime.value = time;
  camera.getWorldPosition(camPos);
  camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
  sink = particles;
}

type Anchor = 'top' | 'center' | 'bottom' | 'back' | 'front';
type Tint = 'fire' | 'blue' | 'ghost';
type EmitKind = 'ember' | 'spark' | 'twinkle' | 'steam' | 'leaf' | 'petal' | 'wisp' | 'drop';

/** 場所：骨に 付いた 面の かたまりの、上・中心・下・後ろ・前 */
interface Spot { bone: string | string[]; anchor?: Anchor; /** 上へ ずらす（体の 高さの 何倍か） */ lift?: number }
interface FlameDef extends Spot { /** 炎の 高さ（体の 高さの 何倍か） */ size: number; width?: number; tint?: Tint }
interface EmitDef extends Spot { kind: EmitKind; /** 1 秒に 出る 数 */ rate: number; /** 出る 範囲（体の 高さの 何倍か） */ radius?: number; colors?: number[] }
interface GlowDef { /** 光らせる 所の、テクスチャの 色 */ key: number; /** 色の 近さ（0〜1） */ tol: number; /** 光の 色 */ color: number; mix?: number; /** ゆれの 速さと 幅 */ pulse?: [number, number] }
export interface SpeciesFx {
  /** ポリゴンを 消す 部位（炎に 置きかえる 所） */
  hide?: string[];
  /** 網目で 透かす 部位（うすい 羽） */
  sheer?: string[];
  glow?: GlowDef;
  flames?: FlameDef[];
  emit?: EmitDef[];
}

export const SPECIES_FX: Record<string, SpeciesFx> = {
  // ほのお：しっぽの 炎は ポリゴンを やめて、ゆらめく 炎に する
  hiitachi: {
    hide: ['tail_02', 'tail_03'],
    flames: [{ bone: ['tail_02', 'tail_03'], anchor: 'bottom', size: 0.6, width: 0.8 }, { bone: ['tail_02', 'tail_03'], anchor: 'bottom', size: 0.36, width: 0.9, lift: 0.02 }],
    emit: [{ bone: ['tail_02', 'tail_03'], anchor: 'center', kind: 'ember', rate: 5, radius: 0.12 }],
  },
  hokuchi: {
    flames: [{ bone: 'tail_01', anchor: 'top', size: 0.36, lift: -0.02 }],
    emit: [{ bone: 'tail_01', anchor: 'top', kind: 'ember', rate: 2.5, radius: 0.05 }],
  },
  hibanagiri: {
    flames: [{ bone: 'tail_02', anchor: 'top', size: 0.34, lift: -0.06 }, { bone: 'tail_02', anchor: 'center', size: 0.3 }],
    emit: [{ bone: 'tail_02', anchor: 'center', kind: 'ember', rate: 5, radius: 0.16 }],
  },
  pokapii: { emit: [{ bone: 'tuft', anchor: 'top', kind: 'steam', rate: 1.6, radius: 0.12 }] },
  yuagari: { emit: [{ bone: 'body', anchor: 'top', kind: 'steam', rate: 3.2, radius: 0.22 }] },
  // でんき：青い もようを 光らせ、火花を 散らす
  narukamo: {
    glow: { key: 0x1fe0f2, tol: 0.42, color: 0x6ff6ff, mix: 0.6, pulse: [7, 0.25] },
    emit: [{ bone: 'head', anchor: 'top', kind: 'spark', rate: 2.2, radius: 0.1 }, { bone: 'tail_01', anchor: 'center', kind: 'spark', rate: 1.6, radius: 0.16 }],
  },
  chikari: {
    sheer: ['wing_L', 'wing_R'],
    glow: { key: 0xd4ee5c, tol: 0.4, color: 0xf2ff8a, mix: 0.9, pulse: [2.6, 0.3] },
    emit: [{ bone: 'tail_01', anchor: 'bottom', kind: 'twinkle', rate: 1.4, radius: 0.12, colors: [0xe8ff7a, 0xfff6a8] }],
  },
  hikarimai: {
    sheer: ['wing_L', 'wing_R', 'wing_lower_L', 'wing_lower_R'],
    glow: { key: 0xd0ee50, tol: 0.4, color: 0xf2ff8a, mix: 0.9, pulse: [2.2, 0.3] },
    emit: [{ bone: 'tail_01', anchor: 'center', kind: 'twinkle', rate: 1.8, radius: 0.16, colors: [0xe8ff7a, 0xfff6a8] }],
  },
  dontsuku: { emit: [{ bone: 'body', anchor: 'center', kind: 'spark', rate: 1.2, radius: 0.4, colors: [0xfff27a, 0xffffff] }] },
  naridaiko: { emit: [{ bone: 'body', anchor: 'top', kind: 'spark', rate: 2.4, radius: 0.5, colors: [0xfff27a, 0xffffff] }] },
  // いわ：水晶と 文様を 光らせる
  jariko: {
    glow: { key: 0x8fe3f2, tol: 0.3, color: 0xcaf8ff, mix: 0.8, pulse: [1.6, 0.35] },
    emit: [{ bone: 'body', anchor: 'center', kind: 'twinkle', rate: 0.8, radius: 0.5, colors: [0xbff4ff, 0xffffff] }],
  },
  runemask: {
    glow: { key: 0x4fe6da, tol: 0.42, color: 0x8ffff0, mix: 0.9, pulse: [1.8, 0.35] },
    emit: [{ bone: 'body', anchor: 'center', kind: 'twinkle', rate: 1.2, radius: 0.6, colors: [0x8ffff0, 0xffffff] }],
  },
  // くさ・フェアリー：葉や 花びらが 舞う
  nishikimori: { emit: [{ bone: 'head', anchor: 'top', kind: 'leaf', rate: 1.1, radius: 0.22 }] },
  watahime: { emit: [{ bone: 'body', anchor: 'top', kind: 'petal', rate: 0.9, radius: 0.3 }] },
  watagumo: { emit: [{ bone: 'body', anchor: 'center', kind: 'twinkle', rate: 0.7, radius: 0.5, colors: [0xfff2c8, 0xffd8ee] }] },
  oobake: { emit: [{ bone: 'body', anchor: 'center', kind: 'wisp', rate: 1.6, radius: 0.5 }] },
  namihashi: { emit: [{ bone: 'body', anchor: 'center', kind: 'drop', rate: 0.9, radius: 0.4 }] },
  // ── P3 / P4 種族エフェクト ──
  enzan: {
    hide: ['flame_back', 'flame_tail'],
    flames: [
      { bone: 'flame_back', anchor: 'bottom', size: 0.65, width: 0.95, tint: 'fire' },
      { bone: 'flame_tail', anchor: 'bottom', size: 0.35, width: 0.7, tint: 'fire' },
    ],
    glow: { key: 0xff8c24, tol: 0.36, color: 0xffc448, mix: 0.75, pulse: [3.2, 0.25] },
    emit: [
      { bone: 'volcano', anchor: 'top', kind: 'ember', rate: 5.0, radius: 0.24 },
      { bone: 'volcano', anchor: 'top', kind: 'steam', rate: 2.0, radius: 0.26 },
    ],
  },
  yomiakari: {
    hide: ['flame_01'],
    flames: [{ bone: 'flame_01', anchor: 'bottom', size: 0.42, width: 0.68, tint: 'ghost' }],
    emit: [{ bone: 'flame_01', anchor: 'center', kind: 'wisp', rate: 2.4, radius: 0.14 }],
  },
  dengasa: {
    glow: { key: 0x55f0ff, tol: 0.38, color: 0x98ffff, mix: 0.85, pulse: [5.5, 0.3] },
    emit: [
      { bone: 'bell', anchor: 'center', kind: 'spark', rate: 2.2, radius: 0.38 },
      { bone: 'tuft_1_tip', anchor: 'bottom', kind: 'spark', rate: 1.0, radius: 0.12 },
    ],
  },
  tsukigane: {
    glow: { key: 0x72f2ff, tol: 0.36, color: 0xb8ffff, mix: 0.85, pulse: [2.2, 0.28] },
    emit: [{ bone: 'tail_02', anchor: 'center', kind: 'wisp', rate: 2.2, radius: 0.2 }],
  },
  kagamimori: {
    glow: { key: 0x45e8d8, tol: 0.38, color: 0x98fff8, mix: 0.88, pulse: [2.0, 0.32] },
    emit: [{ bone: 'mirror_fx', anchor: 'center', kind: 'twinkle', rate: 2.2, radius: 0.4, colors: [0x88fff4, 0xffe890] }],
  },
  ginsetsu: {
    glow: { key: 0x90e8ff, tol: 0.34, color: 0xd8fbff, mix: 0.7, pulse: [2.4, 0.22] },
    emit: [
      { bone: 'antler_L', anchor: 'top', kind: 'twinkle', rate: 1.5, radius: 0.2, colors: [0xc8f6ff, 0xffffff] },
      { bone: 'antler_R', anchor: 'top', kind: 'twinkle', rate: 1.5, radius: 0.2, colors: [0xc8f6ff, 0xffffff] },
    ],
  },
  tsuraragi: {
    glow: { key: 0x78e6ff, tol: 0.36, color: 0xd2faff, mix: 0.72, pulse: [3.5, 0.22] },
    emit: [
      { bone: 'lance_tip_L', anchor: 'center', kind: 'twinkle', rate: 1.3, radius: 0.12, colors: [0xa8f2ff, 0xffffff] },
      { bone: 'lance_tip_R', anchor: 'center', kind: 'twinkle', rate: 1.3, radius: 0.12, colors: [0xa8f2ff, 0xffffff] },
    ],
  },
  fubukimashira: { emit: [{ bone: 'chest', anchor: 'center', kind: 'twinkle', rate: 2.2, radius: 0.45, colors: [0xd4f4ff, 0xffffff] }] },
  furappe: { emit: [{ bone: 'head', anchor: 'top', kind: 'twinkle', rate: 1.8, radius: 0.24, colors: [0xbff8ff, 0xffd6ee] }] },
  amakakeru: {
    glow: { key: 0xffd448, tol: 0.34, color: 0xfff2a0, mix: 0.65, pulse: [2.8, 0.22] },
    emit: [
      { bone: 'wing_feather_L', anchor: 'center', kind: 'twinkle', rate: 1.6, radius: 0.22, colors: [0xffe880, 0xffffff] },
      { bone: 'wing_feather_R', anchor: 'center', kind: 'twinkle', rate: 1.6, radius: 0.22, colors: [0xffe880, 0xffffff] },
    ],
  },
  unryu: {
    emit: [
      { bone: 'mane_fx', anchor: 'center', kind: 'steam', rate: 2.0, radius: 0.26 },
      { bone: 'tail_03', anchor: 'center', kind: 'twinkle', rate: 1.6, radius: 0.22, colors: [0xd8f4ff, 0xffffff] },
    ],
  },
  kageegitsune: {
    glow: { key: 0xa855f7, tol: 0.36, color: 0xd898ff, mix: 0.8, pulse: [3.8, 0.28] },
    emit: [
      { bone: 'tail_01', anchor: 'top', kind: 'wisp', rate: 2.0, radius: 0.22 },
      { bone: 'tail_02', anchor: 'top', kind: 'wisp', rate: 1.6, radius: 0.18 },
    ],
  },
  oboromusha: {
    glow: { key: 0x60e8ff, tol: 0.36, color: 0xb8f8ff, mix: 0.85, pulse: [3.0, 0.25] },
    emit: [{ bone: 'cape_fx', anchor: 'bottom', kind: 'wisp', rate: 2.4, radius: 0.26 }],
  },
  dokugasa: { emit: [{ bone: 'cap', anchor: 'bottom', kind: 'twinkle', rate: 2.0, radius: 0.34, colors: [0xc464f8, 0xd8ff78] }] },
  yunohana: {
    glow: { key: 0x72f0d0, tol: 0.36, color: 0xc0fff0, mix: 0.8, pulse: [2.6, 0.25] },
    emit: [
      { bone: 'crystal_crown', anchor: 'top', kind: 'steam', rate: 2.0, radius: 0.18 },
      { bone: 'crystal_crown', anchor: 'top', kind: 'twinkle', rate: 1.4, radius: 0.16, colors: [0xfff08a, 0xffffff] },
    ],
  },
  kintsugi: {
    glow: { key: 0xf0c240, tol: 0.3, color: 0xffe888, mix: 0.72, pulse: [1.8, 0.24] },
    emit: [{ bone: 'rim', anchor: 'top', kind: 'twinkle', rate: 1.5, radius: 0.24, colors: [0xffe478, 0xffffff] }],
  },
  kiraseki: { emit: [{ bone: 'body', anchor: 'center', kind: 'twinkle', rate: 1.6, radius: 0.45, colors: [0x7ef4ff, 0xffffff] }] },
  iouseki: { emit: [{ bone: 'body', anchor: 'top', kind: 'wisp', rate: 1.8, radius: 0.4, colors: [0xc868ff, 0xffe066] }] },
  karamusha: { emit: [{ bone: 'arm_L', anchor: 'center', kind: 'twinkle', rate: 1.8, radius: 0.28, colors: [0x5ce8ff, 0xd8fbff] }] },
  tekage: { emit: [{ bone: 'tail_02', anchor: 'center', kind: 'wisp', rate: 1.5, radius: 0.24, colors: [0x8c54d8, 0x4a2a70] }] },
  bonbori: {
    flames: [{ bone: 'head', anchor: 'top', size: 0.32, width: 0.65, tint: 'ghost' }],
    emit: [{ bone: 'head', anchor: 'top', kind: 'wisp', rate: 1.6, radius: 0.2, colors: [0xb468ff, 0xffb868] }],
  },
  birikura: { emit: [{ bone: 'tuft_1', anchor: 'center', kind: 'spark', rate: 2.0, radius: 0.32, colors: [0xffe848, 0x88f4ff] }] },
  ryuugane: { emit: [{ bone: 'chest', anchor: 'center', kind: 'ember', rate: 2.2, radius: 0.34, colors: [0xff6a2c, 0xffd068] }] },
  hoshiryu: { emit: [{ bone: 'wing_tip_L', anchor: 'center', kind: 'twinkle', rate: 2.4, radius: 0.5, colors: [0x94e8ff, 0xfff0a0] }] },
  kagegatana: { emit: [{ bone: 'hand_L', anchor: 'center', kind: 'twinkle', rate: 1.8, radius: 0.28, colors: [0xe84858, 0xffffff] }] },
  shiroganezuru: { emit: [{ bone: 'wing_feather_L', anchor: 'center', kind: 'twinkle', rate: 2.0, radius: 0.45, colors: [0xe6f4ff, 0xffffff] }] },
};

interface KindDef {
  shape: ParticleShape; life: [number, number]; size: [number, number]; vy: [number, number]; spread: number;
  gravity: number; drag: number; sway: number; grow: number; spin: number; colors: number[];
}
const KINDS: Record<EmitKind, KindDef> = {
  ember: { shape: 0, life: [0.6, 1.2], size: [0.05, 0.1], vy: [0.5, 1.1], spread: 0.18, gravity: -0.25, drag: 0.45, sway: 0.2, grow: 0.3, spin: 0, colors: [0xff7a1e, 0xffb43c, 0xffe08a] },
  spark: { shape: 1, life: [0.16, 0.38], size: [0.16, 0.34], vy: [-0.2, 0.4], spread: 0.5, gravity: 0, drag: 0.2, sway: 0, grow: 1, spin: 0, colors: [0x7fefff, 0xfff68a, 0xffffff] },
  twinkle: { shape: 1, life: [0.5, 1.0], size: [0.12, 0.24], vy: [0.02, 0.18], spread: 0.06, gravity: 0, drag: 0.6, sway: 0.05, grow: 1, spin: 0.8, colors: [0xffffff] },
  steam: { shape: 2, life: [1.2, 2.0], size: [0.1, 0.16], vy: [0.22, 0.4], spread: 0.05, gravity: 0, drag: 0.7, sway: 0.06, grow: 2.2, spin: 0, colors: [0xffffff] },
  leaf: { shape: 3, life: [2.2, 3.4], size: [0.1, 0.15], vy: [-0.05, 0.2], spread: 0.25, gravity: 0.5, drag: 0.25, sway: 0.4, grow: 1, spin: 3.2, colors: [0xd8481c, 0xf09a22, 0xb8301a, 0xe8c23a] },
  petal: { shape: 3, life: [2.2, 3.4], size: [0.08, 0.12], vy: [0.0, 0.25], spread: 0.25, gravity: 0.4, drag: 0.25, sway: 0.45, grow: 1, spin: 3.6, colors: [0xffa8c8, 0xffc8dc, 0xfff0f4] },
  wisp: { shape: 2, life: [1.0, 1.8], size: [0.14, 0.22], vy: [0.15, 0.4], spread: 0.1, gravity: 0, drag: 0.6, sway: 0.15, grow: 1.6, spin: 0, colors: [0x3a2a58, 0x4a3470] },
  drop: { shape: 0, life: [0.5, 0.8], size: [0.05, 0.08], vy: [0.2, 0.6], spread: 0.3, gravity: 2.4, drag: 0.8, sway: 0, grow: 0.6, spin: 0, colors: [0x8fd8ff, 0xd0f0ff] },
};
const linear = new Map<number, THREE.Color>();
const lin = (hex: number): THREE.Color => { let c = linear.get(hex); if (!c) { c = new THREE.Color(hex); linear.set(hex, c); } return c; };

// ---- 炎（カメラを 向く 板に、シェーダで 描く。色は 3 段の ぬり分け） ----
const flameVert = /* glsl */ `
varying vec2 vUv;
varying float vSeed;
#include <fog_pars_vertex>
void main(){
  vUv = uv;
  vSeed = fract(modelMatrix[3].x * 0.37 + modelMatrix[3].z * 0.71 + modelMatrix[1].y * 1.9);
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const flameFrag = /* glsl */ `
uniform float uFxTime;
uniform vec3 uOuter; uniform vec3 uMid; uniform vec3 uCore;
varying vec2 vUv;
varying float vSeed;
#include <fog_pars_fragment>
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main(){
  float y = vUv.y;
  float t = uFxTime;
  float n1 = noise(vec2(vUv.x * 2.6 + vSeed * 9.0, y * 2.0 - t * 1.7));
  float n2 = noise(vec2(vUv.x * 6.0 - vSeed * 5.0, y * 4.6 - t * 3.3));
  float n = n1 * 0.62 + n2 * 0.38;
  // 上へ 行くほど 横に ゆれる
  float x = (vUv.x - 0.5) * 2.0 + (n1 - 0.5) * 0.85 * y + sin(t * 5.0 + vSeed * 20.0 + y * 4.0) * 0.06 * y;
  // 幅：下は 丸く、上は 細く とがる
  float w = y < 0.22 ? 0.72 * sqrt(max(0.0, y / 0.22) * (2.0 - y / 0.22)) : 0.72 * pow(max(0.0, 1.0 - (y - 0.22) / 0.78), 0.85);
  float d = 1.0 - abs(x) / max(w, 0.001);
  // ふちを 炎の 舌の 形に 欠く
  float f = d - (1.0 - n) * (0.25 + 1.05 * y);
  float a = smoothstep(0.0, 0.05, f);
  if (a < 0.01) discard;
  vec3 col = mix(uOuter, uMid, smoothstep(0.16, 0.21, f));
  col = mix(col, uCore, smoothstep(0.42, 0.47, f) * smoothstep(0.95, 0.5, y));
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;
const flameGeo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
const TINTS: Record<Tint, [number, number, number]> = {
  fire: [0xff4a14, 0xffa41e, 0xfff3a8],
  blue: [0x2a6cff, 0x58c8ff, 0xe8fbff],
  ghost: [0x5a2aa8, 0xa868f0, 0xf0d8ff],
};
const flameMats = new Map<Tint, THREE.ShaderMaterial>();
function flameMaterial(tint: Tint): THREE.ShaderMaterial {
  let m = flameMats.get(tint);
  if (!m) {
    const [o, mid, c] = TINTS[tint];
    m = new THREE.ShaderMaterial({
      vertexShader: flameVert, fragmentShader: flameFrag, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uOuter: { value: new THREE.Color(o) }, uMid: { value: new THREE.Color(mid) }, uCore: { value: new THREE.Color(c) } }]),
    });
    m.uniforms.uFxTime = fxTime;
    flameMats.set(tint, m);
  }
  return m;
}

// ---- 下ごしらえ（種族ごとに 1 回）：消す 所・透かす 所の しるしと、エフェクトを 付ける 位置 ----
interface Place { bone: string; local: THREE.Vector3 }
interface Prepared { def: SpeciesFx; height: number; flames: (Place | null)[]; emit: (Place | null)[] }
const prepared = new Map<string, Prepared>();

function skinnedMeshes(root: THREE.Object3D): THREE.SkinnedMesh[] {
  const out: THREE.SkinnedMesh[] = [];
  root.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) out.push(o as THREE.SkinnedMesh); });
  return out;
}

/**
 * 読みこんだ モデルに、その 種族の エフェクトの 下ごしらえを する。
 * 形に「消す・透かす」の しるし（頂点ごと）を 足し、材質に 光る 色を 教える。表に ない 種族は 何も しない。
 */
export function prepareSpeciesFx(id: string, root: THREE.Object3D, height: number): void {
  const def = SPECIES_FX[id];
  prepared.delete(id);
  if (!def) return;
  const all = skinnedMeshes(root);
  const main = all.find((m) => !m.userData.outline && !m.userData.lod);
  if (!main) return;
  root.updateMatrixWorld(true);
  const geo = main.geometry;
  const pos = geo.getAttribute('position'), si = geo.getAttribute('skinIndex'), sw = geo.getAttribute('skinWeight');
  if (!pos || !si || !sw) return;
  const bones = main.skeleton.bones;
  const index = new Map(bones.map((b, i) => [b.name, i] as const));
  const n = pos.count;
  /** 頂点が、その 骨たちに どれだけ 付いて いるか */
  const weightOf = (names: string[]): Float32Array => {
    const ids = new Set(names.map((b) => index.get(b)).filter((v): v is number => v !== undefined));
    const w = new Float32Array(n);
    if (ids.size === 0) return w;
    for (let v = 0; v < n; v++) {
      let s = 0;
      if (ids.has(si.getX(v))) s += sw.getX(v);
      if (ids.has(si.getY(v))) s += sw.getY(v);
      if (ids.has(si.getZ(v))) s += sw.getZ(v);
      if (ids.has(si.getW(v))) s += sw.getW(v);
      w[v] = s;
    }
    return w;
  };
  // 消す・透かす しるし
  if (def.hide?.length || def.sheer?.length) {
    const hide = def.hide?.length ? weightOf(def.hide) : null;
    const sheer = def.sheer?.length ? weightOf(def.sheer) : null;
    const fx = new Float32Array(n * 2);
    for (let v = 0; v < n; v++) { fx[v * 2] = hide && hide[v] > 0.5 ? 1 : 0; fx[v * 2 + 1] = sheer && sheer[v] > 0.5 ? 1 : 0; }
    const attr = new THREE.BufferAttribute(fx, 2);
    for (const m of all) if (m.geometry.getAttribute('position').count === n) m.geometry.setAttribute('aFx', attr);
  }
  for (const m of all) {
    const mat = m.material as THREE.Material;
    const d = { ...(mat.defines ?? {}) } as Record<string, string>;
    if (def.hide?.length || def.sheer?.length) d.PART_MASK = '';
    if (def.glow && !m.userData.outline) {
      d.GLOW_KEY = '';
      const k = new THREE.Color(def.glow.key), c = new THREE.Color(def.glow.color);
      mat.userData.glow = [k.r, k.g, k.b, c.r, c.g, c.b, def.glow.tol, def.glow.mix ?? 0.85, def.glow.pulse?.[0] ?? 0, def.glow.pulse?.[1] ?? 0];
    }
    mat.defines = d;
    mat.needsUpdate = true;
  }
  // 位置：骨に 付いた 面の かたまりから、上・中心・下・後ろ・前を 取り、骨の 中の 座標に 直す
  const p = new THREE.Vector3();
  const place = (s: Spot): Place | null => {
    const names = Array.isArray(s.bone) ? s.bone : [s.bone];
    const bi = index.get(names[0]);
    if (bi === undefined) return null;
    const w = weightOf(names);
    const pts: THREE.Vector3[] = [];
    for (let v = 0; v < n; v++) if (w[v] > 0.5) pts.push(new THREE.Vector3().fromBufferAttribute(pos, v).applyMatrix4(main.bindMatrix));
    if (pts.length === 0) return null;
    const anchor = s.anchor ?? 'center';
    const axis = anchor === 'back' || anchor === 'front' ? 'z' : 'y';
    let lo = Infinity, hi = -Infinity;
    for (const q of pts) { lo = Math.min(lo, q[axis]); hi = Math.max(hi, q[axis]); }
    const band = (hi - lo) * 0.1;
    p.set(0, 0, 0);
    let c = 0;
    for (const q of pts) {
      const ok = anchor === 'center' ? true : anchor === 'top' || anchor === 'front' ? q[axis] >= hi - band : q[axis] <= lo + band;
      if (ok) { p.add(q); c++; }
    }
    p.multiplyScalar(1 / Math.max(1, c));
    p.y += (s.lift ?? 0) * height;
    return { bone: names[0], local: p.clone().applyMatrix4(main.skeleton.boneInverses[bi]) };
  };
  prepared.set(id, { def, height, flames: (def.flames ?? []).map(place), emit: (def.emit ?? []).map(place) });
}

const UP = new THREE.Vector3(0, 1, 0);
const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3(), tmpP = new THREE.Vector3();

interface FlameRun { mesh: THREE.Mesh; bone: THREE.Object3D; local: THREE.Vector3; size: number; width: number; axis: THREE.Vector3; prev: THREE.Vector3; fresh: boolean; seed: number }
interface EmitRun { bone: THREE.Object3D; local: THREE.Vector3; def: EmitDef; kind: KindDef; acc: number }

/** 1 体ぶんの エフェクト（炎の 板と、粒の 出し口） */
export class PartFx {
  private flames: FlameRun[] = [];
  private emits: EmitRun[] = [];
  private height: number;
  private owner: THREE.Object3D;

  /** obj：その 個体の モデル（骨を 名前で 探す）。owner：炎の 板を ぶら下げる 親（個体の いちばん 上の グループ） */
  static create(id: string, obj: THREE.Object3D, owner: THREE.Object3D): PartFx | null {
    const pre = prepared.get(id);
    if (!pre) return null;
    const fx = new PartFx(pre.height, owner);
    pre.flames.forEach((pl, i) => {
      const bone = pl ? obj.getObjectByName(pl.bone) : null;
      if (!pl || !bone) return;
      const d = pre.def.flames![i];
      const mesh = new THREE.Mesh(flameGeo, flameMaterial(d.tint ?? 'fire'));
      mesh.matrixAutoUpdate = false;
      mesh.matrixWorldAutoUpdate = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 4;
      owner.add(mesh);
      fx.flames.push({ mesh, bone, local: pl.local, size: d.size, width: d.width ?? 0.55, axis: new THREE.Vector3(0, 1, 0), prev: new THREE.Vector3(), fresh: true, seed: i * 2.7 + Math.random() * 6 });
    });
    pre.emit.forEach((pl, i) => {
      const bone = pl ? obj.getObjectByName(pl.bone) : null;
      if (!pl || !bone) return;
      const d = pre.def.emit![i];
      fx.emits.push({ bone, local: pl.local, def: d, kind: KINDS[d.kind], acc: Math.random() });
    });
    return fx.flames.length || fx.emits.length ? fx : null;
  }

  private constructor(height: number, owner: THREE.Object3D) { this.height = height; this.owner = owner; }

  /** 遠い ときは 粒を 出さない（炎は 出す）。hidden：体が 見えて いない */
  update(dt: number, time: number, far: boolean, hidden: boolean): void {
    this.owner.updateMatrixWorld(true);
    for (const f of this.flames) {
      f.mesh.visible = !hidden;
      if (hidden) { f.fresh = true; continue; }
      const m = f.bone.matrixWorld;
      tmpP.copy(f.local).applyMatrix4(m);
      const scale = tmpA.setFromMatrixColumn(m, 1).length();
      const h = f.size * this.height * scale * (1 + 0.07 * Math.sin(time * 11 + f.seed) + 0.04 * Math.sin(time * 23 + f.seed * 2));
      // 動くと、炎は うしろへ なびく
      if (f.fresh) { f.prev.copy(tmpP); f.fresh = false; }
      tmpB.copy(tmpP).sub(f.prev).multiplyScalar(-0.09 / Math.max(dt, 1e-3));
      if (tmpB.lengthSq() > 1.2) tmpB.setLength(1.1);
      f.prev.copy(tmpP);
      tmpB.add(UP).normalize();
      f.axis.lerp(tmpB, Math.min(1, dt * 9)).normalize();
      // 板を、炎の 向きを 軸に して カメラへ 向ける。真上から 見ても つぶれないよう、少し カメラの 上へ たおす
      tmpA.copy(f.axis).addScaledVector(camUp, 0.3).normalize();
      tmpB.copy(camPos).sub(tmpP);
      tmpC.crossVectors(tmpA, tmpB);
      if (tmpC.lengthSq() < 1e-8) tmpC.set(1, 0, 0);
      tmpC.normalize();
      tmpB.crossVectors(tmpC, tmpA).normalize();
      const w = h * f.width;
      f.mesh.matrixWorld.set(
        tmpC.x * w, tmpA.x * h, tmpB.x, tmpP.x - tmpA.x * h * 0.06,
        tmpC.y * w, tmpA.y * h, tmpB.y, tmpP.y - tmpA.y * h * 0.06,
        tmpC.z * w, tmpA.z * h, tmpB.z, tmpP.z - tmpA.z * h * 0.06,
        0, 0, 0, 1,
      );
    }
    if (!sink || far || hidden) return;
    const crowd = sink.count > 300 ? 0.4 : 1;
    for (const e of this.emits) {
      e.acc += e.def.rate * dt * crowd;
      if (e.acc < 1) continue;
      const m = e.bone.matrixWorld;
      const scale = tmpA.setFromMatrixColumn(m, 1).length();
      const hs = this.height * scale;
      const k = e.kind;
      const sz = Math.min(1.6, Math.max(0.7, hs));
      while (e.acc >= 1) {
        e.acc -= 1;
        tmpP.copy(e.local).applyMatrix4(m);
        const r = (e.def.radius ?? 0.1) * hs;
        const a = Math.random() * 6.283, u = Math.random() * 2 - 1, q = Math.sqrt(1 - u * u), rr = r * Math.cbrt(Math.random());
        const cols = e.def.colors ?? k.colors;
        const c = lin(cols[(Math.random() * cols.length) | 0]);
        sink.spawn({
          shape: k.shape,
          x: tmpP.x + Math.cos(a) * q * rr, y: tmpP.y + u * rr, z: tmpP.z + Math.sin(a) * q * rr,
          vx: (Math.random() - 0.5) * 2 * k.spread * sz, vy: (k.vy[0] + Math.random() * (k.vy[1] - k.vy[0])) * sz, vz: (Math.random() - 0.5) * 2 * k.spread * sz,
          life: k.life[0] + Math.random() * (k.life[1] - k.life[0]),
          size: (k.size[0] + Math.random() * (k.size[1] - k.size[0])) * sz,
          r: c.r, g: c.g, b: c.b, gravity: k.gravity * sz, drag: k.drag, sway: k.sway * sz, grow: k.grow, spin: k.spin * (Math.random() < 0.5 ? -1 : 1),
        });
      }
    }
  }

  dispose(): void { for (const f of this.flames) f.mesh.removeFromParent(); this.flames = []; this.emits = []; }
}

// ---- 技の タイプごとの 粒（弾の 尾と、当たった ときの 散り） ----
interface TypeStyle { shape: ParticleShape; colors: number[]; gravity: number; drag: number; sway: number; spin: number; size: [number, number]; life: [number, number]; grow: number }
const TS = (shape: ParticleShape, colors: number[], gravity: number, drag: number, size: [number, number], life: [number, number], o: Partial<TypeStyle> = {}): TypeStyle =>
  ({ shape, colors, gravity, drag, size, life, sway: 0, spin: 0, grow: 1, ...o });
const TYPE_STYLE: Record<TypeId, TypeStyle> = {
  normal: TS(2, [0xffffff, 0xe8e0d0], 0, 0.3, [0.14, 0.24], [0.25, 0.45], { grow: 1.8 }),
  fire: TS(0, [0xff7a1e, 0xffb43c, 0xffe08a], -1.2, 0.3, [0.12, 0.24], [0.3, 0.6], { sway: 0.2, grow: 0.3 }),
  water: TS(0, [0x6ab8ff, 0xbfe6ff, 0xffffff], 4.2, 0.7, [0.09, 0.18], [0.35, 0.6], { grow: 0.6 }),
  grass: TS(3, [0x58b858, 0x8fd860, 0x3a9a48], 1.0, 0.4, [0.14, 0.24], [0.5, 0.9], { sway: 0.4, spin: 5 }),
  electric: TS(1, [0xfff27a, 0xffffff, 0x9fefff], 0, 0.1, [0.22, 0.46], [0.12, 0.3]),
  ice: TS(1, [0xc8f4ff, 0xffffff], 0.5, 0.4, [0.16, 0.3], [0.3, 0.6], { spin: 2 }),
  fighting: TS(1, [0xffb070, 0xffffff], 0, 0.15, [0.2, 0.4], [0.14, 0.3]),
  poison: TS(2, [0xa050b8, 0xc880e0], -0.3, 0.4, [0.16, 0.28], [0.5, 0.9], { grow: 1.8 }),
  ground: TS(3, [0xd0a858, 0xa88040, 0xe8cf90], 4.5, 0.6, [0.1, 0.18], [0.4, 0.7], { spin: 7 }),
  flying: TS(2, [0xffffff, 0xd8e4ff], 0, 0.3, [0.14, 0.24], [0.3, 0.5], { grow: 2 }),
  psychic: TS(1, [0xf05888, 0xffb0d0, 0xffffff], 0, 0.3, [0.18, 0.34], [0.25, 0.5], { spin: 3 }),
  bug: TS(1, [0xc8e040, 0xf0ff90], 0, 0.3, [0.16, 0.3], [0.2, 0.45]),
  rock: TS(3, [0xb8a058, 0x8a7a50, 0xd8c890], 5.0, 0.6, [0.12, 0.22], [0.4, 0.7], { spin: 8 }),
  ghost: TS(2, [0x6858a0, 0x9070d0], -0.4, 0.4, [0.16, 0.28], [0.5, 0.9], { grow: 1.6, sway: 0.2 }),
  dragon: TS(0, [0x7058d8, 0xb0a0ff, 0xffffff], -0.4, 0.3, [0.12, 0.24], [0.3, 0.6], { grow: 0.4 }),
  dark: TS(2, [0x3a3040, 0x685848], -0.2, 0.4, [0.16, 0.28], [0.4, 0.8], { grow: 1.6 }),
  steel: TS(1, [0xe0e8f0, 0xffffff], 0, 0.15, [0.18, 0.36], [0.12, 0.3]),
  fairy: TS(1, [0xf0a0d0, 0xfff0f8, 0xffe6a0], -0.2, 0.4, [0.16, 0.3], [0.3, 0.7], { spin: 2 }),
};

function typeParticle(st: TypeStyle, x: number, y: number, z: number, vx: number, vy: number, vz: number, k: number): void {
  if (!sink) return;
  const c = lin(st.colors[(Math.random() * st.colors.length) | 0]);
  sink.spawn({
    shape: st.shape, x, y, z, vx, vy, vz,
    life: st.life[0] + Math.random() * (st.life[1] - st.life[0]),
    size: (st.size[0] + Math.random() * (st.size[1] - st.size[0])) * k,
    r: c.r, g: c.g, b: c.b, gravity: st.gravity, drag: st.drag, sway: st.sway, grow: st.grow, spin: st.spin * (Math.random() < 0.5 ? -1 : 1),
  });
}

/** 技が 当たった：その タイプの 粒が、当たった 所から 四方へ 散る */
export function typeBurst(type: TypeId, x: number, y: number, z: number, count: number, power: number): void {
  const st = TYPE_STYLE[type];
  for (let i = 0; i < count; i++) {
    const a = Math.random() * 6.283, u = Math.random() * 1.6 - 0.5, q = Math.sqrt(Math.max(0, 1 - Math.min(1, u * u)));
    const sp = (1.6 + Math.random() * 2.6) * power;
    typeParticle(st, x, y, z, Math.cos(a) * q * sp, u * sp + 0.6, Math.sin(a) * q * sp, power);
  }
}

/** 弾の 尾：飛んで いる あいだ、その タイプの 粒を 後ろへ こぼす */
export function typeTrail(type: TypeId, x: number, y: number, z: number, radius: number, dt: number): void {
  const st = TYPE_STYLE[type];
  let n = 34 * dt;
  while (n > 0) {
    if (n < 1 && Math.random() > n) break;
    n -= 1;
    const a = Math.random() * 6.283, r = radius * Math.random();
    typeParticle(st, x + Math.cos(a) * r, y + (Math.random() - 0.5) * radius * 1.4, z + Math.sin(a) * r, (Math.random() - 0.5) * 0.6, (Math.random() - 0.3) * 0.6, (Math.random() - 0.5) * 0.6, 0.8);
  }
}
