/**
 * モーション同期 3D VFX メッシュ（20 種）＋ 4×4 アニメフリップブック（26 種）の再生管理。
 * iPad / iPhone Safari 向けに すべてプール管理し、毎フレームのメモリ確保を 0 に保つ。
 */
import * as THREE from 'three';
import type { ActionMove } from '../sim/defs';
import type { Shot } from '../sim/state';
import { TYPE_COLORS, type TypeId } from '../sim/types';

const BASE = import.meta.env.BASE_URL;
const MAX_FLIPBOOKS = 32;
const MAX_MESH_FX = 32;
const MAX_3D_SHOTS = 24;

const flipVert = /* glsl */ `
varying vec2 vUv;
void main(){
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const flipFrag = /* glsl */ `
precision mediump float;
uniform sampler2D uTex;
uniform float uFrame;
uniform float uAlpha;
uniform vec3 uTint;
varying vec2 vUv;
void main(){
  float idx = clamp(floor(uFrame), 0.0, 15.0);
  float col = mod(idx, 4.0);
  float row = 3.0 - floor(idx / 4.0);
  vec2 uv = (vUv + vec2(col, row)) * 0.25;
  vec4 c = texture2D(uTex, uv);
  if (c.a < 0.04) discard;
  gl_FragColor = vec4(c.rgb * uTint, c.a * uAlpha);
}`;

interface FlipbookSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  t: number;
  dur: number;
  scale0: number;
  scale1: number;
  rise: number;
  active: boolean;
}

interface MeshFxSlot {
  holder: THREE.Group;
  model: THREE.Object3D | null;
  t: number;
  dur: number;
  sx0: number; sy0: number; sz0: number;
  sx1: number; sy1: number; sz1: number;
  spinY: number;
  spinZ: number;
  rise: number;
  vx: number; vz: number;
  active: boolean;
}

const TYPE_FLIPBOOK: Record<TypeId, string> = {
  fire: 'fx_fire_burst',
  water: 'fx_water_splash',
  grass: 'fx_grass_leaves',
  electric: 'fx_electric_bolt',
  ice: 'fx_ice_shatter',
  poison: 'fx_poison_spore',
  ground: 'fx_earth_quake',
  rock: 'fx_earth_quake',
  flying: 'fx_wind_vortex',
  psychic: 'fx_psychic_rune',
  dragon: 'fx_psychic_rune',
  dark: 'fx_dark_claw',
  ghost: 'fx_dark_claw',
  fairy: 'fx_fairy_petals',
  bug: 'fx_grass_leaves',
  steel: 'fx_slash_cross',
  fighting: 'fx_impact_heavy',
  normal: 'fx_impact_hit',
};

const TYPE_PROJ_MODEL: Record<TypeId, string> = {
  fire: 'fx_proj_fireball',
  water: 'fx_proj_water_orb',
  electric: 'fx_proj_bolt',
  grass: 'fx_proj_leaf_blade',
  bug: 'fx_proj_leaf_blade',
  ice: 'fx_proj_ice_lance',
  steel: 'fx_proj_ice_lance',
  flying: 'fx_proj_ice_lance',
  rock: 'fx_proj_boulder',
  ground: 'fx_proj_boulder',
  fighting: 'fx_proj_boulder',
  normal: 'fx_proj_boulder',
  psychic: 'fx_proj_rune_orb',
  ghost: 'fx_proj_rune_orb',
  dark: 'fx_proj_rune_orb',
  dragon: 'fx_proj_rune_orb',
  fairy: 'fx_proj_rune_orb',
  poison: 'fx_proj_rune_orb',
};

export class VfxManager {
  private group = new THREE.Group();
  private loader = new THREE.TextureLoader();
  private textures = new Map<string, THREE.Texture>();
  private fxModels = new Map<string, THREE.Group>();
  private flipbooks: FlipbookSlot[] = [];
  private meshFx: MeshFxSlot[] = [];
  private shotPool: { group: THREE.Group; modelId: string; obj: THREE.Object3D | null }[] = [];
  private white = new THREE.Color(0xffffff);
  private tmpColor = new THREE.Color();

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    const plane = new THREE.PlaneGeometry(1, 1);
    const dummy = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat);
    dummy.needsUpdate = true;

    for (let i = 0; i < MAX_FLIPBOOKS; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: flipVert,
        fragmentShader: flipFrag,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTex: { value: dummy },
          uFrame: { value: 0 },
          uAlpha: { value: 1 },
          uTint: { value: new THREE.Color(0xffffff) },
        },
      });
      const mesh = new THREE.Mesh(plane, mat);
      mesh.visible = false;
      mesh.renderOrder = 6;
      this.group.add(mesh);
      this.flipbooks.push({ mesh, mat, t: 0, dur: 0.4, scale0: 1, scale1: 1.5, rise: 0, active: false });
    }

    for (let i = 0; i < MAX_MESH_FX; i++) {
      const holder = new THREE.Group();
      holder.visible = false;
      this.group.add(holder);
      this.meshFx.push({
        holder, model: null, t: 0, dur: 0.4,
        sx0: 1, sy0: 1, sz0: 1, sx1: 1, sy1: 1, sz1: 1,
        spinY: 0, spinZ: 0, rise: 0, vx: 0, vz: 0, active: false,
      });
    }

    for (let i = 0; i < MAX_3D_SHOTS; i++) {
      const g = new THREE.Group();
      g.visible = false;
      this.group.add(g);
      this.shotPool.push({ group: g, modelId: '', obj: null });
    }
  }

  registerModel(id: string, root: THREE.Group): void {
    this.fxModels.set(id, root);
  }

  hasModel(id: string): boolean {
    return this.fxModels.has(id);
  }

  cloneModel(id: string): THREE.Group | null {
    const src = this.fxModels.get(id);
    return src ? src.clone(true) : null;
  }

  private getTexture(name: string): THREE.Texture {
    let tex = this.textures.get(name);
    if (!tex) {
      tex = this.loader.load(`${BASE}textures/fx/${name}.png`);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      this.textures.set(name, tex);
    }
    return tex;
  }

  clear(): void {
    for (const f of this.flipbooks) { f.active = false; f.mesh.visible = false; }
    for (const m of this.meshFx) {
      if (m.model) {
        m.model.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh && mesh.material instanceof THREE.MeshBasicMaterial) {
            mesh.material.dispose();
          }
        });
        m.holder.remove(m.model);
        m.model = null;
      }
      m.active = false;
      m.holder.visible = false;
    }
    for (const s of this.shotPool) s.group.visible = false;
  }

  /** 4×4 フリップブックを 1 つ再生する */
  playFlipbook(name: string, x: number, y: number, z: number, scale0: number, scale1 = scale0 * 1.45, dur = 0.44, tint?: number, rise = 0.35, additive = true): void {
    let slot = this.flipbooks.find((f) => !f.active);
    if (!slot) slot = this.flipbooks.reduce((a, b) => (a.t / a.dur > b.t / b.dur ? a : b));
    slot.active = true;
    slot.t = 0;
    slot.dur = dur;
    slot.scale0 = scale0;
    slot.scale1 = scale1;
    slot.rise = rise;
    slot.mesh.position.set(x, y, z);
    slot.mesh.scale.set(scale0, scale0, 1);
    slot.mesh.visible = true;
    slot.mat.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    slot.mat.uniforms.uTex.value = this.getTexture(name);
    slot.mat.uniforms.uFrame.value = 0;
    slot.mat.uniforms.uAlpha.value = 1;
    (slot.mat.uniforms.uTint.value as THREE.Color).copy(tint !== undefined ? this.tmpColor.set(tint) : this.white);
  }

  /** 3D エフェクトメッシュを 1 つ再生する */
  playMesh(id: string, x: number, y: number, z: number, yaw: number, opts: {
    dur?: number; s0?: number | [number, number, number]; s1?: number | [number, number, number];
    spinY?: number; spinZ?: number; rise?: number; vx?: number; vz?: number; tint?: number;
  } = {}): void {
    const src = this.fxModels.get(id);
    if (!src) return;
    let slot = this.meshFx.find((m) => !m.active);
    if (!slot) slot = this.meshFx.reduce((a, b) => (a.t / a.dur > b.t / b.dur ? a : b));
    if (slot.model) {
      slot.model.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh && mesh.material instanceof THREE.MeshBasicMaterial) {
          mesh.material.dispose();
        }
      });
      slot.holder.remove(slot.model);
      slot.model = null;
    }
    const clone = src.clone(true);
    const tintColor = opts.tint !== undefined ? this.tmpColor.set(opts.tint) : null;
    clone.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && mesh.material instanceof THREE.MeshBasicMaterial) {
        const mat = mesh.material.clone();
        if (tintColor) mat.color.lerp(tintColor, 0.45);
        mesh.material = mat;
      }
    });
    slot.model = clone;
    slot.holder.add(clone);
    slot.active = true;
    slot.t = 0;
    slot.dur = opts.dur ?? 0.42;
    const [sx0, sy0, sz0] = Array.isArray(opts.s0) ? opts.s0 : [opts.s0 ?? 1, opts.s0 ?? 1, opts.s0 ?? 1];
    const [sx1, sy1, sz1] = Array.isArray(opts.s1) ? opts.s1 : [opts.s1 ?? sx0 * 1.4, opts.s1 ?? sy0 * 1.4, opts.s1 ?? sz0 * 1.4];
    slot.sx0 = sx0; slot.sy0 = sy0; slot.sz0 = sz0;
    slot.sx1 = sx1; slot.sy1 = sy1; slot.sz1 = sz1;
    slot.spinY = opts.spinY ?? 0;
    slot.spinZ = opts.spinZ ?? 0;
    slot.rise = opts.rise ?? 0;
    slot.vx = opts.vx ?? 0;
    slot.vz = opts.vz ?? 0;
    slot.holder.position.set(x, y, z);
    slot.holder.rotation.set(0, yaw, 0);
    slot.holder.scale.set(sx0, sy0, sz0);
    slot.holder.visible = true;
  }

  /** 溜め・予備動作の チャージオーラ（power >= 55 や長めの発生フレーム用） */
  onCharge(type: TypeId, x: number, y: number, z: number, power: number): void {
    const tint = this.tmpColor.set(TYPE_COLORS[type]).getHex();
    if (power >= 80 && this.fxModels.has('fx_aura_enrage')) {
      this.playMesh('fx_aura_enrage', x, y + 0.08, z, 0, { dur: 0.52, s0: 0.72, s1: 1.55, spinY: 6.5, tint });
    } else {
      this.playMesh('fx_charge_aura', x, y + 0.1, z, 0, { dur: 0.44, s0: 0.75, s1: 1.45, spinY: 5, tint });
    }
    this.playFlipbook('fx_buff_aura', x, y + 0.7, z, 1.3, 2.2, 0.36, tint, 0.45);
  }

  /** 咆哮・遭遇時の 音圧リング */
  onRoar(x: number, y: number, z: number, yaw = 0, tint = 0xffa842): void {
    if (this.fxModels.has('fx_roar_rings')) {
      this.playMesh('fx_roar_rings', x, y + 0.35, z, yaw, { dur: 0.55, s0: 0.65, s1: 2.35, tint });
    } else {
      this.playMesh('fx_shockwave_ring', x, y + 0.3, z, yaw, { dur: 0.48, s0: 0.7, s1: 2.8, tint });
    }
  }

  /** 攻撃開始時のモーション同期 3D + 2D VFX（origin が あれば 口元ソケット座標を 使う） */
  onAttack(
    move: ActionMove, x: number, y: number, z: number, dx: number, dz: number, ax: number, az: number, actorH: number,
    origin?: { x: number; y: number; z: number },
  ): void {
    const yaw = Math.atan2(dx, dz);
    const tint = this.tmpColor.set(TYPE_COLORS[move.type]).getHex();
    const sk = move.shape.kind;
    const ox = origin ? origin.x : x + dx * 0.5;
    const oy = origin ? origin.y : y + actorH * 0.58;
    const oz = origin ? origin.z : z + dz * 0.5;

    if (move.power >= 80) {
      this.playMesh(this.fxModels.has('fx_aura_enrage') ? 'fx_aura_enrage' : 'fx_charge_aura', x, y + 0.1, z, yaw, { dur: 0.48, s0: 0.8, s1: 1.65, spinY: 5.5, tint });
    }
    switch (sk) {
      case 'arc': {
        const heavy = (move.combo === 3) || move.power >= 55;
        const px = x + dx * (move.shape.range * 0.45);
        const pz = z + dz * (move.shape.range * 0.45);
        if (heavy && this.fxModels.has('fx_slash_wave')) {
          this.playMesh('fx_slash_wave', px, y + actorH * 0.48, pz, yaw, {
            dur: 0.38, s0: move.shape.range * 0.38, s1: move.shape.range * 0.82, vx: dx * 3.5, vz: dz * 3.5, tint,
          });
        }
        this.playMesh(heavy ? 'fx_slash_twin' : 'fx_slash_crescent', px, y + actorH * 0.52, pz, yaw, {
          dur: 0.34, s0: move.shape.range * 0.35, s1: move.shape.range * 0.65, spinY: heavy ? 7 : 5, tint,
        });
        this.playFlipbook(heavy ? 'fx_slash_cross' : 'fx_slash_arc', px, y + actorH * 0.55, pz, 1.5, 2.3, 0.32, tint, 0.1);
        break;
      }
      case 'dash': {
        this.playMesh('fx_dash_cone', x, y + actorH * 0.45, z, yaw, {
          dur: 0.42, s0: 0.9, s1: 1.4, vx: dx * 10, vz: dz * 10, tint,
        });
        this.playFlipbook('fx_dash_dust', x, y + 0.5, z, 1.4, 2.2, 0.38, undefined, 0.25);
        break;
      }
      case 'shot': {
        // 発射ソケット（口元）の マズルフラッシュ
        this.playFlipbook(TYPE_FLIPBOOK[move.type], ox, oy, oz, 0.85, 1.55, 0.24, tint, 0.05);
        break;
      }
      case 'beam': {
        const len = move.shape.length;
        this.playMesh('fx_beam_cannon', ox, oy, oz, yaw, {
          dur: 0.52, s0: [0.8, 0.8, len * 0.35], s1: [1.3, 1.3, len * 0.55], spinZ: 8, tint,
        });
        this.playFlipbook(TYPE_FLIPBOOK[move.type], ox, oy, oz, 1.4, 2.4, 0.32, tint, 0.05);
        this.playFlipbook(TYPE_FLIPBOOK[move.type], x + dx * (len * 0.45), oy, z + dz * (len * 0.45), 2.0, 3.2, 0.46, tint, 0.1);
        break;
      }
      case 'ring': {
        const r = move.shape.radius;
        this.playMesh(move.type === 'flying' ? 'fx_tornado_funnel' : 'fx_shockwave_ring', x, y + 0.25, z, yaw, {
          dur: 0.48, s0: r * 0.2, s1: r * 0.72, spinY: 6, tint,
        });
        if (this.fxModels.has('fx_ground_crater') && (move.type === 'ground' || move.type === 'rock' || move.type === 'fighting' || move.power >= 75)) {
          this.playMesh('fx_ground_crater', x, y + 0.06, z, yaw, { dur: 0.72, s0: r * 0.28, s1: r * 0.62, tint });
        }
        if (this.fxModels.has('fx_roar_rings') && (move.type === 'dragon' || move.type === 'dark' || move.type === 'ghost' || move.type === 'fairy' || move.type === 'psychic' || move.power >= 70)) {
          this.playMesh('fx_roar_rings', x, y + 0.35, z, yaw, { dur: 0.52, s0: r * 0.22, s1: r * 0.6, tint });
        }
        if (move.power >= 80) {
          this.playMesh('fx_ult_pillar', x, y + 0.1, z, yaw, { dur: 0.55, s0: [0.8, 0.5, 0.8], s1: [1.5, 1.4, 1.5], spinY: 4, tint });
        }
        this.playFlipbook(TYPE_FLIPBOOK[move.type], x, y + 0.9, z, r * 0.6, r * 1.1, 0.48, tint, 0.3);
        break;
      }
      case 'spot': {
        const r = move.shape.radius;
        if (this.fxModels.has('fx_ground_crater') && move.power >= 65) {
          this.playMesh('fx_ground_crater', ax, y + 0.06, az, yaw, { dur: 0.78, s0: r * 0.3, s1: r * 0.68, tint });
        }
        this.playMesh(move.type === 'rock' || move.type === 'ground' || move.type === 'ice' ? 'fx_trap_spikes' : 'fx_meteor_core', ax, y + 0.2, az, yaw, {
          dur: 0.54, s0: r * 0.28, s1: r * 0.65, spinY: 4, rise: 0.15, tint,
        });
        this.playFlipbook(TYPE_FLIPBOOK[move.type], ax, y + 1.1, az, r * 0.8, r * 1.35, 0.5, tint, 0.4);
        break;
      }
      case 'self': {
        const isHeal = !!move.effects?.some((e) => e.kind === 'heal');
        this.playMesh(isHeal ? 'fx_heal_ring' : 'fx_charge_aura', x, y + 0.15, z, yaw, {
          dur: 0.65, s0: 0.9, s1: 1.5, spinY: 5, rise: 0.6, tint,
        });
        this.playFlipbook(isHeal ? 'fx_heal_sparkle' : 'fx_buff_aura', x, y + actorH * 0.65, z, 1.8, 2.5, 0.55, undefined, 0.5);
        break;
      }
      default:
        break;
    }
  }

  onHit(type: TypeId, x: number, y: number, z: number, eff: number, crit: boolean): void {
    const tint = this.tmpColor.set(TYPE_COLORS[type]).getHex();
    const s = crit ? 2.4 : eff > 1 ? 2.0 : eff < 1 ? 1.0 : 1.5;
    this.playFlipbook(TYPE_FLIPBOOK[type], x, y, z, s * 0.7, s * 1.3, 0.38, tint, 0.25);
    if (crit || eff > 1) {
      this.playFlipbook(crit ? 'fx_ult_nova' : 'fx_impact_heavy', x, y + 0.15, z, s * 0.85, s * 1.55, 0.42, undefined, 0.15);
    }
  }

  onBreak(x: number, y: number, z: number): void {
    if (this.fxModels.has('fx_ground_crater')) {
      this.playMesh('fx_ground_crater', x, y + 0.08, z, 0, { dur: 0.85, s0: 0.8, s1: 2.3, tint: 0xffd258 });
    }
    this.playMesh('fx_shockwave_ring', x, y + 0.2, z, 0, { dur: 0.55, s0: 0.7, s1: 3.4, spinY: 6, tint: 0xffe060 });
    this.playFlipbook('fx_break_stars', x, y + 1.1, z, 2.0, 3.2, 0.58, undefined, 0.4);
  }

  onSwap(x: number, y: number, z: number, just: boolean): void {
    if (just) {
      this.playMesh('fx_guard_dome', x, y + 0.2, z, 0, { dur: 0.48, s0: 1.1, s1: 2.0, spinY: 4, tint: 0x70f0ff });
      this.playFlipbook('fx_guard_hex', x, y + 0.9, z, 2.0, 3.0, 0.45, undefined, 0.2);
    } else {
      this.playFlipbook('fx_buff_aura', x, y + 0.8, z, 1.3, 2.0, 0.36, 0xa8e8ff, 0.3);
    }
  }

  onDodge(x: number, y: number, z: number, just: boolean): void {
    this.playFlipbook('fx_dash_dust', x, y + 0.5, z, 1.2, 2.0, 0.32, just ? 0x80f4ff : undefined, 0.2);
    if (just) this.playMesh('fx_guard_dome', x, y + 0.15, z, 0, { dur: 0.32, s0: 0.85, s1: 1.45, tint: 0x80f4ff });
  }

  onCaught(x: number, y: number, z: number): void {
    this.playMesh('fx_heal_ring', x, y + 0.15, z, 0, { dur: 0.75, s0: 0.6, s1: 2.2, spinY: 6, rise: 0.7, tint: 0xfff288 });
    this.playFlipbook('fx_capture_burst', x, y + 0.8, z, 2.0, 3.4, 0.65, undefined, 0.45);
  }

  onEvolve(x: number, y: number, z: number): void {
    this.playMesh('fx_ult_pillar', x, y + 0.1, z, 0, { dur: 0.95, s0: [0.9, 0.6, 0.9], s1: [2.2, 2.0, 2.2], spinY: 5, tint: 0xfff8b8 });
    this.playFlipbook('fx_evolution_light', x, y + 1.2, z, 2.4, 4.2, 0.85, undefined, 0.6);
  }

  onHeal(x: number, y: number, z: number): void {
    this.playMesh('fx_heal_ring', x, y + 0.1, z, 0, { dur: 0.65, s0: 0.8, s1: 1.8, spinY: 4, rise: 0.6, tint: 0x88ffd0 });
    this.playFlipbook('fx_heal_sparkle', x, y + 1.0, z, 1.8, 2.8, 0.55, undefined, 0.45);
  }

  onEnrage(x: number, y: number, z: number): void {
    if (this.fxModels.has('fx_aura_enrage')) {
      this.playMesh('fx_aura_enrage', x, y + 0.08, z, 0, { dur: 0.95, s0: 0.95, s1: 2.55, spinY: 7, tint: 0xff3b28 });
    }
    if (this.fxModels.has('fx_roar_rings')) {
      this.playMesh('fx_roar_rings', x, y + 0.45, z, 0, { dur: 0.72, s0: 0.85, s1: 3.1, tint: 0xff5a2c });
    }
    this.playMesh('fx_ult_pillar', x, y + 0.1, z, 0, { dur: 0.9, s0: [1.1, 0.6, 1.1], s1: [2.8, 2.4, 2.8], spinY: 7, tint: 0xff3b28 });
    this.playMesh('fx_shockwave_ring', x, y + 0.25, z, 0, { dur: 0.65, s0: 0.9, s1: 4.4, spinY: 5, tint: 0xff6830 });
    this.playFlipbook('fx_ult_nova', x, y + 1.4, z, 2.5, 4.4, 0.7, 0xff4422, 0.35);
  }

  onRideJump(x: number, y: number, z: number, kind: 'foot' | 'land' | 'water' | 'glide' | 'fly'): void {
    if (kind === 'water') {
      this.playMesh('fx_shockwave_ring', x, y + 0.15, z, 0, { dur: 0.45, s0: 0.7, s1: 2.3, spinY: 3, tint: 0x78dcff });
      this.playFlipbook('fx_water_splash', x, y + 0.5, z, 1.4, 2.4, 0.4, 0x88e8ff, 0.35);
    } else if (kind === 'glide' || kind === 'fly') {
      this.playMesh('fx_tornado_funnel', x, y + 0.2, z, 0, { dur: 0.5, s0: 0.8, s1: 2.6, spinY: 9, rise: 0.5, tint: 0xd8f4ff });
      this.playFlipbook('fx_wind_vortex', x, y + 0.7, z, 1.5, 2.8, 0.42, 0xc8f0ff, 0.4);
    } else {
      this.playFlipbook('fx_dash_dust', x, y + 0.35, z, 1.0, 1.9, 0.34, 0xf2e4cc, 0.2);
    }
  }

  onRideMount(x: number, y: number, z: number): void {
    this.playMesh('fx_heal_ring', x, y + 0.12, z, 0, { dur: 0.48, s0: 0.6, s1: 1.9, spinY: 6, rise: 0.35, tint: 0xa8ecff });
    this.playFlipbook('fx_buff_aura', x, y + 0.8, z, 1.4, 2.3, 0.38, 0xb8f0ff, 0.28);
  }

  onLinkBurst(x: number, y: number, z: number, color = 0xffe46b): void {
    this.playMesh('fx_shockwave_ring', x, y + 0.25, z, 0, { dur: 0.65, s0: 1.0, s1: 6.2, spinY: 8, tint: color });
    this.playMesh('fx_shockwave_ring', x, y + 1.1, z, 0.8, { dur: 0.55, s0: 0.7, s1: 4.8, spinY: -10, tint: 0x7ef0ff });
    this.playFlipbook('fx_psychic_rune', x, y + 1.3, z, 2.6, 5.2, 0.6, color, 0.5);
    this.playFlipbook('fx_impact_heavy', x, y + 1.0, z, 2.0, 4.0, 0.45, 0xffffff, 0.3);
  }

  onGuard(x: number, y: number, z: number, just: boolean): void {
    const col = just ? 0xffdf6b : 0x7ec8ff;
    this.playMesh('fx_heal_ring', x, y + 0.85, z, 0, { dur: just ? 0.42 : 0.28, s0: 0.7, s1: just ? 2.8 : 1.7, spinY: 7, tint: col });
    this.playFlipbook(just ? 'fx_slash_cross' : 'fx_impact_hit', x, y + 0.9, z, just ? 1.8 : 1.1, just ? 3.2 : 1.7, 0.32, col, 0.15);
  }

  onPartBreak(x: number, y: number, z: number): void {
    this.playMesh('fx_shockwave_ring', x, y + 1.0, z, 0, { dur: 0.55, s0: 1.0, s1: 5.0, spinY: 6, tint: 0xff6b4a });
    this.playFlipbook('fx_impact_heavy', x, y + 1.2, z, 2.4, 4.4, 0.5, 0xffcc55, 0.4);
  }

  onGimmickOpen(x: number, y: number, z: number, color = 0x8ef5c8): void {
    this.playMesh('fx_heal_ring', x, y + 0.3, z, 0, { dur: 0.6, s0: 0.8, s1: 3.4, spinY: 5, rise: 0.6, tint: color });
    this.playFlipbook('fx_fairy_petals', x, y + 1.0, z, 1.8, 3.2, 0.55, color, 0.6);
  }

  onWaterRipple(x: number, y: number, z: number, scale = 1.0): void {
    this.playMesh('fx_shockwave_ring', x, y + 0.06, z, 0, { dur: 0.55, s0: 0.35 * scale, s1: 1.9 * scale, spinY: 1.5, tint: 0x9ceeff });
  }

  /** 飛行中の弾を 3D エフェクトメッシュで 描画する（登録済みモデルが あれば true） */
  syncShots(shots: readonly Shot[], alpha: number, time: number, heightAt: (x: number, z: number) => number): boolean {
    if (this.fxModels.size === 0) return false;
    let used = 0;
    for (const s of shots) {
      if (used >= MAX_3D_SHOTS) break;
      const modelId = TYPE_PROJ_MODEL[s.inst.move.type] ?? 'fx_proj_rune_orb';
      const src = this.fxModels.get(modelId);
      if (!src) continue;
      const slot = this.shotPool[used++];
      if (slot.modelId !== modelId) {
        if (slot.obj) slot.group.remove(slot.obj);
        slot.obj = src.clone(true);
        slot.group.add(slot.obj);
        slot.modelId = modelId;
      }
      const x = s.x + s.dx * (s.speed / 60) * alpha;
      const z = s.z + s.dz * (s.speed / 60) * alpha;
      const y = heightAt(x, z) + 0.82;
      const sc = Math.max(0.45, s.radius * 1.45);
      slot.group.position.set(x, y, z);
      slot.group.rotation.set(0, Math.atan2(s.dx, s.dz), time * 9 + used);
      slot.group.scale.set(sc, sc, sc);
      slot.group.visible = true;
    }
    for (let i = used; i < this.shotPool.length; i++) this.shotPool[i].group.visible = false;
    return used > 0;
  }

  update(dt: number, camera: THREE.Camera): void {
    const camQ = camera.quaternion;
    for (const f of this.flipbooks) {
      if (!f.active) continue;
      f.t += dt;
      if (f.t >= f.dur) { f.active = false; f.mesh.visible = false; continue; }
      const k = f.t / f.dur;
      f.mesh.quaternion.copy(camQ);
      const s = f.scale0 + (f.scale1 - f.scale0) * k;
      f.mesh.scale.set(s, s, 1);
      f.mesh.position.y += f.rise * dt;
      f.mat.uniforms.uFrame.value = Math.min(15, k * 16);
      f.mat.uniforms.uAlpha.value = k < 0.72 ? 1 : (1 - k) / 0.28;
    }
    for (const m of this.meshFx) {
      if (!m.active) continue;
      m.t += dt;
      if (m.t >= m.dur) { m.active = false; m.holder.visible = false; continue; }
      const k = m.t / m.dur;
      const ease = 1 - (1 - k) * (1 - k);
      m.holder.scale.set(
        m.sx0 + (m.sx1 - m.sx0) * ease,
        m.sy0 + (m.sy1 - m.sy0) * ease,
        m.sz0 + (m.sz1 - m.sz0) * ease,
      );
      m.holder.rotation.y += m.spinY * dt;
      m.holder.rotation.z += m.spinZ * dt;
      m.holder.position.x += m.vx * dt;
      m.holder.position.y += m.rise * dt;
      m.holder.position.z += m.vz * dt;
      const alpha = k < 0.65 ? 0.92 : 0.92 * (1 - (k - 0.65) / 0.35);
      m.model?.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh && mesh.material instanceof THREE.MeshBasicMaterial) mesh.material.opacity = alpha;
      });
    }
  }
}
