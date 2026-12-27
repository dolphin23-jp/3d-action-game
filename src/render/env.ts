/**
 * 空・時間帯・光（DESIGN §8）。
 * 空は、カメラに ついてくる 大きな 球に、色の ぼかし・太陽（夜は 月）・流れる 雲・星を シェーダで 描く。
 * 時間帯（朝 → 昼 → 夕 → 夜）で、空・霧・光の 色と 向きを なめらかに 変える。
 */
import * as THREE from 'three';

let noiseTex: THREE.DataTexture | null = null;
/** くり返して 使える、なめらかな ノイズ（128×128。R に 大きな 模様、G に 細かい 模様） */
export function noiseTexture(): THREE.DataTexture {
  if (noiseTex) return noiseTex;
  const N = 128;
  let seed = 12345;
  const rnd = (): number => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const layer = (cells: number): Float32Array => {
    const g = new Float32Array(cells * cells);
    for (let i = 0; i < g.length; i++) g[i] = rnd();
    const out = new Float32Array(N * N);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const fx = (x / N) * cells, fy = (y / N) * cells;
        const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
        const u = tx * tx * (3 - 2 * tx), v = ty * ty * (3 - 2 * ty);
        const a = g[(y0 % cells) * cells + (x0 % cells)], b = g[(y0 % cells) * cells + ((x0 + 1) % cells)];
        const c = g[((y0 + 1) % cells) * cells + (x0 % cells)], d = g[((y0 + 1) % cells) * cells + ((x0 + 1) % cells)];
        out[y * N + x] = a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
      }
    }
    return out;
  };
  const l4 = layer(4), l8 = layer(8), l16 = layer(16), l32 = layer(32), l64 = layer(64);
  const data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    data[i * 4] = Math.round(255 * (l4[i] * 0.5 + l8[i] * 0.27 + l16[i] * 0.15 + l32[i] * 0.08));
    data[i * 4 + 1] = Math.round(255 * (l16[i] * 0.45 + l32[i] * 0.33 + l64[i] * 0.22));
    data[i * 4 + 2] = Math.round(255 * l64[i]);
    data[i * 4 + 3] = 255;
  }
  noiseTex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.minFilter = THREE.LinearMipmapLinearFilter;
  noiseTex.magFilter = THREE.LinearFilter;
  noiseTex.generateMipmaps = true;
  noiseTex.needsUpdate = true;
  return noiseTex;
}

interface Key {
  t: number;
  top: number; horizon: number; cloud: number;
  sun: number; sunI: number;
  hemiSky: number; hemiGround: number; hemiI: number;
  /** 太陽（月）の 高さ（度） */
  elev: number;
  night: number;
}

// 1 日の 色。昼が 長く、夜は 短い。夜も、遊ぶのに 困らない 明るさを 残す
const KEYS: Key[] = [
  { t: 0.00, top: 0x4f9fe6, horizon: 0xffd8b0, cloud: 0xfff0e0, sun: 0xffe0b0, sunI: 1.75, hemiSky: 0xdde9ff, hemiGround: 0x8e9c70, hemiI: 1.35, elev: 24, night: 0 },
  { t: 0.12, top: 0x3b8de0, horizon: 0xbfe2f6, cloud: 0xffffff, sun: 0xfff3dc, sunI: 2.1, hemiSky: 0xdff0ff, hemiGround: 0x8a9a6a, hemiI: 1.5, elev: 52, night: 0 },
  { t: 0.50, top: 0x3b8de0, horizon: 0xbfe2f6, cloud: 0xffffff, sun: 0xfff3dc, sunI: 2.1, hemiSky: 0xdff0ff, hemiGround: 0x8a9a6a, hemiI: 1.5, elev: 58, night: 0 },
  { t: 0.63, top: 0x4c68b4, horizon: 0xffa868, cloud: 0xffc8a0, sun: 0xffa860, sunI: 1.7, hemiSky: 0xffd4c0, hemiGround: 0x7a7c68, hemiI: 1.15, elev: 14, night: 0.15 },
  { t: 0.72, top: 0x0d1840, horizon: 0x2c3f70, cloud: 0x4a5c8c, sun: 0x9db6ff, sunI: 0.85, hemiSky: 0x7088cc, hemiGround: 0x34425e, hemiI: 1.0, elev: 46, night: 1 },
  { t: 0.92, top: 0x0d1840, horizon: 0x2c3f70, cloud: 0x4a5c8c, sun: 0x9db6ff, sunI: 0.85, hemiSky: 0x7088cc, hemiGround: 0x34425e, hemiI: 1.0, elev: 40, night: 1 },
  { t: 1.00, top: 0x4f9fe6, horizon: 0xffd8b0, cloud: 0xfff0e0, sun: 0xffe0b0, sunI: 1.75, hemiSky: 0xdde9ff, hemiGround: 0x8e9c70, hemiI: 1.35, elev: 24, night: 0 },
];

