/**
 * 3D の 場面。計算（World）の 状態を 読んで 描くだけで、状態は 書きかえない。
 * カメラ・地形・モンスターの 仮モデル・予兆（地面の 表示）・弾・当たりの 光を 受け持つ。
 */
import * as THREE from 'three';
import { SPECIES } from '../sim/defs';
import type { Actor, SimEvent } from '../sim/state';
import { TYPE_COLORS, type TypeId } from '../sim/types';
import type { World } from '../sim/world';
import type { Zone } from '../world/zone';
import { ModelView } from './actors';
import { Environment } from './env';
import { setFxFrame, typeBurst, typeTrail } from './partfx';
import { Particles } from './particles';
import { buildTerrain, mergeColored, type PropGeos, type TerrainView } from './terrain';
import { VfxManager } from './vfx';

const DECAL_N = 9;
const MAX_DECALS = 36;
const MAX_SCARS = 10;
const MAX_SHOTS = 64;
const MAX_SPARKS = 28;
const MAX_BLOBS = 128;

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
    } else if (uKind == 4) {
      float ang = atan(vP.y, vP.x);
      float edge = 0.72 + 0.16 * sin(ang * 5.0) + 0.10 * cos(ang * 11.0);
      float core = 1.0 - smoothstep(0.15, edge, d);
      float ring = smoothstep(edge - 0.18, edge - 0.04, d) * (1.0 - smoothstep(edge - 0.04, edge + 0.06, d));
      a = max(core * 0.55, ring * 0.85) * (1.0 - uProg);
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
  lastKey: string;
}

/** スプリングアームの距離を補間（縮むときは高速、伸びるときは滑らか） */
export function computeSpringArmDist(desiredDist: number, hitDist: number, currentDist: number, dt: number): number {
  const target = Math.max(2.2, Math.min(desiredDist, hitDist));
  const rate = target < currentDist ? 16 : 4;
  return currentDist + (target - currentDist) * Math.min(1, dt * rate);
}

interface Flash { x: number; z: number; r: number; color: THREE.Color; t: number; dur: number }
interface Scar { x: number; z: number; r: number; color: THREE.Color; t: number; dur: number }
interface Spark { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number; dur: number; size: number }

export interface BattleCamParams {
  dist: number;
  shoulder: number;
  lookYOffset: number;
  wantPitch: number;
}

/** 戦闘カメラの距離・肩越しオフセット・見上げ角を計算する純粋関数（テスト可能） */
export function computeBattleCamera(
  mode: 'close' | 'standard',
  separation: number,
  targetSize: 'S' | 'M' | 'L' | 'XL',
  isBoss: boolean,
  specialZoomFrac = 0,
): BattleCamParams {
  const zoomPull = Math.sin(Math.max(0, Math.min(1, specialZoomFrac)) * Math.PI) * 2.0;
  if (mode === 'standard') {
    const d = Math.min(19, 8.5 + separation * 0.45 + (isBoss ? 3.5 : 0)) - zoomPull * 0.6;
    return {
      dist: Math.max(4.8, d),
      shoulder: 0,
      lookYOffset: 1.3,
      wantPitch: isBoss ? 0.34 : 0.42,
    };
  }
  const sizeBonus = isBoss ? 2.1 : targetSize === 'XL' ? 1.5 : targetSize === 'L' ? 0.8 : targetSize === 'S' ? -0.35 : 0;
  const d = Math.min(13.5, 5.4 + separation * 0.34 + sizeBonus) - zoomPull;
  return {
    dist: Math.max(3.6, d),
    shoulder: 0.58,
    lookYOffset: 1.1 + (isBoss ? 0.55 : targetSize === 'XL' ? 0.35 : 0.08),
    wantPitch: isBoss ? 0.24 : targetSize === 'XL' ? 0.28 : 0.33,
  };
}

export interface ViewOptions {
  /** 解像度の 上限（端末の 画素比に かける） */
  quality: 'auto' | 'high' | 'mid' | 'low';
  /** 草の 量（0 = なし、1 = ふつう、2 = 多い） */
  grass: number;
  shadows: boolean;
  camAssist: boolean;
  /** 戦闘カメラ距離（迫力の近め／標準） */
  battleCam: 'close' | 'standard';
  /** 探索時のカメラ距離（近・標準・遠） */
  exploreZoom?: 'near' | 'normal' | 'far';
  /** カメラ感度（0.6 / 1.0 / 1.5） */
  camSens: number;
  /** カメラ上下反転 */
  invertY: boolean;
}

/** これより 遠い モンスターは、軽い 形で 描く（m） */
const LOD_NEAR = 21;
const LOD_FAR = 25;

export class SceneView {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(55, 1, 0.3, 320);
  yaw = 0.6;
  pitch = 0.42;
  dist = 7.5;
  /** 解像度の 倍率（自動で 上下する） */
  scale = 1;
  opts: ViewOptions = { quality: 'auto', grass: 1, shadows: true, camAssist: true, battleCam: 'close', exploreZoom: 'normal', camSens: 1, invertY: false };
  lost = false;
  env: Environment;
  vfx: VfxManager;
  /** 大型モンスター等の接地足音コールバック（heavy 0〜1, 距離 m, 地面材質） */
  onFootstep?: (heavy: number, dist: number, surface?: 'grass' | 'stone' | 'sand' | 'snow' | 'water' | 'rock') => void;

