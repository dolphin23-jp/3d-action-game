/**
 * 小さな 粒の エフェクト（火の粉・火花・湯気・葉・花びら・きらめき）。
 * ぜんぶ まとめて 1 回の 描画で 出す（点の 絵。形は シェーダで 描く）。
 * 光る 粒（足し算）と、ふつうの 粒（重ね）を、同じ 描画で 出す：色に 透明度を かけた 値を 出し、
 * 光る 粒は 透明度 0 で 足し算に、ふつうの 粒は 透明度つきで 重ねに なる。
 */
import * as THREE from 'three';

/** 粒の 形。0：丸い 光、1：十字の きらめき、2：ふわっと した 煙、3：葉・花びら（色つきの だ円） */
export type ParticleShape = 0 | 1 | 2 | 3;

export interface ParticleSpawn {
  shape: ParticleShape;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** 生きる 時間（秒） */
  life: number;
  /** 大きさ（m） */
  size: number;
  r: number; g: number; b: number;
  /** 下へ 引く 力（負なら 上へ） */
  gravity?: number;
  /** 速さの 落ち方（1 秒で 残る 割合） */
  drag?: number;
  /** 回る 速さ（葉・花びら） */
  spin?: number;
  /** ゆらゆら 横に ゆれる 幅 */
  sway?: number;
  /** 終わりの 大きさ（はじめの 何倍か） */
  grow?: number;
}

const vert = /* glsl */ `
attribute vec4 aData;   // 大きさ、進み（0→1）、形、回り
attribute vec3 aColor;
uniform float uScale;
varying vec4 vData;
varying vec3 vColor;
void main(){
  vData = aData; vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aData.x * uScale / max(0.1, -mv.z), 1.0, 256.0);
}`;

const frag = /* glsl */ `
varying vec4 vData;
varying vec3 vColor;
void main(){
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float t = vData.y;
  float shape = vData.z;
  float r = length(p);
  float a = 0.0;
  float add = 1.0;
  vec3 col = vColor;
  if (shape < 0.5) {
    // 丸い 光：芯が 明るい
    a = pow(max(0.0, 1.0 - r), 1.6);
    col += vec3(0.5) * pow(max(0.0, 1.0 - r * 2.2), 2.0);
    a *= 1.0 - t * t;
  } else if (shape < 1.5) {
    // 十字の きらめき：ぱっと 出て 消える
    float c = cos(vData.w), s = sin(vData.w);
    vec2 q = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
    float star = max(0.0, 1.0 - (abs(q.x) * abs(q.y) * 26.0 + r * 1.05));
    a = star + pow(max(0.0, 1.0 - r * 2.6), 2.0);
    col += vec3(0.6) * a;
    a *= sin(t * 3.14159);
  } else if (shape < 2.5) {
    // 煙・湯気：やわらかい 丸。重ねて 描く
    a = smoothstep(1.0, 0.2, r) * 0.3 * sin(min(1.0, t * 1.15) * 3.14159);
    add = 0.0;
  } else {
    // 葉・花びら：回る だ円
    float c = cos(vData.w), s = sin(vData.w);
    vec2 q = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
    float e = length(q * vec2(1.0, 2.1));
    a = smoothstep(0.92, 0.8, e) * smoothstep(1.0, 0.82, t);
    col *= 0.82 + 0.3 * smoothstep(-0.4, 0.5, q.x);
    add = 0.0;
  }
  if (a < 0.01) discard;
  gl_FragColor = vec4(col * a, a * (1.0 - add));
  #include <colorspace_fragment>
}`;

export class Particles {
  readonly points: THREE.Points;
  private n = 0;
  private readonly cap: number;
  private pos: Float32Array;
  private data: Float32Array;
  private col: Float32Array;
  private vel: Float32Array;
  /** 生きた 時間、生きる 時間、重力、残る 速さ、回る 速さ、ゆれ、はじめの 大きさ、終わりの 倍率 */
  private st: Float32Array;
  private mat: THREE.ShaderMaterial;
  private geo = new THREE.BufferGeometry();

