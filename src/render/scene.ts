/**
 * 3D の 場面。計算（World）の 状態を 読んで 描くだけで、状態は 書きかえない。
 * カメラ・地形・モンスターの 仮モデル・予兆（地面の 表示）・弾・当たりの 光を 受け持つ。
 */
import * as THREE from 'three';
import type { Actor, SimEvent } from '../sim/state';
import { TYPE_COLORS, type TypeId } from '../sim/types';
import type { World } from '../sim/world';
import type { Zone } from '../world/zone';
import { ModelView } from './actors';
import { buildTerrain, mergeColored, type PropGeos, type TerrainView } from './terrain';

const DECAL_N = 9;
const MAX_DECALS = 28;
const MAX_SHOTS = 64;
const MAX_SPARKS = 28;

const decalVert = `
attribute vec2 aLocal;
varying vec2 vP;
void main(){ vP = aLocal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
const decalFrag = `
precision mediump float;
uniform int uKind; uniform float uProg; uniform float uCos; uniform vec3 uColor; uniform float uAlpha;
varying vec2 vP;
void main(){
  float a = 0.0;
  if (uKind == 2) {
    float ex = abs(vP.x);
    float border = max(smoothstep(0.86, 0.98, ex), max(smoothstep(0.95, 1.0, vP.y), 1.0 - smoothstep(0.0, 0.04, vP.y)));
    a = max(border * 0.85, vP.y < uProg ? 0.42 : 0.15);
  } else {
    float d = length(vP);
    if (d > 1.0) discard;
    if (uKind == 3) {
      a = smoothstep(uProg - 0.28, uProg, d) * (1.0 - smoothstep(uProg, uProg + 0.04, d)) * (1.0 - uProg);
    } else {
      if (uKind == 1 && d > 0.12) { if (vP.y / d < uCos) discard; }
      float border = smoothstep(0.9, 0.99, d);
      a = max(border * 0.85, d < uProg ? 0.42 : 0.15);
    }
  }
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor, a * uAlpha);
}`;

interface Decal {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  pos: THREE.BufferAttribute;
  used: boolean;
}

interface Flash { x: number; z: number; r: number; color: THREE.Color; t: number; dur: number }
interface Spark { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number; dur: number; size: number }

export interface ViewOptions {
  /** 解像度の 上限（端末の 画素比に かける） */
  quality: 'auto' | 'high' | 'mid' | 'low';
  grass: number;
  camAssist: boolean;
}

export class SceneView {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(55, 1, 0.3, 320);
  yaw = 0.6;
  pitch = 0.42;
  dist = 7.5;
  /** 解像度の 倍率（自動で 上下する） */
  scale = 1;
  opts: ViewOptions = { quality: 'auto', grass: 46, camAssist: true };
  lost = false;

  private zone: Zone;
  private terrain: TerrainView;
  private focus = new THREE.Vector3();
  private views = new Map<number, ModelView>();
  private trainerView: ModelView;
  private npcViews: ModelView[] = [];
  private blobs: THREE.InstancedMesh;
  private decals: Decal[] = [];
  private flashes: Flash[] = [];
  private shots: THREE.InstancedMesh;
  private sparks: Spark[] = [];
  private flame: THREE.Mesh;
  private campfire: THREE.Mesh;
  private sign: THREE.Mesh | null = null;
  private marker: THREE.Mesh;
  private typeColor = new Map<TypeId, THREE.Color>();
  private time = 0;
  private dragIdle = 9;
  private shake = 0;
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private nrm = new THREE.Vector3();
  private col = new THREE.Color();
  private msAvg = 16.7;
  private holdT = 0;

  constructor(canvas: HTMLCanvasElement, zone: Zone, world: World) {
    this.zone = zone;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.info.autoReset = true;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; });

    const sky = 0xa9d4f2;
    this.scene.background = new THREE.Color(sky);
    this.scene.fog = new THREE.Fog(sky, 95, 250);
    this.scene.add(new THREE.HemisphereLight(0xdff0ff, 0x8a9a6a, 1.55));
    const sun = new THREE.DirectionalLight(0xfff2d8, 2.0);
    sun.position.set(0.5, 1, 0.35);
    this.scene.add(sun);

    this.terrain = buildTerrain(zone);
    this.scene.add(this.terrain.group);

    // たき火
    const camp = zone.field.camp;
    const fire = new THREE.Mesh(
      mergeColored([
        [new THREE.CylinderGeometry(0.12, 0.12, 1.1, 6).rotateZ(Math.PI / 2).translate(0, 0.12, 0), 0x6a4a30],
        [new THREE.CylinderGeometry(0.12, 0.12, 1.1, 6).rotateX(Math.PI / 2).translate(0, 0.2, 0), 0x7a5a3a],
        [new THREE.TorusGeometry(0.75, 0.13, 5, 10).rotateX(Math.PI / 2).translate(0, 0.08, 0), 0x8f8c86],
      ]),
      new THREE.MeshLambertMaterial({ vertexColors: true }),
    );
    fire.position.set(camp.x, zone.heightAt(camp.x, camp.z), camp.z);
    // 炎（外が 橙、内が 黄）。根もとは、納品の たき火の 目印 fx（高さ 0.28m）に 合わせる
    this.flame = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.8, 7).translate(0, 0.62, 0), new THREE.MeshBasicMaterial({ color: 0xff9a2e }));
    this.flame.add(new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.5, 6).translate(0, 0.5, 0.02), new THREE.MeshBasicMaterial({ color: 0xffe27a })));
    fire.add(this.flame);
    this.campfire = fire;
    this.scene.add(fire);

    // 人
    this.trainerView = ModelView.forHuman('chr_player', 0xd8484a, 0xf2f2f2, 1.8);
    this.scene.add(this.trainerView.group);
    for (const n of world.npcs) {
      const v = ModelView.forHuman('chr_trainer_boy', 0x3a78d8, 0x2a3a58, 1.8);
      v.place(n.x, zone.heightAt(n.x, n.z), n.z, 0, 1, 1);
      this.scene.add(v.group);
      this.npcViews.push(v);
    }

    // 足もとの 影（まるい 影を まとめて 描く）
    this.blobs = new THREE.InstancedMesh(
      new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      48,
    );
    this.blobs.frustumCulled = false;
    this.blobs.renderOrder = 2;
    this.scene.add(this.blobs);

    // 予兆（地面に 沿う 板）
    const local = new Float32Array(DECAL_N * DECAL_N * 2);
    const idx: number[] = [];
    for (let j = 0; j < DECAL_N; j++) for (let i = 0; i < DECAL_N; i++) { local[(j * DECAL_N + i) * 2] = (i / (DECAL_N - 1)) * 2 - 1; local[(j * DECAL_N + i) * 2 + 1] = (j / (DECAL_N - 1)) * 2 - 1; }
    for (let j = 0; j < DECAL_N - 1; j++) for (let i = 0; i < DECAL_N - 1; i++) { const a = j * DECAL_N + i, b = a + 1, c = a + DECAL_N, d = c + 1; idx.push(a, c, b, b, c, d); }
    for (let k = 0; k < MAX_DECALS; k++) {
      const g = new THREE.BufferGeometry();
      const pos = new THREE.BufferAttribute(new Float32Array(DECAL_N * DECAL_N * 3), 3);
      pos.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('position', pos);
      g.setAttribute('aLocal', new THREE.BufferAttribute(local.slice(), 2));
      g.setIndex(idx);
      const mat = new THREE.ShaderMaterial({
        vertexShader: decalVert, fragmentShader: decalFrag, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
        uniforms: { uKind: { value: 0 }, uProg: { value: 0 }, uCos: { value: 0 }, uColor: { value: new THREE.Color() }, uAlpha: { value: 1 } },
      });
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 3;
      this.scene.add(mesh);
      this.decals.push({ mesh, mat, pos, used: false });
    }

    // 弾
    this.shots = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial(), MAX_SHOTS);
    this.shots.frustumCulled = false;
    this.shots.count = 0;
    this.shots.setColorAt(0, this.col.set(0xffffff));
    this.scene.add(this.shots);

    // 当たりの 光
    const sparkGeo = new THREE.IcosahedronGeometry(1, 1);
    for (let k = 0; k < MAX_SPARKS; k++) {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      const mesh = new THREE.Mesh(sparkGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.sparks.push({ mesh, mat, t: 1, dur: 1, size: 1 });
    }

    // 狙いの しるし
    this.marker = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.42, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0xffe060 }));
    this.marker.visible = false;
    this.scene.add(this.marker);

    for (const [k, v] of Object.entries(TYPE_COLORS)) this.typeColor.set(k as TypeId, new THREE.Color(v));

    const tr = world.trainer;
    if (tr) this.focus.set(tr.x, zone.heightAt(tr.x, tr.z), tr.z);
    this.resize();
  }

  resize(): void {
    const w = window.innerWidth, h = window.innerHeight;
    const cap = { auto: 2, high: 2, mid: 1.5, low: 1 }[this.opts.quality];
    const pr = Math.min(window.devicePixelRatio || 1, cap) * (this.opts.quality === 'auto' ? this.scale : 1);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // 縦長の ときは 左右が せまく なりすぎない ように 広げる
    this.camera.fov = w / h < 1.2 ? 72 : 55;
    this.camera.updateProjectionMatrix();
  }

  /** 1 フレームの 時間から、解像度を 自動で 上下する（DESIGN §8.2） */
  adapt(frameMs: number, dt: number): void {
    this.msAvg += (Math.min(frameMs, 100) - this.msAvg) * 0.05;
    if (this.opts.quality !== 'auto') return;
    this.holdT -= dt;
    if (this.holdT > 0) return;
    if (this.msAvg > 19.5 && this.scale > 0.5) { this.scale = Math.max(0.5, this.scale - 0.1); this.holdT = 1.5; this.resize(); }
    else if (this.msAvg < 17.2 && this.scale < 1) { this.scale = Math.min(1, this.scale + 0.05); this.holdT = 8; this.resize(); }
  }

  rotate(dx: number, dy: number): void {
    if (dx === 0 && dy === 0) return;
    this.yaw -= dx * 0.0052;
    this.pitch = Math.min(1.15, Math.max(0.1, this.pitch + dy * 0.004));
    this.dragIdle = 0;
  }

  /** カメラから 見た 前と 右（世界の X・Z） */
  basis(): { fx: number; fz: number; rx: number; rz: number } {
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    return { fx, fz, rx: -fz, rz: fx };
  }

  private view(a: Actor): ModelView {
    let v = this.views.get(a.id);
    if (!v) {
      v = ModelView.forSpecies(a.species);
      v.group.visible = false;
      this.scene.add(v.group);
      this.views.set(a.id, v);
      this.speciesOf.set(a.id, a.species.id);
    }
    return v;
  }

  /** その 種族の 表示を 作りなおす（納品された モデルに 差しかえる とき） */
  /** 納品された 人物の モデルで、主人公と トレーナーを つくり直す（登録の あとに 呼ぶ） */
  refreshHumans(): void {
    this.scene.remove(this.trainerView.group);
    this.trainerView = ModelView.forHuman('chr_player', 0xd8484a, 0xf2f2f2, 1.8);
    this.scene.add(this.trainerView.group);
    this.npcViews = this.npcViews.map((old) => {
      this.scene.remove(old.group);
      const v = ModelView.forHuman('chr_trainer_boy', 0x3a78d8, 0x2a3a58, 1.8);
      this.scene.add(v.group);
      return v;
    });
  }

  /** 納品された 小物で、仮の 木・岩・草・たき火を 置きかえ、看板を 立てる（P0-3） */
  setProps(geos: PropGeos): void {
    this.terrain.setProps(geos);
    const fire = geos.prop_campfire;
    if (fire) {
      this.campfire.geometry.dispose();
      this.campfire.geometry = fire;
    }
    const sign = geos.prop_signboard;
    if (sign && !this.sign) {
      // たき火の 南（始まりの 向きで 目に 入る 所）、道の わき。板の 表（+Z）が たき火の ほうを 向く
      const camp = this.zone.field.camp;
      const x = camp.x + 4.5, z = camp.z + 10;
      this.sign = new THREE.Mesh(sign, this.campfire.material);
      this.sign.position.set(x, this.zone.heightAt(x, z) - 0.03, z);
      this.sign.rotation.y = Math.atan2(camp.x - x, camp.z - z);
      this.scene.add(this.sign);
    }
  }

  dropViews(speciesId: string): void {
    for (const [id, v] of this.views) {
      if (this.speciesOf.get(id) !== speciesId) continue;
      this.scene.remove(v.group);
      this.views.delete(id);
    }
  }
  private speciesOf = new Map<number, string>();

  /** 計算の できごとを 演出に 変える */
  onEvents(world: World, events: readonly SimEvent[]): void {
    for (const e of events) {
      switch (e.t) {
        case 'hit': {
          const to = world.actors[e.to];
          this.view(to).flash = e.eff > 1 ? 1 : 0.6;
          const h = this.zone.heightAt(e.x, e.z) + 0.6 * (this.views.get(to.id)?.height ?? 1);
          this.spark(e.x, h, e.z, this.typeColor.get(e.type)!, e.eff > 1 ? 1.5 : e.eff < 1 ? 0.6 : 1.0, e.crit);
          if (to.side === 0) this.shake = Math.max(this.shake, e.eff > 1 ? 0.28 : 0.14);
          break;
        }
        case 'spot': case 'ring':
          this.flashes.push({ x: e.x, z: e.z, r: e.radius * 1.15, color: this.typeColor.get(e.type)!, t: 0, dur: 0.35 });
          break;
        case 'break': {
          const a = world.actors[e.id];
          this.flashes.push({ x: a.x, z: a.z, r: 4.5, color: this.col.set(0xffe060).clone(), t: 0, dur: 0.5 });
          this.shake = Math.max(this.shake, 0.2);
          break;
        }
        case 'swap': {
          const a = world.actors[e.to];
          this.flashes.push({ x: a.x, z: a.z, r: e.just ? 5 : 2.4, color: this.col.set(e.just ? 0x70f0ff : 0xffffff).clone(), t: 0, dur: e.just ? 0.5 : 0.3 });
          break;
        }
        case 'faint': {
          const a = world.actors[e.id];
          this.spark(a.x, this.zone.heightAt(a.x, a.z) + 0.6, a.z, this.col.set(0xffffff), 1.4, false);
          break;
        }
        default: break;
      }
    }
  }

  private spark(x: number, y: number, z: number, color: THREE.Color, size: number, crit: boolean): void {
    let s = this.sparks[0];
    for (const k of this.sparks) { if (k.t >= k.dur) { s = k; break; } if (k.t / k.dur > s.t / s.dur) s = k; }
    s.t = 0; s.dur = crit ? 0.32 : 0.22; s.size = size * (crit ? 1.4 : 1);
    s.mat.color.copy(color).lerp(this.col.set(0xffffff), 0.45);
    s.mesh.position.set(x, y, z);
    s.mesh.visible = true;
  }

  private decal(kind: number, cx: number, cz: number, dx: number, dz: number, halfW: number, len: number, prog: number, cos: number, color: THREE.Color, alpha: number): void {
    const d = this.decals.find((k) => !k.used);
    if (!d) return;
    d.used = true;
    d.mesh.visible = true;
    const u = d.mat.uniforms;
    u.uKind.value = kind; u.uProg.value = prog; u.uCos.value = cos; (u.uColor.value as THREE.Color).copy(color); u.uAlpha.value = alpha;
    const arr = d.pos.array as Float32Array;
    const rx = -dz, rz = dx;
    const z = this.zone;
    for (let j = 0; j < DECAL_N; j++) {
      for (let i = 0; i < DECAL_N; i++) {
        const lx = ((i / (DECAL_N - 1)) * 2 - 1) * halfW;
        // 長方形は 手前の 辺から 前へ のびる。円は 中心から 四方へ
        const lz = kind === 2 ? (j / (DECAL_N - 1)) * len : ((j / (DECAL_N - 1)) * 2 - 1) * len;
        const x = cx + rx * lx + dx * lz, zz = cz + rz * lx + dz * lz;
        const k = (j * DECAL_N + i) * 3;
        arr[k] = x; arr[k + 1] = Math.max(z.heightAt(x, zz), z.sea - 0.1) + 0.07; arr[k + 2] = zz;
      }
    }
    d.pos.needsUpdate = true;
    if (kind === 2) {
      // 長方形の 板は、縦の 座標を 0〜1 に 取りなおす
      const loc = d.mesh.geometry.getAttribute('aLocal') as THREE.BufferAttribute;
      if (loc.getY(0) !== 0) { for (let j = 0; j < DECAL_N; j++) for (let i = 0; i < DECAL_N; i++) loc.setY(j * DECAL_N + i, j / (DECAL_N - 1)); loc.needsUpdate = true; }
    } else {
      const loc = d.mesh.geometry.getAttribute('aLocal') as THREE.BufferAttribute;
      if (loc.getY(0) !== -1) { for (let j = 0; j < DECAL_N; j++) for (let i = 0; i < DECAL_N; i++) loc.setY(j * DECAL_N + i, (j / (DECAL_N - 1)) * 2 - 1); loc.needsUpdate = true; }
    }
  }

  private telegraph(a: Actor): void {
    const inst = a.attack!, m = inst.move, sh = m.shape;
    if (a.t > m.startup + (sh.kind === 'dash' || sh.kind === 'beam' ? m.active : 0)) return;
    const own = a.side === 0;
    if (own && inst.slot === -1) return;
    const prog = Math.min(1, a.t / Math.max(1, m.startup));
    const color = own ? this.col.set(0x9fd8ff) : this.col.copy(this.typeColor.get(m.type)!).lerp(this.nrmColor, 0.55);
    const alpha = own ? 0.45 : 1;
    switch (sh.kind) {
      case 'arc': { const r = sh.range + a.radius; this.decal(1, a.x, a.z, inst.dx, inst.dz, r, r, prog, Math.cos((sh.halfDeg * Math.PI) / 180), color, alpha); break; }
      case 'ring': this.decal(0, a.x, a.z, 0, 1, sh.radius, sh.radius, prog, 0, color, alpha); break;
      case 'spot': this.decal(0, inst.ax, inst.az, 0, 1, sh.radius, sh.radius, prog, 0, color, alpha); break;
      case 'dash': this.decal(2, a.x, a.z, inst.dx, inst.dz, sh.width / 2 + a.radius * 0.6, sh.dist + a.radius, prog, 0, color, alpha); break;
      case 'beam': this.decal(2, a.x, a.z, inst.dx, inst.dz, sh.width / 2, sh.length, prog, 0, color, alpha); break;
      case 'shot': if (!own) this.decal(2, a.x, a.z, inst.dx, inst.dz, Math.max(0.3, sh.radius), Math.min(sh.range, 9), prog, 0, color, 0.55); break;
      default: break;
    }
  }
  private nrmColor = new THREE.Color(0xff4030);

  /**
   * 描く。alpha は 固定ステップの あいだの 補間（0〜1）。prev は 1 つ前の ステップの 位置（x, z の 並び）。
   */
  render(world: World, prev: Float32Array, alpha: number, dt: number, targetId: number): void {
    if (this.lost) return;
    this.time += dt;
    const zone = this.zone;
    const time = this.time;
    for (const d of this.decals) { d.used = false; d.mesh.visible = false; }

    // ── モンスター ──
    let blobN = 0;
    const blob = (x: number, y: number, z: number, r: number): void => {
      if (blobN >= 48) return;
      const e = 0.6;
      this.nrm.set(zone.heightAt(x - e, z) - zone.heightAt(x + e, z), 2 * e, zone.heightAt(x, z - e) - zone.heightAt(x, z + e)).normalize();
      this.q.setFromUnitVectors(this.up, this.nrm);
      this.blobs.setMatrixAt(blobN++, this.m4.compose(this.v.set(x, y + 0.04, z), this.q, this.s.set(r, 1, r)));
    };
    const cam = this.camera.position;
    for (const a of world.actors) {
      const shown = a.onField;
      const existing = this.views.get(a.id);
      if (!shown) { if (existing) existing.group.visible = false; continue; }
      let x = a.x, z = a.z;
      const px = prev[a.id * 2], pz = prev[a.id * 2 + 1];
      if (Math.abs(px - x) + Math.abs(pz - z) < 3) { x = px + (x - px) * alpha; z = pz + (z - pz) * alpha; }
      if (Math.abs(x - cam.x) + Math.abs(z - cam.z) > 190) { if (existing) existing.group.visible = false; continue; }
      const v = this.view(a);
      v.group.visible = true;
      const y = zone.heightAt(x, z);
      v.place(x, y, z, a.fx, a.fz, dt);
      v.animate(a, time, dt);
      if (a.state !== 'faint') blob(x, y, z, a.radius * 1.15);
      if (a.state === 'attack' && a.attack) this.telegraph(a);
    }

    // ── 人 ──
    const tr = world.trainer;
    if (tr) {
      const ti = world.actors.length;
      const px = prev[ti * 2], pz = prev[ti * 2 + 1];
      let x = tr.x, z = tr.z;
      if (Math.abs(px - x) + Math.abs(pz - z) < 3) { x = px + (x - px) * alpha; z = pz + (z - pz) * alpha; }
      const y = zone.heightAt(x, z);
      this.trainerView.place(x, y, z, tr.fx, tr.fz, dt);
      this.trainerView.animateHuman(tr.moving, time);
      blob(x, y, z, 0.45);
    }
    world.npcs.forEach((n, i) => {
      const v = this.npcViews[i];
      const y = zone.heightAt(n.x, n.z);
      const fx = tr ? tr.x - n.x : 0, fz = tr ? tr.z - n.z : 1;
      v.place(n.x, y, n.z, fx, fz, dt);
      v.animateHuman(0, time + i);
      blob(n.x, y, n.z, 0.45);
    });
    this.blobs.count = blobN;
    this.blobs.instanceMatrix.needsUpdate = true;

    // ── 弾 ──
    let sn = 0;
    for (const s of world.shots) {
      if (sn >= MAX_SHOTS) break;
      const x = s.x + s.dx * (s.speed / 60) * alpha, z = s.z + s.dz * (s.speed / 60) * alpha;
      const r = s.radius * 1.15;
      this.shots.setMatrixAt(sn, this.m4.compose(this.v.set(x, zone.heightAt(x, z) + 0.75, z), this.q.identity(), this.s.set(r, r, r)));
      this.shots.setColorAt(sn, this.col.copy(this.typeColor.get(s.inst.move.type)!).lerp(this.white, 0.35));
      sn++;
    }
    this.shots.count = sn;
    this.shots.instanceMatrix.needsUpdate = true;
    if (this.shots.instanceColor) this.shots.instanceColor.needsUpdate = true;

    // ── 光と 波 ──
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.t += dt;
      if (f.t >= f.dur) { this.flashes.splice(i, 1); continue; }
      this.decal(3, f.x, f.z, 0, 1, f.r, f.r, f.t / f.dur, 0, f.color, 1.6);
    }
    for (const s of this.sparks) {
      if (s.t >= s.dur) { s.mesh.visible = false; continue; }
      s.t += dt;
      const k = Math.min(1, s.t / s.dur);
      const r = s.size * (0.25 + 0.95 * k);
      s.mesh.scale.set(r, r, r);
      s.mat.opacity = (1 - k) * 0.95;
    }
    const fl = 0.85 + 0.2 * Math.sin(time * 13) + 0.1 * Math.sin(time * 29);
    this.flame.scale.set(fl, 0.85 + 0.3 * Math.abs(Math.sin(time * 9)), fl);

    // ── 狙いの しるし ──
    const tg = targetId >= 0 ? world.actors[targetId] : null;
    if (tg && tg.onField && world.mode === 'battle') {
      const v = this.views.get(tg.id);
      this.marker.visible = true;
      this.marker.position.set(tg.x, zone.heightAt(tg.x, tg.z) + (v ? v.height + v.hover : 1) + 0.75 + Math.sin(time * 5) * 0.08, tg.z);
      this.marker.rotation.y = time * 2.5;
    } else this.marker.visible = false;

    // ── カメラ ──
    this.dragIdle += dt;
    const act = world.playerActive();
    const battle = world.mode === 'battle' && act && act.onField;
    let fx: number, fz: number, wantDist: number;
    if (battle) {
      const v = this.views.get(act.id);
      fx = v ? v.group.position.x : act.x; fz = v ? v.group.position.z : act.z;
      wantDist = 9.5;
      if (tg && tg.onField) {
        // 相手との まんなかへ 少し 寄せる
        const dx = tg.x - fx, dz = tg.z - fz, d = Math.hypot(dx, dz);
        const k = Math.min(0.32, 4 / Math.max(d, 0.01));
        fx += dx * k; fz += dz * k;
        wantDist = Math.min(19, 8.5 + d * 0.45 + (tg.boss ? 3.5 : 0));
        if (this.opts.camAssist && this.dragIdle > 1.2 && d > 1.5) {
          // 相手が 画面の 前に 来る ように、ゆっくり 回す
          let diff = Math.atan2(dx, dz) - this.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const dead = 0.6;
          if (Math.abs(diff) > dead) this.yaw += Math.sign(diff) * Math.min(Math.abs(diff) - dead, 1.6) * dt * 1.4;
        }
      }
    } else if (tr) {
      fx = this.trainerView.group.position.x; fz = this.trainerView.group.position.z;
      wantDist = 7.5;
    } else { fx = 0; fz = 0; wantDist = 14; }
    const k = Math.min(1, dt * 9);
    this.focus.x += (fx - this.focus.x) * k; this.focus.z += (fz - this.focus.z) * k;
    this.focus.y += (zone.heightAt(this.focus.x, this.focus.z) - this.focus.y) * Math.min(1, dt * 6);
    this.dist += (wantDist - this.dist) * Math.min(1, dt * 3);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    let cx = this.focus.x - Math.sin(this.yaw) * cp * this.dist, cz = this.focus.z - Math.cos(this.yaw) * cp * this.dist;
    let cy = this.focus.y + 1.3 + sp * this.dist;
    cy = Math.max(cy, zone.heightAt(cx, cz) + 1.1, zone.sea + 0.8);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 1.2);
      cx += Math.sin(time * 71) * this.shake * 0.5; cy += Math.sin(time * 93) * this.shake * 0.5; cz += Math.cos(time * 83) * this.shake * 0.5;
    }
    cam.set(cx, cy, cz);
    this.camera.lookAt(this.focus.x, this.focus.y + 1.3, this.focus.z);

    this.terrain.update(this.focus.x, this.focus.z, this.opts.grass);
    this.renderer.render(this.scene, this.camera);
  }
  private white = new THREE.Color(0xffffff);

  /** 世界の 点を 画面の 位置に（見えなければ null） */
  project(x: number, y: number, z: number, out: { x: number; y: number }): boolean {
    this.v.set(x, y, z).project(this.camera);
    if (this.v.z > 1 || this.v.z < -1) return false;
    out.x = (this.v.x * 0.5 + 0.5) * window.innerWidth;
    out.y = (-this.v.y * 0.5 + 0.5) * window.innerHeight;
    return true;
  }

  headY(a: Actor): number {
    const v = this.views.get(a.id);
    return this.zone.heightAt(a.x, a.z) + (v ? v.height + v.hover : 1);
  }

  stats(): { calls: number; tris: number; ms: number; scale: number } {
    const r = this.renderer.info.render;
    return { calls: r.calls, tris: r.triangles, ms: this.msAvg, scale: this.scale };
  }
}