/** 1 日の 長さ（秒） */
export const DAY_SECONDS = 20 * 60;

const skyVert = `
varying vec3 vDir;
void main(){
  vDir = position;
  vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0);
  gl_Position = p.xyww;
}`;
const skyFrag = `
precision highp float;
uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uCloud; uniform vec3 uSunDir; uniform vec3 uSunCol;
uniform float uTime; uniform float uNight; uniform sampler2D uNoise;
varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  vec3 col = mix(uHorizon, uTop, pow(h, 0.5));
  float s = max(dot(d, uSunDir), 0.0);
  // 太陽（夜は 月）：芯・にじみ・まわりの 明るさ
  float disc = smoothstep(0.9988, 0.9994, s);
  col += uSunCol * (disc * (1.2 - 0.5 * uNight) + pow(s, 260.0) * 0.55 + pow(s, 10.0) * 0.16);
  // 星
  if (uNight > 0.01 && d.y > 0.0) {
    vec2 g = d.xz / (d.y + 0.35) * 46.0;
    vec2 c = floor(g);
    float r = fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453);
    float tw = 0.75 + 0.25 * sin(uTime * 2.0 + r * 40.0);
    float st = step(0.965, r) * smoothstep(0.42, 0.0, length(fract(g) - 0.5)) * tw;
    col += vec3(0.9, 0.95, 1.0) * st * uNight * smoothstep(0.0, 0.25, d.y);
  }
  // 雲：空の 平面に 写した ノイズを ゆっくり 流す
  if (d.y > 0.015) {
    vec2 uv = d.xz / (d.y + 0.22) * 0.11 + uTime * vec2(0.0035, 0.0012);
    float n = texture2D(uNoise, uv).r * 0.62 + texture2D(uNoise, uv * 2.9 + 0.37).g * 0.38;
    float c = smoothstep(0.5, 0.72, n) * smoothstep(0.015, 0.2, d.y);
    float lit = smoothstep(0.5, 0.9, n);
    vec3 cc = mix(mix(uHorizon, uCloud, 0.55), uCloud, lit) + uSunCol * pow(s, 6.0) * 0.18;
    col = mix(col, cc, c * 0.88);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

const lerpKey = (a: number, b: number, k: number, out: THREE.Color, tmp: THREE.Color): THREE.Color => out.setHex(a).lerp(tmp.setHex(b), k);

/** ワールド座標をライト空間の 1 テクセル単位へスナップする（シャドウシマー防止） */
export function snapToTexel(val: number, texelWorldSize: number): number {
  if (texelWorldSize <= 0) return val;
  return Math.round(val / texelWorldSize) * texelWorldSize;
}

export class Environment {
  /** 0〜1（0 が 朝） */
  tod = 0.14;
  /** 夜の 度合い（0〜1） */
  night = 0;
  sky: THREE.Mesh;
  hemi = new THREE.HemisphereLight(0xdff0ff, 0x8a9a6a, 1.5);
  sun = new THREE.DirectionalLight(0xfff2d8, 2.0);
  fogColor = new THREE.Color();
  sunColor = new THREE.Color();
  sunDir = new THREE.Vector3(0.4, 0.8, 0.3);
  /** 草や 水が 使う、光の 明るさ（色。太陽 + 空の 明かりの めやす） */
  ambient = new THREE.Color();
  private mat: THREE.ShaderMaterial;
  private tmp = new THREE.Color();
  private c1 = new THREE.Color();

  constructor(scene: THREE.Scene, shadows: boolean) {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
      uniforms: {
        uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uCloud: { value: new THREE.Color() },
        uSunDir: { value: this.sunDir }, uSunCol: { value: new THREE.Color() }, uTime: { value: 0 }, uNight: { value: 0 },
        uNoise: { value: noiseTexture() },
      },
    });
    this.sky = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), this.mat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    scene.add(this.sky, this.hemi, this.sun, this.sun.target);
    scene.fog = new THREE.Fog(0xbfe2f6, 80, 250);
    scene.background = null;
    this.setShadows(shadows);
    this.update(0, 0, 0, 0);
  }

  setShadows(on: boolean, size = 1536): void {
    const s = this.sun;
    s.castShadow = on;
    if (!on) return;
    if (s.shadow.mapSize.x !== size) { s.shadow.mapSize.set(size, size); s.shadow.map?.dispose(); s.shadow.map = null; }
    const c = s.shadow.camera;
    c.left = -30; c.right = 30; c.top = 30; c.bottom = -30; c.near = 1; c.far = 160;
    c.updateProjectionMatrix();
    s.shadow.bias = -0.0006;
    s.shadow.normalBias = 0.06;
  }

  private biomeTint = new THREE.Color(0xffffff);
  private biomeFogMul = 1;
  private biomeMix = 0;

  /** バイオームと 天候に 合わせて、空と 霧の ニュアンスを 変える */
  setAtmosphere(biome?: string, weather?: string): void {
    this.biomeMix = 0;
    this.biomeFogMul = 1;
    if (biome === 'sea_cave') {
      this.biomeTint.setHex(0x3a9eb8); this.biomeMix = 0.56; this.biomeFogMul = 0.62;
    } else if (biome === 'sky_spire') {
      this.biomeTint.setHex(0xd8ecff); this.biomeMix = 0.36; this.biomeFogMul = 1.05;
    } else if (biome === 'canyon') {
      this.biomeTint.setHex(0xf0b878); this.biomeMix = 0.30; this.biomeFogMul = 0.88;
    } else if (biome === 'ruins') {
      this.biomeTint.setHex(0x8aa8e8); this.biomeMix = 0.38; this.biomeFogMul = 0.82;
    } else if (weather === 'snow' || biome === 'snow') {
      this.biomeTint.setHex(0xd6ecff); this.biomeMix = 0.42; this.biomeFogMul = 0.72;
    } else if (biome === 'volcano') {
      this.biomeTint.setHex(0xff9c68); this.biomeMix = 0.34; this.biomeFogMul = 0.82;
    } else if (weather === 'sandstorm') {
      this.biomeTint.setHex(0xf2d298); this.biomeMix = 0.28; this.biomeFogMul = 0.84;
    } else if (biome === 'sanctum' || weather === 'wind') {
      this.biomeTint.setHex(0xc8b8ff); this.biomeMix = 0.30; this.biomeFogMul = 0.92;
    } else if (weather === 'rain') {
      this.biomeTint.setHex(0x88a8c8); this.biomeMix = 0.38; this.biomeFogMul = 0.76;
    } else if (weather === 'fog' || biome === 'mist') {
      this.biomeTint.setHex(0xb8c4d8); this.biomeMix = 0.48; this.biomeFogMul = 0.65;
    }
  }

  /** 時間を 進め、見ている 場所（影の 中心）に 光を 合わせる */
  update(dt: number, fx: number, fy: number, fz: number, fogFar = 250): void {
    this.tod = (this.tod + dt / DAY_SECONDS) % 1;
    const t = this.tod;
    let i = 0;
    while (i < KEYS.length - 2 && KEYS[i + 1].t <= t) i++;
    const a = KEYS[i], b = KEYS[i + 1];
    let k = (t - a.t) / (b.t - a.t);
    k = k * k * (3 - 2 * k);
    const u = this.mat.uniforms;
    lerpKey(a.top, b.top, k, u.uTop.value as THREE.Color, this.tmp);
    lerpKey(a.horizon, b.horizon, k, u.uHorizon.value as THREE.Color, this.tmp);
    lerpKey(a.cloud, b.cloud, k, u.uCloud.value as THREE.Color, this.tmp);
    lerpKey(a.sun, b.sun, k, this.sunColor, this.tmp);
    (u.uSunCol.value as THREE.Color).copy(this.sunColor);
    this.night = a.night + (b.night - a.night) * k;
    u.uNight.value = this.night;
    u.uTime.value += dt;
    if (this.biomeMix > 0) {
      const m = this.biomeMix * (1 - this.night * 0.45);
      (u.uHorizon.value as THREE.Color).lerp(this.biomeTint, m);
      (u.uTop.value as THREE.Color).lerp(this.biomeTint, m * 0.45);
    }
    this.fogColor.copy(u.uHorizon.value as THREE.Color);
    const effFar = fogFar * this.biomeFogMul;
    const fog = this.sky.parent ? (this.sky.parent as THREE.Scene).fog as THREE.Fog | null : null;
    if (fog) { fog.color.copy(this.fogColor); fog.far = effFar; fog.near = effFar * 0.34; }
    const sunI = a.sunI + (b.sunI - a.sunI) * k, hemiI = a.hemiI + (b.hemiI - a.hemiI) * k;
    this.sun.color.copy(this.sunColor); this.sun.intensity = sunI;
    lerpKey(a.hemiSky, b.hemiSky, k, this.hemi.color, this.tmp);
    lerpKey(a.hemiGround, b.hemiGround, k, this.hemi.groundColor, this.tmp);
    // バイオーム連動の地面照り返し（火山の溶岩照り返し・夜の月光シアン等）
    if (this.biomeMix > 0.25 && this.biomeTint.getHex() === 0xff9c68) {
      this.hemi.groundColor.lerp(this.tmp.setHex(0xb84824), 0.35);
    } else if (this.night > 0.5) {
      this.hemi.color.lerp(this.tmp.setHex(0x88b4ff), 0.2 * this.night);
    }
    this.hemi.intensity = hemiI;
    // 光の 向き：方角は ゆっくり 回り、高さは 時間帯で 変わる
    const elev = ((a.elev + (b.elev - a.elev) * k) * Math.PI) / 180;
    const az = 0.9 + t * Math.PI * 1.2;
    this.sunDir.set(Math.cos(elev) * Math.sin(az), Math.sin(elev), Math.cos(elev) * Math.cos(az));
    // シャドウマップのライト空間テクセルスナップ（移動時の影エッジちらつきを抑制）
    const mapSize = Math.max(256, this.sun.shadow.mapSize.x || 1536);
    const texel = 60 / mapSize;
    const dLen = Math.hypot(this.sunDir.x, this.sunDir.y, this.sunDir.z) || 1;
    const lx = this.sunDir.x / dLen, ly = this.sunDir.y / dLen, lz = this.sunDir.z / dLen;
    // right = normalize(cross(worldUp, sunDir))
    let rx = lz, ry = 0, rz = -lx;
    const rLen = Math.hypot(rx, ry, rz) || 1;
    rx /= rLen; rz /= rLen;
    // up = cross(sunDir, right)
    const ux = ly * rz - lz * ry;
    const uy = lz * rx - lx * rz;
    const uz = lx * ry - ly * rx;
    const projR = fx * rx + fy * ry + fz * rz;
    const projU = fx * ux + fy * uy + fz * uz;
    const projL = fx * lx + fy * ly + fz * lz;
    const sr = snapToTexel(projR, texel);
    const su = snapToTexel(projU, texel);
    const sfx = rx * sr + ux * su + lx * projL;
    const sfy = ry * sr + uy * su + ly * projL;
    const sfz = rz * sr + uz * su + lz * projL;
    this.sun.target.position.set(sfx, sfy, sfz);
    this.sun.position.set(sfx + lx * 80, sfy + ly * 80, sfz + lz * 80);
    // 草・水の 明るさ（光の 計算を しない 材質に 渡す）
    this.ambient.copy(this.sunColor).multiplyScalar(sunI * 0.26).add(this.c1.copy(this.hemi.color).multiplyScalar(hemiI * 0.3));
    this.sky.scale.setScalar(300);
  }
}