  constructor(cap = 420) {
    this.cap = cap;
    this.pos = new Float32Array(cap * 3);
    this.data = new Float32Array(cap * 4);
    this.col = new Float32Array(cap * 3);
    this.vel = new Float32Array(cap * 3);
    this.st = new Float32Array(cap * 8);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aData', new THREE.BufferAttribute(this.data, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vert, fragmentShader: frag, uniforms: { uScale: { value: 600 } },
      transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  get count(): number { return this.n; }

  spawn(p: ParticleSpawn): void {
    if (this.n >= this.cap) return;
    const i = this.n++;
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = p.vx; this.vel[i * 3 + 1] = p.vy; this.vel[i * 3 + 2] = p.vz;
    this.col[i * 3] = p.r; this.col[i * 3 + 1] = p.g; this.col[i * 3 + 2] = p.b;
    this.data[i * 4] = p.size; this.data[i * 4 + 1] = 0; this.data[i * 4 + 2] = p.shape; this.data[i * 4 + 3] = Math.random() * 6.283;
    const s = i * 8;
    this.st[s] = 0; this.st[s + 1] = Math.max(0.05, p.life); this.st[s + 2] = p.gravity ?? 0; this.st[s + 3] = p.drag ?? 1;
    this.st[s + 4] = p.spin ?? 0; this.st[s + 5] = p.sway ?? 0; this.st[s + 6] = p.size; this.st[s + 7] = p.grow ?? 1;
  }

  clear(): void { this.n = 0; this.geo.setDrawRange(0, 0); }

  /** 粒を 進める。viewHeight：画面の 高さ（画素）、fov：カメラの 画角（度） */
  update(dt: number, time: number, viewHeight: number, fov: number): void {
    this.mat.uniforms.uScale.value = viewHeight / (2 * Math.tan((fov * Math.PI) / 360));
    const { pos, vel, st, data, col } = this;
    let i = 0;
    while (i < this.n) {
      const s = i * 8;
      st[s] += dt;
      if (st[s] >= st[s + 1]) {
        // 最後の 粒を ここへ 移して、数を へらす
        const j = --this.n;
        if (j !== i) {
          pos.copyWithin(i * 3, j * 3, j * 3 + 3); vel.copyWithin(i * 3, j * 3, j * 3 + 3); col.copyWithin(i * 3, j * 3, j * 3 + 3);
          data.copyWithin(i * 4, j * 4, j * 4 + 4); st.copyWithin(s, j * 8, j * 8 + 8);
        }
        continue;
      }
      const k = Math.pow(st[s + 3], dt);
      vel[i * 3] *= k; vel[i * 3 + 1] = vel[i * 3 + 1] * k - st[s + 2] * dt; vel[i * 3 + 2] *= k;
      const sw = st[s + 5];
      const wob = sw ? Math.sin(time * 3.1 + i * 1.7) * sw : 0;
      pos[i * 3] += (vel[i * 3] + wob) * dt;
      pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
      pos[i * 3 + 2] += (vel[i * 3 + 2] + (sw ? Math.cos(time * 2.7 + i * 2.3) * sw : 0)) * dt;
      const t = st[s] / st[s + 1];
      data[i * 4] = st[s + 6] * (1 + (st[s + 7] - 1) * t);
      data[i * 4 + 1] = t;
      data[i * 4 + 3] += st[s + 4] * dt;
      i++;
    }
    this.geo.setDrawRange(0, this.n);
    if (this.n > 0) {
      (this.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (this.geo.getAttribute('aData') as THREE.BufferAttribute).needsUpdate = true;
      (this.geo.getAttribute('aColor') as THREE.BufferAttribute).needsUpdate = true;
    }
    this.points.visible = this.n > 0;
  }
}