  private zone!: Zone;
  private terrain: TerrainView | null = null;
  private geos: PropGeos = {};
  private focus = new THREE.Vector3();
  private views = new Map<number, ModelView>();
  private trainerView: ModelView;
  private rideView: ModelView | null = null;
  private rideSpeciesId = '';
  private peopleViews: ModelView[] = [];
  private zoneGroup = new THREE.Group();
  private balls: THREE.Object3D[] = [];
  private exitArrows: THREE.Mesh[] = [];
  private thermalGroups: { group: THREE.Group; baseY: number; rings: THREE.Mesh[]; boostAlt: number }[] = [];
  private gatherMeshes: { key: string; mesh: THREE.Mesh; baseY: number }[] = [];
  private gateMeshes: { key: string; mesh: THREE.Group }[] = [];
  private gimmickMeshes: { id: string; group: THREE.Group; baseY: number }[] = [];
  private ranchViews: { speciesId: string; view: ModelView; x: number; z: number; phase: number }[] = [];
  private outbreakBeacon: THREE.Group | null = null;
  private waypointBeacon: THREE.Group | null = null;
  private captureArcLine: THREE.Line | null = null;
  private captureRingMesh: THREE.Mesh | null = null;
  private raceGroup = new THREE.Group();
  private raceMeshes: THREE.Mesh[] = [];
  private shinyAcc = 0;
  private rippleAcc = 0;
  /** カットシーン用カメラ上書き（進化・ボス登場演出） */
  cinematicCam: { x: number; y: number; z: number; yaw: number; pitch: number; dist: number } | null = null;
  /** フォトモード用カメラ上書き */
  photoCam: { yaw: number; pitch: number; dist: number; offsetY: number; filter?: string } | null = null;
  private hint: THREE.Mesh;
  /** 話しかけられる 相手の 上に 出す しるしの 位置（なければ null） */
  hintAt: { x: number; y: number; z: number } | null = null;
  private blobs: THREE.InstancedMesh;
  private wildBlobBuf = new Float32Array(MAX_BLOBS * 4);
  private decals: Decal[] = [];
  private flashes: Flash[] = [];
  private scars: Scar[] = [];
  private shots: THREE.InstancedMesh;
  private sparks: Spark[] = [];
  /** 体の 一部から 出る 粒（火の粉・火花・湯気・天候 など） */
  private particles = new Particles();
  private flame: THREE.Mesh;
  private campfire: THREE.Mesh;
  private campLight = new THREE.PointLight(0xffa040, 0, 16, 1.6);
  /** 戦闘用の動的ポイントライト（1 灯のみ再利用しモバイル性能を確保） */
  private fxLight = new THREE.PointLight(0xffffff, 0, 18, 1.5);
  private fxLightT = 1;
  private fxLightDur = 0.3;
  private fxLightPeak = 0;
  private grassWave = { x: 0, z: 0, t: 1, dur: 0.55, maxR: 8, strength: 0 };
  private specialZoomT = 0;
  private specialZoomDur = 0.62;
  private shoulderSmooth = 0;
  private speedFov = 0;
  private armDist = 7.5;
  private camYawVel = 0;
  private camPitchVel = 0;
  private lastShadows = true;
  private lastWeather = '';
  private frustum = new THREE.Frustum();
  private projScreen = new THREE.Matrix4();
  private tmpSphere = new THREE.Sphere();
  private animAcc = new Map<number, number>();
  private marker: THREE.Mesh;
  private targetRing: THREE.Mesh;
  private typeColor = new Map<TypeId, THREE.Color>();
  private time = 0;
  private dragIdle = 9;
  private shake = 0;
  addShake(amount: number): void { this.shake = Math.max(this.shake, amount); }
  private baseFov = 55;
  private fovKick = 0;
  private weatherAcc = 0;
  private rideFxAcc = 0;
  private statusFxAcc = 0;
  private tmpSeat = new THREE.Vector3();
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private tmpSock = new THREE.Vector3();
  private s = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private nrm = new THREE.Vector3();
  private col = new THREE.Color();
  private msAvg = 16.7;
  private holdT = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.info.autoReset = true;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; });

    this.env = new Environment(this.scene, this.opts.shadows);
    this.vfx = new VfxManager(this.scene);
    this.scene.add(this.zoneGroup);
    this.scene.add(this.fxLight);

    // たき火（フィールドに ある ときだけ 出す）
    const fire = new THREE.Mesh(
      mergeColored([
        [new THREE.CylinderGeometry(0.12, 0.12, 1.1, 6).rotateZ(Math.PI / 2).translate(0, 0.12, 0), 0x6a4a30],
        [new THREE.CylinderGeometry(0.12, 0.12, 1.1, 6).rotateX(Math.PI / 2).translate(0, 0.2, 0), 0x7a5a3a],
        [new THREE.TorusGeometry(0.75, 0.13, 5, 10).rotateX(Math.PI / 2).translate(0, 0.08, 0), 0x8f8c86],
      ]),
      new THREE.MeshLambertMaterial({ vertexColors: true }),
    );
    // 炎（外が 橙、内が 黄）。根もとは、納品の たき火の 目印 fx（高さ 0.28m）に 合わせる
    this.flame = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.8, 7).translate(0, 0.62, 0), new THREE.MeshBasicMaterial({ color: 0xff9a2e }));
    this.flame.add(new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.5, 6).translate(0, 0.5, 0.02), new THREE.MeshBasicMaterial({ color: 0xffe27a })));
    fire.add(this.flame);
    this.campLight.position.set(0, 1.1, 0);
    fire.add(this.campLight);
    fire.visible = false;
    this.campfire = fire;
    this.scene.add(fire);

    // 主人公
    this.trainerView = ModelView.forHuman('chr_player', 0xd8484a, 0xf2f2f2, 1.8);
    this.scene.add(this.trainerView.group);

    // カプセル（上が 青緑、下が 白、まんなかに 帯）
    const ballGeo = mergeColored([
      [new THREE.SphereGeometry(0.3, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), 0x25b7a6],
      [new THREE.SphereGeometry(0.3, 14, 7, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 0xf4f1e6],
      [new THREE.CylinderGeometry(0.31, 0.31, 0.06, 14), 0x23262e],
      [new THREE.SphereGeometry(0.075, 8, 6).translate(0, 0, 0.3), 0xffd24a],
    ]);
    const ballMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    for (let k = 0; k < 2; k++) {
      const m = new THREE.Mesh(ballGeo, ballMat);
      m.visible = false; m.castShadow = true;
      this.scene.add(m);
      this.balls.push(m);
    }

    // 話しかけられる 相手の しるし
    this.hint = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), new THREE.MeshBasicMaterial({ color: 0xfff2a0 }));
    this.hint.visible = false;
    this.scene.add(this.hint);

    // 足もとの 影（まるい 影を まとめて 描く）
    this.blobs = new THREE.InstancedMesh(
      new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      MAX_BLOBS,
    );
    this.blobs.frustumCulled = false;
    this.blobs.renderOrder = 2;
    this.scene.add(this.blobs);

    // 捕獲予測放物線＆リング
    const arcGeo = new THREE.BufferGeometry();
    arcGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(17 * 3), 3));
    this.captureArcLine = new THREE.Line(arcGeo, new THREE.LineBasicMaterial({ color: 0x62f2b0, transparent: true, opacity: 0.85 }));
    this.captureArcLine.visible = false;
    this.captureArcLine.frustumCulled = false;
    this.scene.add(this.captureArcLine);
    this.captureRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.68, 0.92, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x62f2b0, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.captureRingMesh.visible = false;
    this.scene.add(this.captureRingMesh);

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
      this.decals.push({ mesh, mat, pos, used: false, lastKey: '' });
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

    this.scene.add(this.particles.points);

    // 狙いの しるし（頭上コーン ＋ 足もとの光るロックオンリング）
    this.marker = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.42, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0xffe060 }));
    this.marker.visible = false;
    this.scene.add(this.marker);

    this.targetRing = new THREE.Mesh(
      new THREE.RingGeometry(0.76, 0.94, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffe060, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.54, 0.61, 4, 1, 0, Math.PI * 1.4).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffa838, transparent: true, opacity: 0.68, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.targetRing.add(innerRing);
    this.targetRing.renderOrder = 3;
    this.targetRing.visible = false;
    this.scene.add(this.targetRing);

    for (const [k, v] of Object.entries(TYPE_COLORS)) this.typeColor.set(k as TypeId, new THREE.Color(v));
    this.resize();
  }

  private disposeObjTree(obj: THREE.Object3D): void {
    obj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry?.dispose();
        if (Array.isArray(m.material)) for (const mt of m.material) mt.dispose();
        else m.material?.dispose();
      }
    });
  }

  /** ゾーンを 切りかえる：地形・草木・建物・人を つくり直す */
  setZone(zone: Zone, world: World): void {
    this.zone = zone;
    this.lastWeather = '';
    this.animAcc.clear();
    for (const d of this.decals) d.lastKey = '';
    this.terrain?.dispose();
    for (const v of this.views.values()) { this.scene.remove(v.group); v.dispose(); }
    this.views.clear(); this.speciesOf.clear();
    if (this.rideView) { this.scene.remove(this.rideView.group); this.rideView.dispose(); this.rideView = null; this.rideSpeciesId = ''; }
    this.flashes.length = 0;
    this.scars.length = 0;
    this.fxLightT = this.fxLightDur;
    this.fxLight.intensity = 0;
    this.grassWave.t = this.grassWave.dur;
    this.specialZoomT = 0;
    for (const s of this.sparks) { s.t = s.dur; s.mesh.visible = false; }
    this.particles.clear();
    this.vfx.clear();
    this.env.setAtmosphere(zone.def.biome, zone.def.weather);
    this.terrain = buildTerrain(zone);
    this.zoneGroup.add(this.terrain.group);
    this.terrain.setGrass(this.autoCut >= 2 ? 0 : this.opts.grass);
    this.terrain.setProps(this.geos);
    this.terrain.setPlaced(this.geos);

    const camp = zone.field.camp;
    this.campfire.visible = !!camp;
    if (camp) this.campfire.position.set(camp.x, zone.heightAt(camp.x, camp.z), camp.z);

    for (const a of this.exitArrows) { this.scene.remove(a); this.disposeObjTree(a); }
    this.exitArrows = zone.exits.map((e) => {
      const m = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.7, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.9 }));
      m.position.set(e.x, zone.heightAt(e.x, e.z) + 2.6, e.z);
      this.scene.add(m);
      return m;
    });

    // 上昇気流リング（3段の回転リング＋風の柱）
    for (const tg of this.thermalGroups) { this.scene.remove(tg.group); this.disposeObjTree(tg.group); }
    this.thermalGroups = zone.thermals.map((th) => {
      const g = new THREE.Group();
      g.position.set(th.x, th.y, th.z);
      const col = zone.def.biome === 'sky_spire' ? 0xffe07a : 0x62f2ff;
      const rings: THREE.Mesh[] = [];
      for (let i = 0; i < 3; i++) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(th.r * 0.78, 0.12, 8, 28),
          new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.72 }),
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 1.2 + i * 3.0;
        g.add(ring);
        rings.push(ring);
      }
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(th.r * 0.65, th.r * 0.85, Math.min(14, th.boostAlt * 0.7), 16, 1, true),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false }),
      );
      pillar.position.y = Math.min(14, th.boostAlt * 0.7) * 0.5;
      g.add(pillar);
      this.scene.add(g);
      return { group: g, baseY: th.y, rings, boostAlt: th.boostAlt };
    });

    // フィールド採集ノード（発光クリスタル・薬草・貝・羽）
    const MAT_COL: Record<string, number> = {
      mat_herb: 0x52e878, mat_berry: 0xff7098, mat_ore: 0xf4b242,
      mat_crystal: 0x68e4ff, mat_feather: 0xeaf4ff, mat_shell: 0x60f0d8,
    };
    for (const gm of this.gatherMeshes) { this.scene.remove(gm.mesh); this.disposeObjTree(gm.mesh); }
    this.gatherMeshes = zone.gatherables.map((gn) => {
      const m = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.42, 0),
        new THREE.MeshBasicMaterial({ color: MAT_COL[gn.mat] ?? 0x80ffaa, transparent: true, opacity: 0.92 }),
      );
      m.position.set(gn.x, gn.y + 0.75, gn.z);
      this.scene.add(m);
      return { key: gn.key, mesh: m, baseY: gn.y + 0.75 };
    });
    // 封印クリスタルゲート（スイッチ起動で実際に消滅・解放される物理エネルギー障壁）
    for (const gm of this.gateMeshes) { this.scene.remove(gm.mesh); this.disposeObjTree(gm.mesh); }
    this.gateMeshes = zone.switches.map((sw) => {
      const g = new THREE.Group();
      g.position.set(sw.gateX, sw.gateY, sw.gateZ);
      const wall = new THREE.Mesh(
        new THREE.CylinderGeometry(2.2, 2.2, 3.6, 12, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xb068ff, transparent: true, opacity: 0.36, side: THREE.DoubleSide, depthWrite: false }),
      );
      wall.position.y = 1.8;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(2.25, 0.14, 8, 24),
        new THREE.MeshBasicMaterial({ color: 0xe6a8ff, transparent: true, opacity: 0.85 }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 2.6;
      g.add(wall, ring);
      this.scene.add(g);
      return { key: sw.key, mesh: g };
    });
    // フィールド属性ギミック（つる・巨岩・氷壁・結晶・封印碑）
    const GM_COL: Record<string, number> = {
      vine: 0x3ea84f, boulder: 0x8a7d72, ice_wall: 0x76dcff, crystal: 0xb682ff, dark_seal: 0x5c3e82,
    };
    for (const gm of this.gimmickMeshes) { this.scene.remove(gm.group); this.disposeObjTree(gm.group); }
    this.gimmickMeshes = zone.gimmicks.map((gm) => {
      const g = new THREE.Group();
      g.position.set(gm.x, gm.y, gm.z);
      const col = GM_COL[gm.kind] ?? 0x99aacc;
      const bodyGeo = gm.kind === 'boulder'
        ? new THREE.DodecahedronGeometry(1.5, 0)
        : gm.kind === 'vine'
        ? new THREE.BoxGeometry(2.8, 2.4, 0.9)
        : gm.kind === 'ice_wall'
        ? new THREE.ConeGeometry(1.5, 3.2, 6)
        : new THREE.OctahedronGeometry(1.3, 0);
      const body = new THREE.Mesh(bodyGeo, new THREE.MeshLambertMaterial({ color: col }));
      body.position.y = 1.25;
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(1.85, 0.1, 8, 24).rotateX(Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.72 }),
      );
      halo.position.y = 0.22;
      g.add(body, halo);
      this.scene.add(g);
      return { id: gm.id, group: g, baseY: gm.y };
    });
    for (const rv of this.ranchViews) { this.scene.remove(rv.view.group); rv.view.dispose(); }
    this.ranchViews = [];
    if (this.outbreakBeacon) { this.scene.remove(this.outbreakBeacon); this.disposeObjTree(this.outbreakBeacon); this.outbreakBeacon = null; }

    if (!this.raceGroup.parent) this.scene.add(this.raceGroup);
    this.clearRaceRings();
    this.buildPeople();

    const tr = world.trainer;
    if (tr) {
      this.focus.set(tr.x, zone.heightAt(tr.x, tr.z), tr.z);
      this.yaw = Math.atan2(tr.fx, tr.fz);
      this.trainerView.place(tr.x, this.focus.y, tr.z, tr.fx, tr.fz, 1);
    }
  }

  /** 採集ノードを表示更新する（180秒経過で復活。flags の値が 1 なら旧互換で永続非表示） */
  syncGathers(flags: Record<string, number>, nowSec = 0, respawnSec = 180): void {
    for (const gm of this.gatherMeshes) {
      const ts = flags[`gather_${gm.key}`] ?? 0;
      gm.mesh.visible = ts === 0 || (ts >= 2 && nowSec - ts >= respawnSec);
    }
  }

  /** 解除済みの属性フィールドギミックを非表示にする */
  syncGimmicks(flags: Record<string, number>): void {
    for (const gm of this.gimmickMeshes) {
      gm.group.visible = !flags[`gimmick_${gm.id}`];
    }
  }

  /** 町の放牧牧場に表示するモンスターを同期する（最大 8 体） */
  syncRanch(speciesIds: string[]): void {
    const center = this.zone?.ranchCenter;
    for (const rv of this.ranchViews) { this.scene.remove(rv.view.group); rv.view.dispose(); }
    this.ranchViews = [];
    if (!center || speciesIds.length === 0) return;
    speciesIds.slice(0, 8).forEach((sid, i) => {
      const sp = SPECIES[sid];
      if (!sp) return;
      const view = ModelView.forSpecies(sp);
      const ang = (i / Math.max(1, speciesIds.length)) * Math.PI * 2;
      const rad = 4 + (i % 2) * 3.5;
      const x = center.x + Math.cos(ang) * rad;
      const z = center.z + Math.sin(ang) * rad;
      view.place(x, this.zone.heightAt(x, z), z, -Math.cos(ang), -Math.sin(ang), 1);
      this.scene.add(view.group);
      this.ranchViews.push({ speciesId: sid, view, x, z, phase: i * 1.1 });
    });
  }

  /** 大量発生ビーコン（光の柱）を設置／消去する */
  setOutbreakBeacon(pos: { x: number; z: number; color: number } | null): void {
    if (this.outbreakBeacon) { this.scene.remove(this.outbreakBeacon); this.disposeObjTree(this.outbreakBeacon); this.outbreakBeacon = null; }
    if (!pos || !this.zone) return;
    const g = new THREE.Group();
    const y = this.zone.heightAt(pos.x, pos.z);
    g.position.set(pos.x, y, pos.z);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 2.2, 48, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: pos.color, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    beam.position.y = 24;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(4.2, 5.2, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: pos.color, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false }),
    );
    ring.position.y = 0.25;
    g.add(beam, ring);
    this.scene.add(g);
    this.outbreakBeacon = g;
  }

  /** ワールドマップで設定した目的地ピンの 3D 案内光柱を更新 */
  setWaypointBeacon(pos: { x: number; z: number } | null): void {
    if (this.waypointBeacon) {
      this.scene.remove(this.waypointBeacon);
      this.waypointBeacon.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
      });
      this.waypointBeacon = null;
    }
    if (!pos || !this.zone) return;
    const g = new THREE.Group();
    const y = this.zone.heightAt(pos.x, pos.z);
    g.position.set(pos.x, y, pos.z);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.9, 52, 8, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x58f0ff, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    beam.position.y = 26;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2.0, 0.16, 6, 24).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x8efaff, transparent: true, opacity: 0.85 }),
    );
    ring.position.y = 0.3;
    g.add(beam, ring);
    this.scene.add(g);
    this.waypointBeacon = g;
  }

  /** 捕獲エイム予測放物線と捕獲率色リングを更新 */
  setCapturePreview(from: { x: number; y: number; z: number } | null, to: { x: number; y: number; z: number } | null, colorHex = 0x62f2b0): void {
    if (!this.captureArcLine || !this.captureRingMesh) return;
    if (!from || !to) {
      this.captureArcLine.visible = false;
      this.captureRingMesh.visible = false;
      return;
    }
    const attr = this.captureArcLine.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i <= 16; i++) {
      const k = i / 16;
      const x = from.x + (to.x - from.x) * k;
      const z = from.z + (to.z - from.z) * k;
      const y = from.y + (to.y - from.y) * k + Math.sin(k * Math.PI) * 2.6;
      attr.setXYZ(i, x, y, z);
    }
    attr.needsUpdate = true;
    (this.captureArcLine.material as THREE.LineBasicMaterial).color.setHex(colorHex);
    (this.captureRingMesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
    this.captureRingMesh.position.set(to.x, to.y + 0.14, to.z);
    this.captureArcLine.visible = true;
    this.captureRingMesh.visible = true;
  }

  /** カメラに対する左右定位（pan: -1..1）と距離を返す（立体音響 SFX 用） */
  spatialHint(x: number, z: number): { pan: number; dist: number } {
    const dx = x - this.camera.position.x;
    const dz = z - this.camera.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.01) return { pan: 0, dist: 0 };
    const { rx, rz } = this.basis();
    const pan = Math.max(-1, Math.min(1, (dx * rx + dz * rz) / d));
    return { pan, dist: d };
  }

  /** 起動済みの封印ゲート障壁を消去する */
  syncGates(flags: Record<string, number>): void {
    for (const gm of this.gateMeshes) {
      gm.mesh.visible = !flags[`sw_${gm.key}`];
    }
  }

  /** ライドリングレース用の 3D チェックポイントリングを配置・更新 */
  setRaceRings(rings: { x: number; y: number; z: number; r: number }[], nextIdx: number): void {
    this.clearRaceRings();
    rings.forEach((rg, idx) => {
      if (idx < nextIdx) return;
      const active = idx === nextIdx;
      const m = new THREE.Mesh(
        new THREE.TorusGeometry(rg.r * 0.85, active ? 0.22 : 0.13, 10, 28),
        new THREE.MeshBasicMaterial({ color: active ? 0xffdf48 : 0x6ce8ff, transparent: true, opacity: active ? 0.95 : 0.42 }),
      );
      m.position.set(rg.x, rg.y, rg.z);
      this.raceGroup.add(m);
      this.raceMeshes.push(m);
    });
  }

  clearRaceRings(): void {
    for (const m of this.raceMeshes) {
      this.raceGroup.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.raceMeshes = [];
  }

  /** キャンプふれあい時のハート＆キラメキパーティクル放射 */
  emitHearts(x: number, y: number, z: number): void {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      this.particles.spawn({
        shape: 1,
        x: x + Math.cos(a) * 0.5,
        y: y + 0.6 + (i % 3) * 0.25,
        z: z + Math.sin(a) * 0.5,
        vx: Math.cos(a) * 0.8,
        vy: 1.5 + Math.random() * 0.8,
        vz: Math.sin(a) * 0.8,
        life: 1.2,
        size: 0.34,
        r: 1, g: 0.48 + (i % 2) * 0.32, b: 0.72,
        spin: 3.5,
      });
    }
  }

  private buildPeople(): void {
    for (const v of this.peopleViews) this.scene.remove(v.group);
    this.peopleViews = this.zone.people.map((p) => {
      const v = ModelView.forHuman(p.model, 0x3a78d8, 0x2a3a58, 1.8, p.tint);
      const a = (p.face * Math.PI) / 180;
      v.place(p.x, p.y, p.z, Math.sin(a), Math.cos(a), 1);
      this.scene.add(v.group);
      return v;
    });
  }

  /** 遅い 端末で、自動で 止めた 物の 数（1 = 影、2 = 影と 草） */
  autoCut = 0;

  /** 設定を 反映する */
  applyOptions(): void {
    if (this.opts.quality !== 'auto') this.autoCut = 0;
    const shadows = this.opts.shadows && this.autoCut < 1;
    const shadowChanged = shadows !== this.lastShadows;
    this.lastShadows = shadows;
    this.env.setShadows(shadows, this.opts.quality === 'low' ? 1024 : 1536);
    this.renderer.shadowMap.enabled = shadows;
    (this.blobs.material as THREE.MeshBasicMaterial).opacity = shadows ? 0.14 : 0.28;
    this.terrain?.setGrass(this.autoCut >= 2 ? 0 : this.opts.grass);
    if (shadowChanged) {
      this.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m && !Array.isArray(m)) m.needsUpdate = true; });
    }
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
    this.baseFov = w / h < 1.2 ? 72 : 55;
    this.camera.fov = this.baseFov + this.fovKick;
    this.camera.updateProjectionMatrix();
  }

  /** 1 フレームの 時間から、解像度を 自動で 上下・復帰する（DESIGN §8.2） */
  adapt(frameMs: number, dt: number): void {
    this.msAvg += (Math.min(frameMs, 100) - this.msAvg) * 0.05;
    if (this.opts.quality !== 'auto') return;
    this.holdT -= dt;
    if (this.holdT > 0) return;
    if (this.msAvg > 19.5 && this.scale > 0.5) { this.scale = Math.max(0.5, this.scale - 0.1); this.holdT = 1.5; this.resize(); }
    // 解像度を 下げきっても 遅い ときは、影、草の 順に 止める（設定は 書きかえない。「自動」の ときだけ）
    else if (this.msAvg > 22 && this.autoCut < 2) { this.autoCut++; this.holdT = 5; this.applyOptions(); }
    else if (this.msAvg < 17.2 && this.scale < 1) { this.scale = Math.min(1, this.scale + 0.05); this.holdT = 8; this.resize(); }
    else if (this.msAvg < 14.2 && this.scale >= 1 && this.autoCut > 0) { this.autoCut--; this.holdT = 10; this.applyOptions(); }
  }

  rotate(dx: number, dy: number): void {
    if (dx === 0 && dy === 0) return;
    const s = this.opts.camSens || 1;
    const dYaw = -dx * 0.0052 * s;
    const dPitch = dy * 0.004 * s * (this.opts.invertY ? -1 : 1);
    this.yaw += dYaw;
    this.pitch = Math.min(1.12, Math.max(0.1, this.pitch + dPitch));
    this.camYawVel = dYaw * 14;
    this.camPitchVel = dPitch * 12;
    this.dragIdle = 0;
  }

  /** ワンタップでカメラを背後正面へ戻す */
  resetCamera(world: World): void {
    const p = world.mode === 'battle' && world.playerActive()?.onField ? world.playerActive()! : world.trainer;
    if (!p) return;
    this.yaw = Math.atan2(p.fx, p.fz);
    this.pitch = 0.4;
    this.camYawVel = 0;
    this.camPitchVel = 0;
    this.dragIdle = 9;
  }

  /** 探索時のズーム段階（near/normal/far）を変更 */
  adjustZoom(delta: number): 'near' | 'normal' | 'far' {
    const order: ('near' | 'normal' | 'far')[] = ['near', 'normal', 'far'];
    const cur = order.indexOf(this.opts.exploreZoom ?? 'normal');
    const next = order[Math.max(0, Math.min(2, cur + (delta > 0 ? 1 : -1)))];
    this.opts.exploreZoom = next;
    return next;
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

  /** 納品された 人物の モデルで、主人公と 人を つくり直す（登録の あとに 呼ぶ） */
  refreshHumans(): void {
    this.scene.remove(this.trainerView.group);
    this.trainerView = ModelView.forHuman('chr_player', 0xd8484a, 0xf2f2f2, 1.8);
    this.scene.add(this.trainerView.group);
    if (this.zone) this.buildPeople();
  }

  /** 納品された カプセルモデル（fx_capture_capsule）に 差し替える */
  upgradeBalls(): void {
    if (!this.vfx.hasModel('fx_capture_capsule')) return;
    for (let k = 0; k < this.balls.length; k++) {
      this.scene.remove(this.balls[k]);
      const g = this.vfx.cloneModel('fx_capture_capsule')!;
      g.scale.setScalar(0.52);
      g.visible = false;
      this.scene.add(g);
      this.balls[k] = g;
    }
  }

  triggerPlayerClip(clip: string, dur = 0.85): void {
    this.trainerView.triggerHumanClip(clip, dur);
  }

  triggerNpcClip(index: number, clip: string, dur = 0.9): void {
    this.peopleViews[index]?.triggerHumanClip(clip, dur);
  }

  /** モンスターの単発感情・咆哮クリップ（roar / happy / eat / victory など）を再生する */
  triggerMonsterClip(actorId: number, clip: string, dur = 1.0): void {
    this.views.get(actorId)?.triggerMonsterClip(clip, dur);
  }

  /** 勝利・レベルアップ時に相棒の victory ポーズと祝福キラキラを再生する */
  playPlayerVictory(actorId?: number): void {
    this.trainerView.triggerHumanClip('victory_cheer', 1.3);
    if (actorId !== undefined) {
      const v = this.views.get(actorId);
      if (v) {
        v.playVictory(1.6);
        const p = v.group.position;
        for (let k = 0; k < 10; k++) {
          const ang = (k / 10) * Math.PI * 2;
          this.particles.spawn({
            shape: 1,
            x: p.x + Math.cos(ang) * 0.55,
            y: p.y + 0.6 + Math.random() * 0.8,
            z: p.z + Math.sin(ang) * 0.55,
            vx: Math.cos(ang) * 1.6,
            vy: 1.8 + Math.random() * 1.1,
            vz: Math.sin(ang) * 1.6,
            life: 0.78,
            size: 0.28,
            r: 1, g: 0.9, b: 0.35, spin: 5,
          });
        }
      }
    }
  }

  /** 単一の動的ポイントライトを属性色で一瞬光らせる */
  pulseLight(x: number, y: number, z: number, colorHex: number, intensity: number, dur = 0.32, distance = 18): void {
    this.fxLight.position.set(x, y, z);
    this.fxLight.color.setHex(colorHex);
    this.fxLight.distance = distance;
    this.fxLightPeak = intensity;
    this.fxLightDur = Math.max(0.08, dur);
    this.fxLightT = 0;
    this.fxLight.intensity = intensity;
  }

  /** 地面に残る焦げ・クレーター・氷痕デカール（最大 MAX_SCARS 個をプール循環） */
  addScar(x: number, z: number, r: number, colorHex: number, dur = 6.0): void {
    if (this.scars.length >= MAX_SCARS) {
      let oldest = 0;
      for (let i = 1; i < this.scars.length; i++) {
        if (this.scars[i].t / this.scars[i].dur > this.scars[oldest].t / this.scars[oldest].dur) oldest = i;
      }
      const s = this.scars[oldest];
      s.x = x; s.z = z; s.r = r; s.color.setHex(colorHex); s.t = 0; s.dur = dur;
    } else {
      this.scars.push({ x, z, r, color: new THREE.Color(colorHex), t: 0, dur });
    }
  }

  /** 衝撃波で草むらを放射状になびかせる */
  triggerGrassWave(x: number, z: number, maxR = 8.5, strength = 0.9): void {
    this.grassWave.x = x;
    this.grassWave.z = z;
    this.grassWave.maxR = maxR;
    this.grassWave.strength = strength;
    this.grassWave.dur = 0.55;
    this.grassWave.t = 0;
  }

  /** 納品された 小物・建物の 形を 渡す（木・岩・たき火・建物・手置きの 小物に 使う） */
  setProps(geos: PropGeos): void {
    this.geos = geos;
    this.terrain?.setProps(geos);
    this.terrain?.setPlaced(geos);
    const fire = geos.prop_campfire;
    if (fire && this.campfire.geometry !== fire) this.campfire.geometry = fire;
  }

  dropViews(speciesId: string): void {
    for (const [id, v] of this.views) {
      if (this.speciesOf.get(id) !== speciesId) continue;
      this.scene.remove(v.group);
      v.dispose();
      this.views.delete(id);
    }
    if (this.rideSpeciesId === speciesId && this.rideView) {
      this.scene.remove(this.rideView.group);
      this.rideView.dispose();
      this.rideView = null;
      this.rideSpeciesId = '';
    }
  }
  private speciesOf = new Map<number, string>();

  /** 計算の できごとを 演出に 変える */
  onEvents(world: World, events: readonly SimEvent[]): void {
    for (const e of events) {
      switch (e.t) {
        case 'attack': {
          const a = world.actors[e.id];
          if (a?.attack) {
            const mv = a.attack.move;
            const ay = this.zone.heightAt(a.x, a.z);
            const av = this.views.get(a.id);
            const h = av?.height ?? 1.2;
            const needMouth = mv.shape.kind === 'beam' || mv.shape.kind === 'shot';
            let origin: { x: number; y: number; z: number } | undefined;
            if (av && needMouth) {
              av.socketWorldPos('mouth', this.tmpSock);
              origin = { x: this.tmpSock.x, y: this.tmpSock.y, z: this.tmpSock.z };
            }
            if (mv.power >= 55 || mv.startup >= 18) {
              this.vfx.onCharge(mv.type, a.x, ay, a.z, mv.power);
              this.pulseLight(a.x, ay + h * 0.7, a.z, this.typeColor.get(mv.type)!.getHex(), mv.power >= 80 ? 28 : 16, 0.36, 16);
            }
            this.vfx.onAttack(mv, a.x, ay, a.z, a.attack.dx, a.attack.dz, a.attack.ax, a.attack.az, h, origin);
            if (mv.power >= 70 && (mv.shape.kind === 'ring' || mv.shape.kind === 'dash')) {
              this.triggerGrassWave(a.x, a.z, mv.shape.kind === 'ring' ? mv.shape.radius + 3.5 : 7.5, mv.power >= 80 ? 1.0 : 0.7);
            }
            if (a.side === 0 && e.slot >= 0) this.trainerView.triggerHumanClip('command', 0.65);
            if (a.side === 0 && mv.power >= 80) {
              this.specialZoomT = this.specialZoomDur;
              this.fovKick = Math.min(this.fovKick, -3.5);
            }
          }
          break;
        }
        case 'hit': {
          const to = world.actors[e.to];
          const from = world.actors[e.from];
          const toView = this.view(to);
          toView.flash = e.eff > 1 ? 1 : e.crit ? 1 : 0.65;
          if (from) {
            toView.applyHitImpulse(to.x - from.x, to.z - from.z, e.crit ? 0.38 : e.eff > 1 ? 0.28 : 0.16);
          }
          toView.socketWorldPos('hit_center', this.tmpSock);
          const hx = this.tmpSock.x, hy = this.tmpSock.y, hz = this.tmpSock.z;
          const tc = this.typeColor.get(e.type)!;
          this.spark(hx, hy, hz, tc, e.eff > 1 ? 1.55 : e.eff < 1 ? 0.65 : 1.05, e.crit);
          typeBurst(e.type, hx, hy, hz, e.crit ? 18 : e.eff > 1 ? 14 : 10, e.eff > 1 ? 1.35 : e.eff < 1 ? 0.7 : 1);
          this.vfx.onHit(e.type, hx, hy, hz, e.eff, e.crit);
          if (e.crit || e.eff > 1) {
            this.pulseLight(hx, hy, hz, tc.getHex(), e.crit ? 30 : 20, 0.28, 18);
            const scarCol = e.type === 'ice' || e.type === 'water' ? 0x628ea8 : e.type === 'fire' ? 0x26140c : 0x2e261c;
            this.addScar(to.x, to.z, e.crit ? 1.9 : 1.35, scarCol, 6.2);
          } else {
            this.pulseLight(hx, hy, hz, tc.getHex(), 10, 0.18, 12);
          }
          if (to.side === 0) {
            this.shake = Math.max(this.shake, e.crit ? 0.32 : e.eff > 1 ? 0.28 : 0.16);
          } else if (e.crit || e.eff > 1) {
            this.shake = Math.max(this.shake, e.crit ? 0.26 : 0.14);
            this.fovKick = Math.min(this.fovKick, e.crit ? -4.8 : -2.6);
          }
          break;
        }
        case 'dodge': {
          const a = world.actors[e.id];
          if (a) {
            this.vfx.onDodge(a.x, this.zone.heightAt(a.x, a.z), a.z, e.just);
            if (a.side === 0) this.fovKick = Math.max(this.fovKick, e.just ? 4.2 : 2.6);
          }
          break;
        }
        case 'spot': case 'ring': {
          const tc = this.typeColor.get(e.type)!;
          this.flashes.push({ x: e.x, z: e.z, r: e.radius * 1.15, color: tc, t: 0, dur: 0.35 });
          this.pulseLight(e.x, this.zone.heightAt(e.x, e.z) + 1.0, e.z, tc.getHex(), 22, 0.36, Math.max(16, e.radius * 2.5));
          const scarCol = e.type === 'ice' || e.type === 'water' ? 0x6c9cb8 : e.type === 'fire' ? 0x26120a : e.type === 'electric' ? 0x3b3616 : 0x30281e;
          this.addScar(e.x, e.z, Math.min(3.8, e.radius * 0.72), scarCol, 6.8);
          this.triggerGrassWave(e.x, e.z, Math.max(5.5, e.radius + 3.2), 0.9);
          break;
        }
        case 'break': {
          const a = world.actors[e.id];
          const ay = this.zone.heightAt(a.x, a.z);
          this.flashes.push({ x: a.x, z: a.z, r: 4.5, color: this.col.set(0xffe060).clone(), t: 0, dur: 0.5 });
          this.vfx.onBreak(a.x, ay, a.z);
          this.pulseLight(a.x, ay + 1.3, a.z, 0xffe060, 28, 0.55, 20);
          this.addScar(a.x, a.z, 2.3, 0x4a3b1c, 7.2);
          this.triggerGrassWave(a.x, a.z, 9.0, 0.85);
          this.shake = Math.max(this.shake, 0.3);
          this.fovKick = Math.min(this.fovKick, -5.2);
          break;
        }
        case 'engage': {
          const a = world.actors[e.id];
          if (a && (a.boss || a.behavior === 'territorial')) {
            this.views.get(a.id)?.triggerMonsterClip('roar', 1.15);
            if (a.boss) {
              const ay = this.zone.heightAt(a.x, a.z);
              this.vfx.onRoar(a.x, ay, a.z, Math.atan2(a.fx, a.fz), 0xff8232);
              this.pulseLight(a.x, ay + 1.8, a.z, 0xff7028, 22, 0.5, 20);
              this.triggerGrassWave(a.x, a.z, 9.5, 0.75);
            }
          }
          break;
        }
        case 'enrage': {
          const a = world.actors[e.id];
          if (a) {
            const ay = this.zone.heightAt(a.x, a.z);
            this.views.get(a.id)?.triggerMonsterClip('roar', 1.3);
            this.flashes.push({ x: a.x, z: a.z, r: 6.5, color: this.col.set(0xff3b28).clone(), t: 0, dur: 0.75 });
            this.vfx.onEnrage(a.x, ay, a.z);
            this.pulseLight(a.x, ay + 1.8, a.z, 0xff3b28, 34, 0.75, 22);
            this.addScar(a.x, a.z, 3.2, 0x3a120c, 7.5);
            this.triggerGrassWave(a.x, a.z, 11.0, 1.0);
            this.shake = Math.max(this.shake, 0.42);
            this.fovKick = Math.min(this.fovKick, -5.8);
          }
          break;
        }
        case 'rideJump': {
          const tr = world.trainer;
          const by = tr && tr.onWater ? Math.max(this.zone.heightAt(e.x, e.z), this.zone.sea) : this.zone.heightAt(e.x, e.z);
          this.vfx.onRideJump(e.x, by, e.z, e.kind);
          break;
        }
        case 'rideChange': {
          const tr = world.trainer;
          if (tr) {
            const by = tr.onWater ? Math.max(this.zone.heightAt(tr.x, tr.z), this.zone.sea) : this.zone.heightAt(tr.x, tr.z);
            this.vfx.onRideMount(tr.x, by + tr.alt, tr.z);
          }
          break;
        }
        case 'swap': {
          const a = world.actors[e.to];
          this.flashes.push({ x: a.x, z: a.z, r: e.just ? 5 : 2.4, color: this.col.set(e.just ? 0x70f0ff : 0xffffff).clone(), t: 0, dur: e.just ? 0.5 : 0.3 });
          this.vfx.onSwap(a.x, this.zone.heightAt(a.x, a.z), a.z, e.just);
          if (e.just) this.pulseLight(a.x, this.zone.heightAt(a.x, a.z) + 1.1, a.z, 0x70f0ff, 22, 0.42, 16);
          break;
        }
        case 'guard': {
          const a = world.actors[e.id];
          if (a) {
            this.vfx.onGuard(a.x, this.zone.heightAt(a.x, a.z), a.z, e.just);
            if (e.just) {
              this.shake = Math.max(this.shake, 0.22);
              this.fovKick = Math.max(this.fovKick, 4.5);
              this.specialZoomT = 0.28; this.specialZoomDur = 0.28;
              this.pulseLight(a.x, this.zone.heightAt(a.x, a.z) + 1.0, a.z, 0xffdf6b, 22, 0.3, 14);
            }
          }
          break;
        }
        case 'partBreak': {
          const a = world.actors[e.id];
          if (a) {
            const ay = this.zone.heightAt(a.x, a.z);
            this.vfx.onPartBreak(a.x, ay, a.z);
            this.shake = Math.max(this.shake, 0.36);
            this.fovKick = Math.max(this.fovKick, 6.2);
            this.specialZoomT = 0.45; this.specialZoomDur = 0.45;
            this.pulseLight(a.x, ay + 1.4, a.z, 0xff8040, 30, 0.55, 22);
            this.triggerGrassWave(a.x, a.z, 10, 0.95);
          }
          break;
        }
        case 'linkBurst': {
          const ly = this.zone.heightAt(e.x, e.z);
          this.vfx.onLinkBurst(e.x, ly, e.z, 0xffe46b);
          this.flashes.push({ x: e.x, z: e.z, r: 7.0, color: this.col.set(0xffe46b).clone(), t: 0, dur: 0.7 });
          this.specialZoomT = 0.65; this.specialZoomDur = 0.65;
          this.pulseLight(e.x, ly + 1.5, e.z, 0xffe46b, 38, 0.75, 26);
          this.shake = Math.max(this.shake, 0.45);
          this.fovKick = Math.min(this.fovKick, -6.0);
          break;
        }
        case 'rideCharge': {
          const t = world.actors[e.to];
          if (t) {
            const ty = this.zone.heightAt(t.x, t.z);
            this.vfx.onBreak(t.x, ty, t.z);
            this.shake = Math.max(this.shake, 0.28);
          }
          break;
        }
        case 'faint': {
          const a = world.actors[e.id];
          this.spark(a.x, this.zone.heightAt(a.x, a.z) + 0.6, a.z, this.col.set(0xffffff), 1.4, false);
          if (a.boss) this.triggerGrassWave(a.x, a.z, 10, 0.85);
          break;
        }
        case 'ballThrow': {
          this.trainerView.triggerHumanClip('throw_ball', 0.72);
          break;
        }
        case 'ballIn': {
          const a = world.actors[e.target];
          this.flashes.push({ x: a.x, z: a.z, r: 2.6, color: this.col.set(0x9ff4e8).clone(), t: 0, dur: 0.35 });
          this.spark(a.x, this.zone.heightAt(a.x, a.z) + 0.7, a.z, this.col.set(0x9ff4e8), 1.6, false);
          this.vfx.playFlipbook('fx_capture_burst', a.x, this.zone.heightAt(a.x, a.z) + 0.7, a.z, 1.4, 2.2, 0.38, 0x9ff4e8, 0.2);
          break;
        }
        case 'ballBreak': {
          const a = world.actors[e.target];
          this.flashes.push({ x: a.x, z: a.z, r: 3.2, color: this.col.set(0xff9a70).clone(), t: 0, dur: 0.4 });
          this.spark(a.x, this.zone.heightAt(a.x, a.z) + 0.7, a.z, this.col.set(0xffc090), 1.8, true);
          this.vfx.playFlipbook('fx_impact_hit', a.x, this.zone.heightAt(a.x, a.z) + 0.7, a.z, 1.6, 2.5, 0.36, 0xffa070, 0.2);
          break;
        }
        case 'caught': {
          const b = this.lastBall;
          const by = this.zone.heightAt(b.x, b.z);
          this.flashes.push({ x: b.x, z: b.z, r: 4.5, color: this.col.set(0xfff2a0).clone(), t: 0, dur: 0.7 });
          for (let k = 0; k < 5; k++) this.spark(b.x + Math.cos(k * 1.26) * 0.7, by + 0.5 + (k % 2) * 0.5, b.z + Math.sin(k * 1.26) * 0.7, this.col.set(0xfff2a0), 0.9, true);
          this.vfx.onCaught(b.x, by, b.z);
          this.pulseLight(b.x, by + 1.0, b.z, 0xfff2a0, 24, 0.65, 18);
          this.trainerView.triggerHumanClip('cheer', 1.1);
          const lead = world.playerActive();
          if (lead?.onField) this.views.get(lead.id)?.triggerMonsterClip('happy', 1.2);
          break;
        }
        case 'bond': {
          const a = world.actors[e.id];
          if (a?.onField) {
            this.views.get(a.id)?.triggerMonsterClip('happy', 1.0);
            this.pulseLight(a.x, this.zone.heightAt(a.x, a.z) + 1.0, a.z, 0xff9ec4, 16, 0.45, 14);
          }
          break;
        }
        case 'levelup': {
          const a = world.actors[e.id];
          if (a.onField) {
            const ay = this.zone.heightAt(a.x, a.z);
            this.flashes.push({ x: a.x, z: a.z, r: 2.6, color: this.col.set(0xa8ff9a).clone(), t: 0, dur: 0.6 });
            this.vfx.onHeal(a.x, ay, a.z);
            this.pulseLight(a.x, ay + 1.1, a.z, 0xa8ff9a, 18, 0.5, 14);
            this.views.get(a.id)?.triggerMonsterClip('happy', 1.1);
          }
          break;
        }
        case 'evolve': {
          const a = world.actors[e.id];
          const v = this.views.get(a.id);
          if (v) { this.scene.remove(v.group); v.dispose(); this.views.delete(a.id); }
          if (a.onField) {
            const ay = this.zone.heightAt(a.x, a.z);
            this.flashes.push({ x: a.x, z: a.z, r: 6, color: this.col.set(0xffffff).clone(), t: 0, dur: 0.9 });
            for (let k = 0; k < 6; k++) this.spark(a.x + Math.cos(k * 1.05) * 0.9, ay + 0.4 + k * 0.25, a.z + Math.sin(k * 1.05) * 0.9, this.col.set(0xfff8d0), 1.3, true);
            this.vfx.onEvolve(a.x, ay, a.z);
            this.pulseLight(a.x, ay + 1.6, a.z, 0xfff8d0, 36, 0.9, 24);
          }
          break;
        }
        case 'heal': {
          const a = world.actors[e.id];
          if (a?.onField) this.vfx.onHeal(a.x, this.zone.heightAt(a.x, a.z), a.z);
          break;
        }
        case 'rest': {
          const tr = world.trainer;
          if (tr) {
            this.flashes.push({ x: tr.x, z: tr.z, r: 4, color: this.col.set(0xa8ffd8).clone(), t: 0, dur: 0.7 });
            this.vfx.onHeal(tr.x, this.zone.heightAt(tr.x, tr.z), tr.z);
          }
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
    const key = `${kind}|${Math.round(cx * 10)}|${Math.round(cz * 10)}|${Math.round(dx * 50)}|${Math.round(dz * 50)}|${Math.round(halfW * 20)}|${Math.round(len * 20)}`;
    if (d.lastKey === key) return;
    d.lastKey = key;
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
    const isUnblockable = !own && (!!m.unblockable || (a.boss && !!a.enraged && m.power >= 90));
    const color = own
      ? this.col.set(0x9fd8ff)
      : isUnblockable
        ? this.col.set(0xff2080)
        : this.col.copy(this.typeColor.get(m.type)!).lerp(this.nrmColor, 0.55);
    const alpha = own ? 0.45 : isUnblockable ? 0.92 : 1;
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
  private lastBall = { x: 0, z: 0 };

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
    this.camera.updateMatrixWorld();
    this.projScreen.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreen);
    let blobN = 0;
    const blob = (x: number, y: number, z: number, r: number): void => {
      if (blobN >= MAX_BLOBS) return;
      const e = 0.6;
      this.nrm.set(zone.heightAt(x - e, z) - zone.heightAt(x + e, z), 2 * e, zone.heightAt(x, z - e) - zone.heightAt(x, z + e)).normalize();
      this.q.setFromUnitVectors(this.up, this.nrm);
      this.blobs.setMatrixAt(blobN++, this.m4.compose(this.v.set(x, y + 0.04, z), this.q, this.s.set(r, 1, r)));
    };
    let wildBlobN = 0;
    const cam = this.camera.position;
    const hideLead = world.mode === 'explore' && !!world.rideSpecies ? world.playerActive() : null;
    const tr = world.trainer;
    const rp = world.rideProfile();
    const act = world.playerActive();
    const tgLook = targetId >= 0 ? world.actors[targetId] : null;
    const isSnowBiome = zone.def.biome === 'snow';
    // 優先度1: 主人公・ライド
    if (tr) {
      const ti = world.actors.length;
      const tpx = prev[ti * 2], tpz = prev[ti * 2 + 1];
      let tx = tr.x, tz = tr.z;
      if (Math.abs(tpx - tx) + Math.abs(tpz - tz) < 3) { tx = tpx + (tx - tpx) * alpha; tz = tpz + (tz - tpz) * alpha; }
      const gY = zone.heightAt(tx, tz);
      blob(tx, Math.max(gY, tr.onWater ? zone.sea : gY), tz, world.rideSpecies ? Math.max(0.45, 1.15 - Math.min(0.65, tr.alt * 0.04)) : 0.45);
    }
    for (const a of world.actors) {
      const shown = a.onField && !(hideLead && a === hideLead && a.species.id === world.rideSpecies);
      const existing = this.views.get(a.id);
      if (!shown) { if (existing) existing.group.visible = false; continue; }
      let x = a.x, z = a.z;
      const px = prev[a.id * 2], pz = prev[a.id * 2 + 1];
      if (Math.abs(px - x) + Math.abs(pz - z) < 3) { x = px + (x - px) * alpha; z = pz + (z - pz) * alpha; }
      if (Math.abs(x - cam.x) + Math.abs(z - cam.z) > 190) { if (existing) existing.group.visible = false; continue; }
      if (existing && this.speciesOf.get(a.id) !== a.species.id) { this.scene.remove(existing.group); existing.dispose(); this.views.delete(a.id); }
      const v = this.view(a);
      v.group.visible = true;
      const distSq = (x - cam.x) * (x - cam.x) + (z - cam.z) * (z - cam.z);
      const lodTh = v.wasFar ? LOD_NEAR : LOD_FAR;
      v.wasFar = distSq > lodTh * lodTh;
      v.setFar(v.wasFar);
      const y = zone.heightAt(x, z);
      v.place(x, y, z, a.fx, a.fz, dt, a.boss);
      const isIdleWild = a.side !== 0 && !world.isEngaged(a) && a.state !== 'faint';
      let skipAnim = false;
      let animDt = dt;
      if (isIdleWild && distSq > 144) {
        this.tmpSphere.center.set(x, y + (v.height + v.hover) * 0.5, z);
        this.tmpSphere.radius = Math.max(1.5, a.radius * 2.2);
        if (!this.frustum.intersectsSphere(this.tmpSphere)) {
          skipAnim = true;
        } else if (distSq > 784) {
          const acc = (this.animAcc.get(a.id) ?? 0) + dt;
          const step = distSq > 3600 ? 0.066 : 0.033;
          if (acc < step) { this.animAcc.set(a.id, acc); skipAnim = true; }
          else { this.animAcc.set(a.id, 0); animDt = acc; }
        }
      }
      if (!skipAnim) {
        let lookTarget: { x: number; y: number; z: number } | null = null;
        if (a.side === 0 && tgLook && tgLook.onField) {
          lookTarget = { x: tgLook.x, y: zone.heightAt(tgLook.x, tgLook.z) + 1.0, z: tgLook.z };
        } else if (a.side !== 0 && world.isEngaged(a) && act && act.onField) {
          lookTarget = { x: act.x, y: zone.heightAt(act.x, act.z) + 0.9, z: act.z };
        } else if (a.side !== 0 && tr && (a.x - tr.x) * (a.x - tr.x) + (a.z - tr.z) * (a.z - tr.z) < 81) {
          lookTarget = { x: tr.x, y: zone.heightAt(tr.x, tr.z) + tr.alt + 1.2, z: tr.z };
        }
        v.animate(a, time, animDt, { night: this.env.night, lookAt: lookTarget });
      }
      if (v.justStepped && distSq < 484) {
        const dist = Math.sqrt(distSq);
        const heavy = a.boss ? 1.0 : a.species.size === 'XL' ? 0.85 : a.species.size === 'L' ? 0.58 : a.species.size === 'M' ? 0.3 : 0.14;
        const dustN = a.boss || a.species.size === 'XL' ? 3 : a.species.size === 'L' ? 2 : 1;
        for (let k = 0; k < dustN; k++) {
          this.particles.spawn({
            shape: 2,
            x: x + (Math.random() - 0.5) * a.radius * 1.2,
            y: y + 0.14,
            z: z + (Math.random() - 0.5) * a.radius * 1.2,
            vx: (Math.random() - 0.5) * 1.1,
            vy: 0.45 + Math.random() * 0.45,
            vz: (Math.random() - 0.5) * 1.1,
            life: 0.42,
            size: (a.boss ? 0.62 : 0.36) * (0.7 + heavy * 0.55),
            r: isSnowBiome ? 0.92 : 0.84,
            g: isSnowBiome ? 0.96 : 0.78,
            b: isSnowBiome ? 1 : 0.66,
            grow: 1.7,
          });
        }
        if (heavy >= 0.58) {
          this.shake = Math.max(this.shake, heavy * 0.048 * Math.max(0.2, 1 - dist / 22));
          this.onFootstep?.(heavy, dist, zone.surfaceAt(x, z));
        }
      }
      if (a.state !== 'faint') {
        // 優先度2: 相棒・アシスト味方
        if (a.side === 0) blob(x, y, z, a.radius * 1.15);
        else if (distSq <= 8100 && wildBlobN < MAX_BLOBS) {
          const o = wildBlobN++ * 4;
          this.wildBlobBuf[o] = x;
          this.wildBlobBuf[o + 1] = y;
          this.wildBlobBuf[o + 2] = z;
          this.wildBlobBuf[o + 3] = a.radius * 1.15;
        }
      }
      if (a.state === 'attack' && a.attack) this.telegraph(a);
    }

    // ── 設置トラップ＆フィールド陣地の地面デカール描画 ──
    const HZ_COL: Record<string, number> = { poison: 0xa855f7, rock: 0xd99b52, ice: 0x70e0ff, web: 0xd6d8e0 };
    for (const h of world.hazards) {
      this.decal(0, h.x, h.z, 0, 1, h.radius, h.radius, 0.35 + 0.15 * Math.sin(time * 3.5), 0, this.col.set(HZ_COL[h.kind] ?? 0xffffff), 0.55);
    }
    const FZ_COL: Record<string, number> = { electric: 0xffe048, grass: 0x52e878, mist: 0xffa8e8, psychic: 0xb068ff };
    for (const fz of world.fieldZones) {
      this.decal(0, fz.x, fz.z, 0, 1, fz.radius, fz.radius, 0.25 + 0.08 * Math.sin(time * 2.0), 0, this.col.set(FZ_COL[fz.kind] ?? 0xffffff), 0.35);
    }

    // ── 人 & ライドモンスター ──
    if (tr) {
      const ti = world.actors.length;
      const px = prev[ti * 2], pz = prev[ti * 2 + 1];
      let x = tr.x, z = tr.z;
      if (Math.abs(px - x) + Math.abs(pz - z) < 3) { x = px + (x - px) * alpha; z = pz + (z - pz) * alpha; }
      const groundY = zone.heightAt(x, z);
      const baseY = tr.onWater ? Math.max(groundY, zone.sea - 0.04) : groundY;
      const y = baseY + tr.alt;

      if (world.rideSpecies && rp) {
        if (this.rideSpeciesId !== world.rideSpecies || !this.rideView) {
          if (this.rideView) this.scene.remove(this.rideView.group);
          this.rideView = ModelView.forSpecies(SPECIES[world.rideSpecies]);
          this.scene.add(this.rideView.group);
          this.rideSpeciesId = world.rideSpecies;
        }
        this.rideView.group.visible = true;
        this.rideView.place(x, y, z, tr.fx, tr.fz, dt);
        this.rideView.animateRide(tr.moving, tr.alt, tr.vy, tr.gliding, tr.flying, tr.onWater, tr.bank, time, dt);
        const airborne = tr.flying || tr.gliding || tr.alt > 0.35;
        const mountT = this.rideView.getSeatWorldTransform(rp.seatY, rp.seatZ, this.tmpSeat);
        this.trainerView.placeLocked(this.tmpSeat, mountT.yaw);
        this.trainerView.animateHuman(tr.moving, time, dt, {
          bank: tr.bank, airborne, rideKind: rp.kind,
          mountPitch: mountT.pitch, mountRoll: mountT.roll, locked: true,
        });
        // 水面波紋リング
        if (tr.onWater && tr.moving > 0.08) {
          this.rippleAcc += dt;
          if (this.rippleAcc >= 0.28) {
            this.rippleAcc = 0;
            this.vfx.onWaterRipple(x, zone.sea, z, 1.0);
          }
        }
        // ライド走行・水上・滑空/飛行の 連続パーティクル
        this.rideFxAcc += dt * (tr.moving > 0.1 || airborne ? 26 : 4);
        while (this.rideFxAcc >= 1) {
          this.rideFxAcc -= 1;
          if (tr.onWater && tr.moving > 0.08) {
            const side = (Math.random() - 0.5) * 1.1;
            this.particles.spawn({
              shape: 0, x: x - tr.fx * 0.6 - tr.fz * side, y: zone.sea + 0.15, z: z - tr.fz * 0.6 + tr.fx * side,
              vx: -tr.fx * 1.6 + (Math.random() - 0.5) * 1.2, vy: 1.6 + Math.random() * 1.1, vz: -tr.fz * 1.6 + (Math.random() - 0.5) * 1.2,
              life: 0.45, size: 0.28, r: 0.78, g: 0.95, b: 1, gravity: 7.5, grow: 0.4,
            });
          } else if (airborne) {
            const side = (Math.random() - 0.5) * 1.6;
            this.particles.spawn({
              shape: 1, x: x - tr.fx * 0.8 - tr.fz * side, y: y + 0.6 + (Math.random() - 0.5) * 0.4, z: z - tr.fz * 0.8 + tr.fx * side,
              vx: -tr.fx * 2.2, vy: -0.2, vz: -tr.fz * 2.2,
              life: 0.5, size: 0.26, r: 0.84, g: 0.96, b: 1, grow: 0.3,
            });
          } else if (tr.moving > 0.25) {
            this.particles.spawn({
              shape: 2, x: x - tr.fx * 0.5 + (Math.random() - 0.5) * 0.5, y: groundY + 0.18, z: z - tr.fz * 0.5 + (Math.random() - 0.5) * 0.5,
              vx: -tr.fx * 1.2 + (Math.random() - 0.5) * 0.7, vy: 0.6 + Math.random() * 0.5, vz: -tr.fz * 1.2 + (Math.random() - 0.5) * 0.7,
              life: 0.42, size: 0.42, r: isSnowBiome ? 0.92 : 0.86, g: isSnowBiome ? 0.96 : 0.8, b: isSnowBiome ? 1 : 0.68, grow: 1.9,
            });
          }
        }
      } else {
        if (this.rideView) this.rideView.group.visible = false;
        this.trainerView.place(x, y, z, tr.fx, tr.fz, dt);
        this.trainerView.animateHuman(tr.moving, time, dt, { crouching: tr.crouching });
      }
    }
    // 優先度3: 近くのNPC
    zone.people.forEach((p, i) => {
      const v = this.peopleViews[i];
      if (!v) return;
      const far = Math.abs(p.x - cam.x) + Math.abs(p.z - cam.z) > 150;
      v.group.visible = !far;
      if (far) return;
      // 近くに 来たら、こちらを 向く
      const a = (p.face * Math.PI) / 180;
      let fx = Math.sin(a), fz = Math.cos(a);
      if (tr && (tr.x - p.x) * (tr.x - p.x) + (tr.z - p.z) * (tr.z - p.z) < 49) { fx = tr.x - p.x; fz = tr.z - p.z; }
      const pDistSq = (p.x - cam.x) * (p.x - cam.x) + (p.z - cam.z) * (p.z - cam.z);
      const pLodTh = v.wasFar ? LOD_NEAR : LOD_FAR;
      v.wasFar = pDistSq > pLodTh * pLodTh;
      v.setFar(v.wasFar);
      v.place(p.x, p.y, p.z, fx, fz, dt * 0.35);
      v.animateHuman(0, time + i * 1.7, dt);
      blob(p.x, p.y, p.z, 0.45);
    });
    // 優先度4: 90m以内の野生モンスター（ゼロアロケーションバッファ）
    for (let i = 0; i < wildBlobN; i++) {
      const o = i * 4;
      blob(this.wildBlobBuf[o], this.wildBlobBuf[o + 1], this.wildBlobBuf[o + 2], this.wildBlobBuf[o + 3]);
    }
    // 放牧牧場モンスターのゆるやかなお散歩モーション
    for (const rv of this.ranchViews) {
      const ang = time * 0.25 + rv.phase;
      const rx = rv.x + Math.cos(ang) * 1.4;
      const rz = rv.z + Math.sin(ang) * 1.4;
      const ry = zone.heightAt(rx, rz);
      rv.view.place(rx, ry, rz, -Math.sin(ang), Math.cos(ang), dt);
      rv.view.body.position.y = Math.abs(Math.sin(time * 2.2 + rv.phase)) * 0.06;
      rv.view.stepMixerOnly?.(dt);
      blob(rx, ry, rz, 0.55);
    }
    this.blobs.count = blobN;

    // ── カプセル ──
    this.balls.forEach((m, i) => {
      const b = world.balls[i];
      if (!b) { m.visible = false; return; }
      m.visible = true;
      const t = world.actors[b.target];
      if (b.phase === 'fly') {
        const k = Math.min(1, (b.t + alpha) / b.dur);
        const x = b.sx + (t.x - b.sx) * k, z = b.sz + (t.z - b.sz) * k;
        m.position.set(x, zone.heightAt(x, z) + 1.1 + Math.sin(k * Math.PI) * 2.4 - k * 0.5, z);
        m.rotation.set(time * 14, time * 5, 0);
      } else {
        // 地面で ゆれる（ゆれと ゆれの あいだは 止まる）
        const k = b.t / 34;
        const wob = k < 0.6 ? Math.sin(k * Math.PI * 5) * 0.42 * (1 - k / 0.6) : 0;
        m.position.set(b.x, zone.heightAt(b.x, b.z) + 0.3 + (b.shakes === 0 && b.t < 10 ? (1 - b.t / 10) * 0.5 : 0), b.z);
        m.rotation.set(0, this.yaw + Math.PI, wob);
      }
      this.lastBall.x = b.x; this.lastBall.z = b.z;
    });

    // ── 出入口と、話しかけられる 相手の しるし ──
    zone.exits.forEach((e, i) => {
      this.decal(0, e.x, e.z, 0, 1, e.r * 0.8, e.r * 0.8, 0.5 + 0.5 * Math.sin(time * 2.2), 0, this.col.set(0x9fe8ff), 0.55);
      const a = this.exitArrows[i];
      if (a) { a.position.y = zone.heightAt(e.x, e.z) + 2.5 + Math.sin(time * 3) * 0.18; a.rotation.y = time * 2; }
    });
    if (this.hintAt) {
      this.hint.visible = true;
      this.hint.position.set(this.hintAt.x, this.hintAt.y + 0.3 + Math.sin(time * 4) * 0.07, this.hintAt.z);
      this.hint.rotation.y = time * 3;
    } else this.hint.visible = false;
    this.blobs.instanceMatrix.needsUpdate = true;

    // ── 弾 ──
    const has3dShots = this.vfx.syncShots(world.shots, alpha, time, (x, z) => zone.heightAt(x, z));
    let sn = 0;
    for (const s of world.shots) {
      if (sn >= MAX_SHOTS) break;
      const x = s.x + s.dx * (s.speed / 60) * alpha, z = s.z + s.dz * (s.speed / 60) * alpha;
      const sy = zone.heightAt(x, z) + 0.75;
      typeTrail(s.inst.move.type, x, sy, z, s.radius, dt);
      if (!has3dShots) {
        // 3D エフェクト未読込時の 予備表現
        const r = s.radius * 0.72 * (1 + 0.12 * Math.sin(time * 30 + sn));
        this.shots.setMatrixAt(sn, this.m4.compose(this.v.set(x, sy, z), this.q.identity(), this.s.set(r, r, r)));
        this.shots.setColorAt(sn, this.col.copy(this.typeColor.get(s.inst.move.type)!).lerp(this.white, 0.6));
        sn++;
      }
    }
    this.shots.count = sn;
    if (sn > 0) {
      this.shots.instanceMatrix.needsUpdate = true;
      if (this.shots.instanceColor) this.shots.instanceColor.needsUpdate = true;
    }

    // ── 光と 波・地面の 傷痕・動的戦闘ライト ──
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.t += dt;
      if (f.t >= f.dur) { this.flashes.splice(i, 1); continue; }
      this.decal(3, f.x, f.z, 0, 1, f.r, f.r, f.t / f.dur, 0, f.color, 1.6);
    }
    for (let i = this.scars.length - 1; i >= 0; i--) {
      const sc = this.scars[i];
      sc.t += dt;
      if (sc.t >= sc.dur) { this.scars.splice(i, 1); continue; }
      this.decal(4, sc.x, sc.z, 0, 1, sc.r, sc.r, sc.t / sc.dur, 0, sc.color, 0.72);
    }
    if (this.fxLightT < this.fxLightDur) {
      this.fxLightT += dt;
      const k = Math.min(1, this.fxLightT / this.fxLightDur);
      this.fxLight.intensity = this.fxLightPeak * (1 - k) * (1 - k);
    } else if (this.fxLight.intensity !== 0) {
      this.fxLight.intensity = 0;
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
    // たき火の 明かり（夜ほど 強い）
    this.campLight.intensity = this.campfire.visible ? (6 + this.env.night * 26) * fl : 0;

    // ── 狙いの しるし（頭上コーン ＋ 足もとの回転ロックオンリング） ──
    const tg = tgLook;
    if (tg && tg.onField && world.mode === 'battle') {
      const v = this.views.get(tg.id);
      const tgy = zone.heightAt(tg.x, tg.z);
      this.marker.visible = true;
      this.marker.position.set(tg.x, tgy + (v ? v.height + v.hover : 1) + 0.75 + Math.sin(time * 5) * 0.08, tg.z);
      this.marker.rotation.y = time * 2.5;
      const rs = Math.max(0.85, tg.radius * 1.15) * (1 + Math.sin(time * 6) * 0.06);
      this.targetRing.visible = true;
      this.targetRing.position.set(tg.x, tgy + 0.09, tg.z);
      this.targetRing.scale.set(rs, 1, rs);
      this.targetRing.rotation.y = -time * 1.8;
    } else {
      this.marker.visible = false;
      this.targetRing.visible = false;
    }

    // ── 状態異常 3D エフェクト（やけど火の粉・どく泡・まひ火花・こおり結晶・ねむり泡・こんらん星） ──
    this.statusFxAcc += dt * 10;
    if (this.statusFxAcc >= 1) {
      this.statusFxAcc -= 1;
      for (const a of world.actors) {
        if (!a.onField || (!a.status && !a.nightSleeping) || a.state === 'faint') continue;
        const dx = a.x - this.focus.x, dz = a.z - this.focus.z;
        if (dx * dx + dz * dz > 1600) continue;
        const ay = zone.heightAt(a.x, a.z) + 0.45 + Math.random() * 0.9;
        const ang = Math.random() * Math.PI * 2;
        const rad = a.radius * 0.65;
        if (a.status === 'brn') {
          this.particles.spawn({
            shape: 0, x: a.x + Math.cos(ang) * rad, y: ay, z: a.z + Math.sin(ang) * rad,
            vx: (Math.random() - 0.5) * 0.6, vy: 1.5 + Math.random() * 0.9, vz: (Math.random() - 0.5) * 0.6,
            life: 0.45, size: 0.24, r: 1, g: 0.36, b: 0.08,
          });
        } else if (a.status === 'psn') {
          this.particles.spawn({
            shape: 0, x: a.x + Math.cos(ang) * rad, y: ay, z: a.z + Math.sin(ang) * rad,
            vx: (Math.random() - 0.5) * 0.4, vy: 0.8 + Math.random() * 0.6, vz: (Math.random() - 0.5) * 0.4,
            life: 0.6, size: 0.26, r: 0.72, g: 0.22, b: 0.95, sway: 0.6,
          });
        } else if (a.status === 'par') {
          this.particles.spawn({
            shape: 1, x: a.x + Math.cos(ang) * rad, y: ay, z: a.z + Math.sin(ang) * rad,
            vx: (Math.random() - 0.5) * 2.2, vy: (Math.random() - 0.5) * 1.6, vz: (Math.random() - 0.5) * 2.2,
            life: 0.22, size: 0.28, r: 1, g: 0.92, b: 0.18, spin: 8,
          });
        } else if (a.status === 'frz') {
          this.particles.spawn({
            shape: 1, x: a.x + Math.cos(ang) * rad, y: ay, z: a.z + Math.sin(ang) * rad,
            vx: (Math.random() - 0.5) * 0.35, vy: 0.35 + Math.random() * 0.45, vz: (Math.random() - 0.5) * 0.35,
            life: 0.55, size: 0.25, r: 0.62, g: 0.92, b: 1, spin: 3.2,
          });
        } else if (a.status === 'slp') {
          if (Math.random() < 0.55) {
            this.particles.spawn({
              shape: 0, x: a.x + Math.cos(ang) * (rad * 0.5), y: ay + 0.55, z: a.z + Math.sin(ang) * (rad * 0.5),
              vx: 0.18, vy: 0.85 + Math.random() * 0.35, vz: (Math.random() - 0.5) * 0.2,
              life: 0.95, size: 0.24, r: 0.78, g: 0.72, b: 1, sway: 0.7,
            });
          }
        } else if (a.status === 'cnf') {
          const orbit = time * 5.2 + a.id;
          this.particles.spawn({
            shape: 1, x: a.x + Math.cos(orbit) * (rad * 0.75), y: ay + 0.75, z: a.z + Math.sin(orbit) * (rad * 0.75),
            vx: -Math.sin(orbit) * 0.8, vy: 0.25, vz: Math.cos(orbit) * 0.8,
            life: 0.32, size: 0.22, r: 1, g: 0.94, b: 0.36, spin: 6,
          });
        } else if (a.nightSleeping && Math.random() < 0.28) {
          this.particles.spawn({
            shape: 0, x: a.x, y: ay + 0.5, z: a.z,
            vx: 0.12, vy: 0.65, vz: 0.08,
            life: 1.05, size: 0.2, r: 0.76, g: 0.82, b: 1, sway: 0.5,
          });
        }
      }
    }

    // ── カメラ ──
    this.dragIdle += dt;
    if (this.dragIdle > 0.02 && (Math.abs(this.camYawVel) > 0.002 || Math.abs(this.camPitchVel) > 0.002)) {
      this.yaw += this.camYawVel * dt;
      this.pitch = Math.max(0.1, Math.min(1.12, this.pitch + this.camPitchVel * dt));
      const damp = Math.exp(-8.5 * dt);
      this.camYawVel *= damp;
      this.camPitchVel *= damp;
    }
    if (this.specialZoomT > 0) this.specialZoomT = Math.max(0, this.specialZoomT - dt);
    const specialFrac = this.specialZoomT > 0 ? 1 - this.specialZoomT / this.specialZoomDur : 0;
    const battle = world.mode === 'battle' && act && act.onField;
    let fx: number, fz: number, wantDist: number, wantY = 0;
    let wantShoulder = 0;
    let lookYOffset = 1.3;
    if (this.cinematicCam) {
      fx = this.cinematicCam.x; fz = this.cinematicCam.z; wantY = this.cinematicCam.y;
      wantDist = this.cinematicCam.dist;
      this.yaw = this.cinematicCam.yaw;
      this.pitch = this.cinematicCam.pitch;
      lookYOffset = 1.3;
    } else if (this.photoCam && (tr || (act && act.onField))) {
      const leadView = act && act.onField ? this.views.get(act.id) : undefined;
      if (leadView && act && act.onField) {
        fx = leadView.group.position.x; fz = leadView.group.position.z;
        wantY = zone.heightAt(fx, fz) + this.photoCam.offsetY;
      } else {
        fx = this.trainerView.group.position.x; fz = this.trainerView.group.position.z;
        wantY = zone.heightAt(fx, fz) + (tr?.alt ?? 0) + this.photoCam.offsetY;
      }
      wantDist = this.photoCam.dist;
      this.yaw = this.photoCam.yaw;
      this.pitch = this.photoCam.pitch;
      lookYOffset = 0.6;
    } else if (battle) {
      const v = this.views.get(act.id);
      fx = v ? v.group.position.x : act.x; fz = v ? v.group.position.z : act.z;
      wantY = zone.heightAt(fx, fz);
      if (tg && tg.onField) {
        const dx = tg.x - fx, dz = tg.z - fz, d = Math.hypot(dx, dz);
        const k = Math.min(this.opts.battleCam === 'close' ? 0.38 : 0.32, 4.2 / Math.max(d, 0.01));
        fx += dx * k; fz += dz * k;
        wantY = zone.heightAt(fx, fz);
        const bp = computeBattleCamera(this.opts.battleCam, d, tg.species.size, tg.boss, specialFrac);
        wantDist = bp.dist;
        wantShoulder = bp.shoulder;
        lookYOffset = bp.lookYOffset;
        if (this.opts.camAssist && this.dragIdle > 1.2 && d > 1.2) {
          let diff = Math.atan2(dx, dz) - this.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const dead = this.opts.battleCam === 'close' ? 0.45 : 0.6;
          if (Math.abs(diff) > dead) this.yaw += Math.sign(diff) * Math.min(Math.abs(diff) - dead, 1.8) * dt * 1.6;
          this.pitch += (bp.wantPitch - this.pitch) * Math.min(1, dt * 1.5);
        }
      } else {
        const bp = computeBattleCamera(this.opts.battleCam, 4, 'M', false, specialFrac);
        wantDist = bp.dist;
        lookYOffset = bp.lookYOffset;
      }
    } else if (tr) {
      fx = this.trainerView.group.position.x; fz = this.trainerView.group.position.z;
      const baseY = tr.onWater ? Math.max(zone.heightAt(fx, fz), zone.sea) : zone.heightAt(fx, fz);
      wantY = baseY + tr.alt + (rp ? rp.seatY * 0.45 : 0);
      const zoomMul = this.opts.exploreZoom === 'near' ? 0.78 : this.opts.exploreZoom === 'far' ? 1.28 : 1.0;
      wantDist = (rp ? (tr.flying || tr.gliding ? 11.4 + Math.min(3.5, tr.alt * 0.2) : tr.onWater ? 9.5 : 8.8) : 7.5) * zoomMul;
      if (this.opts.camAssist && this.dragIdle > 1.6 && tr.moving > 0.25) {
        let diff = Math.atan2(tr.fx, tr.fz) - this.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) > 0.12) {
          this.yaw += Math.sign(diff) * Math.min(Math.abs(diff) - 0.12, 1.4) * dt * 1.15;
        }
      }
    } else { fx = 0; fz = 0; wantY = 0; wantDist = 14; }

    // 上昇気流リング＆採集ノード＆属性ギミックのアニメーション
    for (const tg of this.thermalGroups) {
      const hSpan = Math.min(12, tg.boostAlt * 0.65);
      tg.rings.forEach((ring, i) => {
        const phase = ((time * 0.55 + i / 3) % 1);
        ring.position.y = 0.7 + phase * hSpan;
        ring.rotation.z = time * (1.8 + i * 0.5);
        const s = 0.85 + Math.sin(phase * Math.PI) * 0.25;
        ring.scale.set(s, s, 1);
        (ring.material as THREE.MeshBasicMaterial).opacity = Math.sin(phase * Math.PI) * 0.85;
      });
    }
    for (let i = 0; i < this.gatherMeshes.length; i++) {
      const gm = this.gatherMeshes[i];
      if (!gm.mesh.visible) continue;
      gm.mesh.rotation.y = time * 2.2 + i;
      gm.mesh.position.y = gm.baseY + Math.sin(time * 3.1 + i * 1.3) * 0.18;
    }
    for (let i = 0; i < this.gimmickMeshes.length; i++) {
      const gm = this.gimmickMeshes[i];
      if (!gm.group.visible) continue;
      gm.group.children[0].rotation.y = time * 0.5 + i;
      gm.group.children[1].rotation.z = time * 1.4 + i;
    }
    // 色違いモンスター周囲の黄金キラキラパーティクル
    this.shinyAcc += dt * 9;
    if (this.shinyAcc >= 1) {
      this.shinyAcc -= 1;
      for (const a of world.actors) {
        if (!a.onField || !a.shiny || a.state === 'faint') continue;
        const dx = a.x - this.focus.x, dz = a.z - this.focus.z;
        if (dx * dx + dz * dz > 1600) continue;
        const ang = Math.random() * Math.PI * 2;
        const rad = 0.55 + Math.random() * 0.55;
        this.particles.spawn({
          shape: 1,
          x: a.x + Math.cos(ang) * rad,
          y: zone.heightAt(a.x, a.z) + 0.5 + Math.random() * 1.1,
          z: a.z + Math.sin(ang) * rad,
          vx: (Math.random() - 0.5) * 0.4, vy: 0.9 + Math.random() * 0.6, vz: (Math.random() - 0.5) * 0.4,
          life: 0.9, size: 0.26, r: 1, g: 0.92, b: 0.42, spin: 4.5,
        });
      }
    }

    const k = Math.min(1, dt * 9);
    this.focus.x += (fx - this.focus.x) * k; this.focus.z += (fz - this.focus.z) * k;
    this.focus.y += (wantY - this.focus.y) * Math.min(1, dt * 6);
    this.dist += (wantDist - this.dist) * Math.min(1, dt * (this.specialZoomT > 0 ? 7.5 : 3.6));
    this.shoulderSmooth += (wantShoulder - this.shoulderSmooth) * Math.min(1, dt * 5);

    const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw);
    const rx = -cosY, rz = sinY;
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const fyLook = this.focus.y + lookYOffset;
    const dirX = -sinY * cp, dirY = sp, dirZ = -cosY * cp;
    let hitDist = this.dist;
    const buildings = zone.buildings ?? [];
    for (let i = 1; i <= 6; i++) {
      const f = i / 6;
      const d = this.dist * f;
      const sx = this.focus.x + dirX * d + rx * this.shoulderSmooth * f;
      const sz = this.focus.z + dirZ * d + rz * this.shoulderSmooth * f;
      const sy = fyLook + dirY * d;
      const gh = Math.max(zone.heightAt(sx, sz) + 0.5, zone.sea + 0.45);
      if (sy < gh) { hitDist = Math.min(hitDist, Math.max(2.2, d - 0.55)); break; }
      let hitB = false;
      for (let bi = 0; bi < buildings.length; bi++) {
        const b = buildings[bi];
        if (Math.abs(sx - b.x) < b.hw + 0.45 && Math.abs(sz - b.z) < b.hd + 0.45 && sy < zone.heightAt(b.x, b.z) + b.h + 0.5) {
          hitDist = Math.min(hitDist, Math.max(2.2, d - 0.6));
          hitB = true;
          break;
        }
      }
      if (hitB) break;
    }
    this.armDist = computeSpringArmDist(this.dist, hitDist, this.armDist, dt);
    const effDist = this.armDist;
    let cx = this.focus.x + dirX * effDist + rx * this.shoulderSmooth;
    let cz = this.focus.z + dirZ * effDist + rz * this.shoulderSmooth;
    let cy = fyLook + dirY * effDist;
    // カメラアーム途中の丘・崖で視界が隠れないよう 4 点サンプリングで滑らかに持ち上げる
    let minCamY = Math.max(zone.heightAt(cx, cz) + 0.85, zone.sea + 0.75);
    for (let i = 1; i <= 3; i++) {
      const f = i * 0.25;
      const sx = this.focus.x + (cx - this.focus.x) * f;
      const sz = this.focus.z + (cz - this.focus.z) * f;
      const gh = Math.max(zone.heightAt(sx, sz) + 0.55, zone.sea + 0.55);
      const requiredCy = fyLook + (gh - fyLook) / f;
      if (requiredCy > minCamY) minCamY = Math.min(requiredCy, fyLook + effDist * 1.15);
    }
    cy = Math.max(cy, minCamY);
    if (zone.def.biome === 'sea_cave') cy = Math.min(cy, 34);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 1.25);
      cx += Math.sin(time * 71) * this.shake * 0.5; cy += Math.sin(time * 93) * this.shake * 0.5; cz += Math.cos(time * 83) * this.shake * 0.5;
    }

    // 速度・ライド・回避に応じたダイナミック FOV
    const wantSpeedFov = tr && !battle && rp
      ? (tr.flying || tr.gliding ? 4.8 * Math.min(1, tr.moving) : 3.2 * Math.min(1, tr.moving))
      : battle && act && act.state === 'dodge' ? 3.5 : 0;
    this.speedFov += (wantSpeedFov - this.speedFov) * Math.min(1, dt * 6);
    if (Math.abs(this.fovKick) > 0.05) {
      this.fovKick += (0 - this.fovKick) * Math.min(1, dt * 9);
    } else {
      this.fovKick = 0;
    }
    const wantFov = this.baseFov + this.fovKick + this.speedFov;
    if (Math.abs(this.camera.fov - wantFov) > 0.04) {
      this.camera.fov = wantFov;
      this.camera.updateProjectionMatrix();
    }
    cam.set(cx, cy, cz);
    this.camera.lookAt(this.focus.x + rx * this.shoulderSmooth * 0.45, this.focus.y + lookYOffset, this.focus.z + rz * this.shoulderSmooth * 0.45);

    const activeWeather = world.currentWeather() ?? zone.def.weather;
    if (activeWeather !== this.lastWeather) {
      this.lastWeather = activeWeather ?? '';
      this.env.setAtmosphere(zone.def.biome, activeWeather);
    }
    this.emitWeather(dt, this.focus, activeWeather);
    this.env.update(dt, this.focus.x, this.focus.y, this.focus.z, zone.def.kind === 'town' ? 200 : 250);
    const pusher = battle ? act : tr;
    this.terrain?.update(this.focus.x, this.focus.z, time, this.env, pusher ? pusher.x : -999, pusher ? pusher.z : -999);
    if (this.grassWave.t < this.grassWave.dur) {
      this.grassWave.t += dt;
      const gk = Math.min(1, this.grassWave.t / this.grassWave.dur);
      this.terrain?.setGrassWave?.(this.grassWave.x, this.grassWave.z, gk * this.grassWave.maxR, (1 - gk) * this.grassWave.strength);
    } else if (this.grassWave.strength > 0) {
      this.grassWave.strength = 0;
      this.terrain?.setGrassWave?.(0, 0, 0, 0);
    }
    setFxFrame(time, this.camera, this.particles);
    this.particles.update(dt, time, this.renderer.domElement.height, this.camera.fov);
    this.vfx.update(dt, this.camera);
    this.renderer.render(this.scene, this.camera);
  }

  /** バイオーム・天候の 環境パーティクル（雪・火の粉・砂嵐・桜＆星風・雨・海底泡・霧蛍・星塵） */
  private emitWeather(dt: number, center: THREE.Vector3, weather?: string): void {
    const b = this.zone.def.biome;
    const w = weather ?? this.zone.def.weather;
    const rate = w === 'snow' || b === 'snow' ? 24
      : b === 'volcano' ? 16
      : b === 'sea_cave' ? 18
      : b === 'mist' ? 14
      : b === 'ruins' || b === 'sky_spire' ? 14
      : w === 'sandstorm' ? 18
      : w === 'wind' || b === 'sanctum' ? 14
      : w === 'rain' ? 32 : 0;
    if (rate <= 0) return;
    this.weatherAcc += dt * rate;
    const spread = 24;
    while (this.weatherAcc >= 1) {
      this.weatherAcc -= 1;
      const x = center.x + (Math.random() - 0.5) * spread * 2;
      const z = center.z + (Math.random() - 0.5) * spread * 2;
      if (w === 'snow' || b === 'snow') {
        this.particles.spawn({
          shape: 0, x, y: center.y + 8 + Math.random() * 8, z,
          vx: -1.1 + Math.random() * 0.6, vy: -2.2 - Math.random() * 1.1, vz: 0.4,
          life: 4.5, size: 0.24 + Math.random() * 0.14, r: 0.92, g: 0.96, b: 1, sway: 0.9,
        });
      } else if (b === 'volcano') {
        this.particles.spawn({
          shape: 0, x, y: center.y + Math.random() * 2.5, z,
          vx: (Math.random() - 0.5) * 1.2, vy: 1.4 + Math.random() * 1.4, vz: (Math.random() - 0.5) * 1.2,
          life: 3.2, size: 0.2 + Math.random() * 0.14, r: 1, g: 0.48, b: 0.14, sway: 0.7,
        });
      } else if (b === 'sea_cave') {
        // 海底洞窟では雨ではなく、浮かび上がる発光バブル＆シアン結晶胞子
        const spore = Math.random() < 0.35;
        this.particles.spawn({
          shape: spore ? 1 : 0, x, y: center.y - 1 + Math.random() * 5, z,
          vx: (Math.random() - 0.5) * 0.45, vy: 0.95 + Math.random() * 0.85, vz: (Math.random() - 0.5) * 0.45,
          life: 4.0, size: spore ? 0.22 : 0.18 + Math.random() * 0.16,
          r: spore ? 0.6 : 0.36, g: spore ? 1 : 0.92, b: 1, sway: 1.2,
        });
      } else if (b === 'mist') {
        const firefly = Math.random() < 0.45;
        this.particles.spawn({
          shape: firefly ? 1 : 2, x, y: center.y + 0.8 + Math.random() * 5, z,
          vx: (Math.random() - 0.5) * 0.6, vy: firefly ? 0.25 + Math.random() * 0.3 : 0.12, vz: (Math.random() - 0.5) * 0.6,
          life: firefly ? 3.8 : 4.8, size: firefly ? 0.2 : 1.15,
          r: firefly ? 0.98 : 0.72, g: firefly ? 0.95 : 0.88, b: firefly ? 0.5 : 0.92, sway: 1.1,
        });
      } else if (b === 'ruins' || b === 'sky_spire') {
        const gold = b === 'sky_spire' || Math.random() < 0.4;
        this.particles.spawn({
          shape: 1, x, y: center.y + 1 + Math.random() * 8, z,
          vx: 0.4 + Math.random() * 0.5, vy: 0.45 + Math.random() * 0.55, vz: 0.2,
          life: 4.4, size: 0.22 + Math.random() * 0.12,
          r: gold ? 1 : 0.72, g: gold ? 0.92 : 0.76, b: gold ? 0.58 : 1, spin: 2.1, sway: 0.8,
        });
      } else if (w === 'sandstorm') {
        this.particles.spawn({
          shape: 2, x: x - 10, y: center.y + 1 + Math.random() * 6, z,
          vx: 6.5 + Math.random() * 2.5, vy: -0.25, vz: 1.8,
          life: 2.2, size: 0.75 + Math.random() * 0.5, r: 0.92, g: 0.8, b: 0.54, grow: 1.3,
        });
      } else if (w === 'wind' || b === 'sanctum') {
        const star = Math.random() < 0.35;
        this.particles.spawn({
          shape: star ? 1 : 3, x, y: center.y + 4 + Math.random() * 9, z,
          vx: 1.4 + Math.random() * 0.9, vy: star ? 0.3 : -1.1, vz: 0.6,
          life: 4.2, size: star ? 0.28 : 0.24, r: star ? 0.82 : 1, g: star ? 0.9 : 0.78, b: star ? 1 : 0.9,
          spin: star ? 1.5 : 3.6, sway: 1.1,
        });
      } else if (w === 'rain') {
        this.particles.spawn({
          shape: 0, x, y: center.y + 12 + Math.random() * 6, z,
          vx: -0.6, vy: -14, vz: 0.2,
          life: 1.2, size: 0.14, r: 0.72, g: 0.88, b: 1,
        });
      }
    }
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
