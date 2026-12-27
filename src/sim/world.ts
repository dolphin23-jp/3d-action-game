/**
 * 計算の 本体。1 秒 60 ステップの 固定ステップで 進む（DESIGN §5）。
 * 描画にも DOM にも 依存しない。Node で そのまま 動く。
 * 同じ シードと 同じ 入力の 列なら、結果は かならず 同じに なる。
 */
import { ABILITY_DEFS, abilityOf } from './abilities';
import {
  EV_MAX_STAT, EV_MAX_TOTAL, MAX_LEVEL, MOVES, NATURE_IDS, SPECIES, SIZE_POISE, SIZE_RADIUS, basicMelee, basicRanged, bossPartFor,
  calcStats, catchValue, expForLevel, expGain, knownMoves, movesAtLevel, shakeChance, swapMoveOf,
  type ActionMove, type BoostKey, type NatureId, type RideProfile, type SpeciesDef, type Stats, type StatusId,
} from './defs';
import { clamp, cosDeg, dist, hash2, len, mixHash, rngCreate, rngInt, rngNext, sinDeg, type Rng } from './math';
import {
  BTN, MOVE_BTNS, ZERO_INPUT,
  type Actor, type AiTactic, type AttackInst, type Ball, type FieldConfig, type FieldZone, type Ground, type Hazard,
  type InputFrame, type Npc, type PartyMember, type Shot, type Side, type SimEvent, type Threat, type Trainer,
  type WeatherId, type WorldConfig,
} from './state';
import { HZ, TUNE } from './tuning';
import { effectiveness, type TypeId } from './types';
import { aiCreate, aiThink, aiWander } from './ai';

const ACTION_MASK = BTN.ATTACK | BTN.DODGE | BTN.M1 | BTN.M2 | BTN.M3 | BTN.M4;
const BOOST_KEYS: BoostKey[] = ['atk', 'def', 'spa', 'spd', 'spe'];
const ALL_STATUSES: StatusId[] = ['brn', 'psn', 'par', 'frz', 'slp', 'cnf'];
const EV_KEYS: (keyof Stats)[] = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];

function weatherMul(w: WeatherId | undefined, t: TypeId): number {
  if (!w) return 1;
  if (w === 'sunny' && t === 'fire') return 1.2;
  if (w === 'rain' && t === 'water') return 1.2;
  if (w === 'snow' && t === 'ice') return 1.2;
  if (w === 'sandstorm' && (t === 'rock' || t === 'ground')) return 1.2;
  if (w === 'wind' && (t === 'dragon' || t === 'flying' || t === 'fairy')) return 1.2;
  if (w === 'fog' && (t === 'ghost' || t === 'dark')) return 1.2;
  return 1;
}

/** まるい 試合場（画面なしの 計測用） */
export function arenaGround(radius: number): Ground {
  return {
    walkable: (x, z) => x * x + z * z <= radius * radius,
    pushOut: () => {},
  };
}

function stageMul(n: number): number {
  return n >= 0 ? (2 + n) / 2 : 2 / (2 - n);
}

export class World {
  frame = 0;
  rng: Rng;
  ground: Ground;
  actors: Actor[] = [];
  sides: Side[] = [];
  shots: Shot[] = [];
  hazards: Hazard[] = [];
  fieldZones: FieldZone[] = [];
  /** この ステップで 起きた できごと（描画と 音が 読む） */
  events: SimEvent[] = [];
  over = false;
  winner = -1;

  // フィールド（探索）
  field: FieldConfig | null = null;
  mode: 'explore' | 'battle' = 'battle';
  /** 自分で モンスターの 操作に 切りかえた */
  manual = false;
  trainer: Trainer | null = null;
  npcs: Npc[] = [];
  npcBattle = -1;
  calmT = 0;
  /** 天候（属性 1.2 倍補正） */
  weather?: WeatherId;
  /** 技・特性で一時的に上書きされた天候 */
  weatherOverride?: WeatherId;
  weatherOverrideT = 0;
  /** 夜の度合い（0=昼〜1=真夜中） */
  nightFrac = 0;
  /** ローグライク用レリックID集合 */
  relics: Set<string> = new Set();
  /** いま 乗っている ライドモンスターの 種族 ID（null = 徒歩） */
  rideSpecies: string | null = null;

  // 捕獲
  balls: Ball[] = [];
  /** 残りの カプセル */
  ballCount = 0;
  ballBonus = 1;
  /** ステルス特化カプセル装備中 */
  stealthBall = false;
  /** ひかるおまもり所持（色違い率 4 倍） */
  shinyCharm = false;
  /** パートナー作戦（ガンガン／まもり／温存） */
  tactic: AiTactic = 'aggressive';
  /** 手持ちが いっぱいの ときに 捕まえた もの（画面の 側が 預かり所へ 移す） */
  boxed: PartyMember[] = [];
  private ballSeq = 0;
  private hazardSeq = 0;
  private fieldSeq = 0;
  private lastLink = 0;
  private lastAssist = 0;
  private battleEnterAbilityDone = false;

  private seq = 0;
  private shotSeq = 0;
  readonly seed: number;

  currentWeather(): WeatherId | undefined {
    return this.weatherOverride ?? this.weather;
  }

  hasRelic(id: string): boolean {
    return this.relics.has(id);
  }

  hasSynergy(id: 'syn_destroyer' | 'syn_fortress' | 'syn_phantom'): boolean {
    if (id === 'syn_destroyer') return this.relics.has('relic_atk') && this.relics.has('relic_poise');
    if (id === 'syn_fortress') return this.relics.has('relic_def') && this.relics.has('relic_regen');
    return this.relics.has('relic_crit') && this.relics.has('relic_dodge');
  }

  constructor(cfg: WorldConfig) {
    this.seed = cfg.seed;
    this.rng = rngCreate(cfg.seed);
    this.ground = cfg.ground;
    this.weather = cfg.weather;
    this.nightFrac = cfg.nightFrac ?? 0;
    this.shinyCharm = !!cfg.shinyCharm;
    if (cfg.relics) for (const r of cfg.relics) this.relics.add(r);

    const p = this.addSide('tag', cfg.playerCtrl === 'player' ? 'player' : 'ai', cfg.playerCtrl === 'player' ? 0 : cfg.playerCtrl);
    for (const m of cfg.player) this.addActor(p, m);
    this.resetTag(p);
    this.ballCount = cfg.balls ?? 0;
    this.ballBonus = cfg.ballBonus ?? 1;
    this.stealthBall = !!cfg.stealthBall;

    if (cfg.field) {
      this.field = cfg.field;
      this.mode = 'explore';
      const st = this.startPoint();
      this.trainer = {
        x: st.x, z: st.z, fx: st.fx ?? 0, fz: st.fz ?? 1, moving: 0,
        alt: 0, vy: 0, vx: 0, vz: 0, gliding: false, flying: false, onWater: false, bank: 0,
        crouching: false, inGrass: false,
      };
      const lead = this.active(p);
      if (lead) {
        lead.onField = true; lead.state = 'idle';
        lead.x = st.x + 1.5; lead.z = st.z - 1;
        this.ground.pushOut(lead, lead.radius);
      }
      const wild = this.addSide('herd', 'ai', 1);
      for (const w of cfg.field.wild) {
        const a = this.addActor(wild, w);
        a.x = w.x; a.z = w.z; a.group = w.group; a.behavior = w.behavior;
        a.onField = true; a.state = 'idle';
        a.ai!.homeX = w.x; a.ai!.homeZ = w.z; a.ai!.wanderX = w.x; a.ai!.wanderZ = w.z;
        // 野生の かしこさ：はじめの 相手は のんびり、ヌシは 手ごわい
        a.ai!.level = a.boss ? 2 : w.level < 6 ? 0 : 1;
      }
      for (const n of cfg.field.npcs) {
        const s = this.addSide('tag', 'ai', n.aiLevel);
        for (const m of n.party) this.addActor(s, m);
        s.tag = s.party.slice(0, 3).map((_, i) => i);
        s.defeated = !!n.defeated;
        this.npcs.push({ id: this.npcs.length, name: n.name, x: n.x, z: n.z, side: s.id, defeated: !!n.defeated, auto: n.auto !== false, key: n.key ?? n.name });
      }
    } else if (cfg.foe) {
      const f = this.addSide('tag', 'ai', cfg.foe.aiLevel);
      for (const m of cfg.foe.party) this.addActor(f, m);
      f.tag = f.party.slice(0, 3).map((_, i) => i);
      const a = this.active(p)!, b = this.active(f)!;
      a.onField = true; a.state = 'idle'; a.x = -6; a.z = 0; a.fx = 1; a.fz = 0;
      b.onField = true; b.state = 'idle'; b.x = 6; b.z = 0; b.fx = -1; b.fz = 0;
      this.triggerEnterAbility(a);
      this.triggerEnterAbility(b);
    }
  }

  // ── つくる ──

  private addSide(mode: 'tag' | 'herd', ctrl: 'player' | 'ai', aiLevel: number): Side {
    const s: Side = {
      id: this.sides.length, mode, ctrl, aiLevel, party: [], tag: [], active: 0, swapCd: 0, faintT: 0, defeated: false,
      linkGauge: 0, comboHits: 0, comboTimer: 0, assistCd: 0, allyActorId: -1,
    };
    this.sides.push(s);
    return s;
  }

  private addActor(side: Side, m: PartyMember): Actor {
    const sp = SPECIES[m.species];
    if (!sp) throw new Error(`種族が ない: ${m.species}`);
    const id = this.actors.length;
    const shinyMask = this.shinyCharm ? 31 : 127;
    const shiny = m.shiny ?? (side.mode === 'herd' && (hash2(id + 7, this.seed, 991) & shinyMask) === 0);
    const nature: NatureId | undefined = m.nature ?? (side.mode === 'herd' ? NATURE_IDS[hash2(id + 31, this.seed, 557) % NATURE_IDS.length] : undefined);
    const heldItem = m.heldItem;
    const evs: Partial<Stats> | undefined = m.evs ? { ...m.evs } : undefined;
    const stats = calcStats(sp, m.level, nature, evs);
    const boss = !!m.boss;
    const wild = side.mode === 'herd' && !boss;
    const maxHp = Math.floor(stats.hp * TUNE.hpK * (boss ? TUNE.bossHpK : wild ? TUNE.wildHpK : 1));
    const norm = clamp((sp.base[5] - 20) / 110, 0, 1);
    const maxPoise = Math.floor((SIZE_POISE[sp.size] + (sp.base[2] + sp.base[4]) / 6) * (boss ? 1.6 : 1));
    const cat = sp.base[1] >= sp.base[3] ? 'physical' : 'special';
    const swiftSpd = heldItem === 'swift_feather' ? 1.12 : 1;
    const swiftCd = heldItem === 'swift_feather' ? 1.15 : 1;
    const ability = sp.ability ?? abilityOf(sp);
    const bp = boss ? bossPartFor(sp.id) : undefined;
    const movesList = (m.moves ?? movesAtLevel(sp, m.level)).slice(0, 4).map((k) => {
      const mv = MOVES[k];
      if (!mv) throw new Error(`技が ない: ${k}`);
      return mv;
    });
    const partSlot = bp ? Math.min(bp.sealedSlot, Math.max(0, movesList.length - 1)) : 0;
    const a: Actor = {
      id, side: side.id, slot: side.party.length, species: sp, ability, level: m.level,
      exp: Math.max(m.exp ?? 0, expForLevel(sp.growth, m.level)), stats, evs,
      extraMoves: m.extraMoves ? [...m.extraMoves] : undefined,
      types: sp.types,
      moves: movesList,
      basic: sp.attackStyle === 'melee' ? basicMelee(sp.types[0], cat) : basicRanged(sp.types[0], cat),
      swapMove: swapMoveOf(sp),
      radius: SIZE_RADIUS[sp.size],
      speed: TUNE.baseSpeed * (TUNE.speedMin + (TUNE.speedMax - TUNE.speedMin) * norm) * swiftSpd,
      cdRate: (TUNE.cdRateMin + (TUNE.cdRateMax - TUNE.cdRateMin) * norm) * swiftCd,
      boss,
      bossPart: bp ? { name: bp.name, hp: Math.max(1, Math.floor(maxHp * bp.hpFrac)), maxHp: Math.max(1, Math.floor(maxHp * bp.hpFrac)), broken: false, sealedSlot: partSlot } : undefined,
      shiny, nature, heldItem, bond: clamp(m.bond ?? 0, 0, 100),
      evoLock: !!m.evoLock,
      favorite: !!m.favorite,
      maxHp, hp: maxHp, maxPoise, poise: maxPoise, poiseDelay: 0, breakResist: 0,
      x: 0, z: 0, fx: 0, fz: 1, moving: 0,
      onField: false, fainted: false, state: 'bench', t: 0, attack: null, combo: 0,
      cd: [0, 0, 0, 0], dodges: TUNE.dodgeCharges, dodgeRegen: 0, ddx: 0, ddz: 1, invul: 0, staggerImmune: 0, counterT: 0,
      boosts: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
      boostT: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
      status: null, statusT: 0, statusResist: 0, buildup: { brn: 0, psn: 0, par: 0, frz: 0, slp: 0, cnf: 0 },
      input: { mx: 0, mz: 0, buttons: 0, target: -1 }, prevButtons: 0, pressed: 0, buf: 0, bufT: 0,
      engaged: false, group: -1, behavior: 'territorial', returning: false, respawnT: 0,
      ai: side.ctrl === 'ai' ? aiCreate(rngInt(this.rng, 1, 0x7fffffff), side.aiLevel) : null,
    };
    if (m.hpFrac !== undefined) {
      a.hp = Math.floor(a.maxHp * clamp(m.hpFrac, 0, 1));
      if (a.hp <= 0) { a.hp = 0; a.fainted = true; }
    }
    this.actors.push(a);
    side.party.push(id);
    return a;
  }

  /** タッグ枠を、手持ちの 前から 元気な 3 体に する */
  private resetTag(s: Side): void {
    const tag: number[] = [];
    for (let i = 0; i < s.party.length && tag.length < 3; i++) if (!this.actors[s.party[i]].fainted) tag.push(i);
    for (let i = 0; i < s.party.length && tag.length < 3; i++) if (!tag.includes(i)) tag.push(i);
    s.tag = tag; s.active = 0;
  }

  private startPoint(): { x: number; z: number; fx?: number; fz?: number } {
    const f = this.field!;
    if (f.start) return f.start;
    if (f.camp) return { x: f.camp.x, z: f.camp.z + 2 };
    return { x: 0, z: 0 };
  }

  private homePoint(): { x: number; z: number } {
    const f = this.field!;
    if (f.home) return f.home;
    if (f.camp) return { x: f.camp.x, z: f.camp.z + 2 };
    return this.startPoint();
  }

  // ── しらべる ──

  /** タッグの 側で いま 場に 出ている 1 体 */
  active(s: Side): Actor | null {
    const pi = s.tag[s.active];
    return pi === undefined ? null : this.actors[s.party[pi]];
  }

  playerSide(): Side { return this.sides[0]; }
  playerActive(): Actor | null { return this.active(this.sides[0]); }

  /** 敵どうしか（フィールドでは、主人公の 側と ほか だけが 戦う） */
  hostile(a: Actor, b: Actor): boolean {
    return a.side !== b.side && (a.side === 0 || b.side === 0);
  }

  alive(a: Actor): boolean {
    return a.onField && !a.fainted && a.state !== 'faint';
  }

  /** タッグ枠で、交代できる 残りの 位置（tag の 中の 位置） */
  swapTargets(s: Side): number[] {
    const out: number[] = [];
    for (let i = 0; i < s.tag.length; i++) if (i !== s.active) out.push(i);
    return out;
  }

  /** 相手を 見つける（いちばん 近い 敵） */
  nearestFoe(a: Actor, maxDist = 1e9): Actor | null {
    let best: Actor | null = null, bd = maxDist;
    for (const e of this.actors) {
      if (!this.alive(e) || !this.hostile(a, e)) continue;
      const d = dist(a.x, a.z, e.x, e.z);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  /** 戦っている 相手の 数（主人公の 側から 見て） */
  engagedCount(): number {
    let n = 0;
    for (const e of this.actors) if (e.side !== 0 && this.alive(e) && this.isEngaged(e)) n++;
    // カプセルの 中で ゆれている 相手も、まだ 戦いの うち
    for (const b of this.balls) if (b.phase === 'shake') n++;
    return n;
  }

  isEngaged(e: Actor): boolean {
    const s = this.sides[e.side];
    return s.mode === 'herd' ? e.engaged : true;
  }

  // ── 進める ──

  step(input: InputFrame = ZERO_INPUT): void {
    this.events.length = 0;
    if (this.over) return;
    this.frame++;
    if (this.weatherOverrideT > 0 && --this.weatherOverrideT <= 0) {
      this.weatherOverride = undefined;
    }
    for (const s of this.sides) {
      if ((s.comboTimer ?? 0) > 0) {
        s.comboTimer = (s.comboTimer ?? 0) - 1;
        if (s.comboTimer <= 0) s.comboHits = 0;
      }
      if ((s.assistCd ?? 0) > 0) s.assistCd = (s.assistCd ?? 0) - 1;
    }
    // プレイヤー側の星晶リンク＆アシスト入力処理
    const linkEdge = !!(input.buttons & BTN.LINK) && !(this.lastLink & BTN.LINK);
    const assistEdge = !!(input.buttons & BTN.ASSIST) && !(this.lastAssist & BTN.ASSIST);
    this.lastLink = input.buttons;
    this.lastAssist = input.buttons;
    if (this.mode === 'battle') {
      if (linkEdge) this.triggerLinkBurst(0);
      if (assistEdge) this.summonAssist(0, false);
    }

    if (this.field) this.stepField(input);
    for (const a of this.actors) if (a.onField) this.fillInput(a, input);
    for (const s of this.sides) if (s.mode === 'tag') this.stepSwap(s);
    for (const a of this.actors) if (a.onField) this.stepActor(a);
    this.stepHazards();
    this.stepFieldZones();
    this.stepShots();
    this.stepBalls(input);
    this.separate();
    this.stepFaint();
  }

  private fillInput(a: Actor, input: InputFrame): void {
    const s = this.sides[a.side];
    const inp = a.input;
    if (a.state === 'faint') { inp.mx = 0; inp.mz = 0; inp.buttons = 0; }
    else if (a.isAlly) {
      // アシスト／ヌシ共闘の仲間AI（world.tactic に従って動く）
      if (!a.ai) a.ai = aiCreate(rngInt(this.rng, 1, 0x7fffffff), 2);
      aiThink(this, a, inp);
    } else if (s.ctrl === 'player') {
      if (this.field && this.mode === 'explore') this.followInput(a);
      else { inp.mx = input.mx; inp.mz = input.mz; inp.buttons = input.buttons; inp.target = input.target; }
    } else if (s.mode === 'herd' && !a.engaged) {
      if (this.nightFrac > 0.55 && a.behavior === 'docile' && a.side !== 0) {
        a.nightSleeping = true;
        inp.mx = 0; inp.mz = 0; inp.buttons = 0;
      } else {
        a.nightSleeping = false;
        aiWander(this, a, inp);
      }
    } else {
      a.nightSleeping = false;
      if (!a.ai) a.ai = aiCreate(rngInt(this.rng, 1, 0x7fffffff), Math.max(1, s.aiLevel || 2));
      aiThink(this, a, inp);
    }
    a.pressed = inp.buttons & ~a.prevButtons;
    a.prevButtons = inp.buttons;
    if (this.mode === 'battle' && s.ctrl !== 'player' && s.mode === 'tag' && (inp.buttons & BTN.LINK)) {
      this.triggerLinkBurst(s.id);
    }
  }

  /** 探索中、先頭の 1 体が 主人公に ついていく */
  private followInput(a: Actor): void {
    const tr = this.trainer!;
    const inp = a.input;
    const gx = tr.x - tr.fx * TUNE.followDist, gz = tr.z - tr.fz * TUNE.followDist;
    const d = dist(a.x, a.z, gx, gz);
    inp.buttons = 0; inp.target = -1;
    if (d > 30) { a.x = gx; a.z = gz; inp.mx = 0; inp.mz = 0; return; }
    if (d < 0.7) { inp.mx = 0; inp.mz = 0; return; }
    const m = clamp(d / 2.5, 0.25, 1.15);
    inp.mx = ((gx - a.x) / d) * m; inp.mz = ((gz - a.z) / d) * m;
  }

  // ── 交代・アシスト・星晶リンク ──

  private stepSwap(s: Side): void {
    if (s.swapCd > 0) s.swapCd--;
    const a = this.active(s);
    if (!a || !a.onField || a.fainted) return;
    if (!(a.pressed & (BTN.SWAP1 | BTN.SWAP2))) return;
    if (s.swapCd > 0) return;
    if (a.state === 'stagger' || a.state === 'break' || a.state === 'faint' || a.state === 'enter') return;
    const targets = this.swapTargets(s);
    const ti = a.pressed & BTN.SWAP1 ? targets[0] : targets[1];
    if (ti === undefined) return;
    const inc = this.actors[s.party[s.tag[ti]]];
    if (!inc || inc.fainted) return;
    this.doSwap(s, ti, false);
  }

  private doSwap(s: Side, tagIdx: number, auto: boolean): void {
    const out = this.active(s)!;
    const inc = this.actors[s.party[s.tag[tagIdx]]];
    const threats = auto ? [] : this.threatsAgainst(out, TUNE.justSwapWindow);

    // もし交代先がアシスト中なら一度回収する
    if (inc.isAlly) {
      inc.isAlly = false;
      inc.assistTimer = 0;
      if (s.allyActorId === inc.id) s.allyActorId = -1;
    }

    // 再生の力：控えに下がるとき最大HPの 16% 回復
    if (out.ability === 'regenerator' && !out.fainted && out.hp < out.maxHp) {
      const heal = Math.max(1, Math.floor(out.maxHp * 0.16));
      out.hp = Math.min(out.maxHp, out.hp + heal);
      this.events.push({ t: 'heal', id: out.id, amount: heal });
      this.events.push({ t: 'ability', id: out.id, ability: 'regenerator', label: ABILITY_DEFS.regenerator.name });
    }

    inc.onField = true;
    inc.x = out.x; inc.z = out.z; inc.fx = out.fx; inc.fz = out.fz;
    inc.state = 'enter'; inc.t = 0; inc.attack = null; inc.combo = 0;
    inc.prevButtons = out.prevButtons; inc.pressed = 0; inc.buf = 0; inc.bufT = 0;
    inc.input.target = out.input.target;
    inc.invul = 0; inc.moving = 0; inc.lockedMoveSlot = undefined;

    out.onField = false;
    out.attack = null; out.combo = 0; out.moving = 0; out.lockedMoveSlot = undefined;
    out.guardFrames = 0; out.justGuardWindow = 0;
    if (!out.fainted) out.state = 'bench';
    for (const k of BOOST_KEYS) { out.boosts[k] = 0; out.boostT[k] = 0; }

    s.active = tagIdx;
    s.swapCd = TUNE.swapCd;

    let just = false, misread = false;
    if (threats.length > 0) {
      let soon = threats[0];
      for (const th of threats) if (th.frames < soon.frames) soon = th;
      if (effectiveness(soon.type, inc.types) <= 0.5) {
        // ジャスト交代：受けられる タイプで 受けた（DESIGN §4.10）
        just = true;
        inc.invul = TUNE.justSwapInvul;
        s.swapCd = 0;
        s.linkGauge = Math.min(100, (s.linkGauge ?? 0) + 15);
        if (inc.ability === 'counter_soul') {
          s.linkGauge = Math.min(100, (s.linkGauge ?? 0) + 10);
          this.events.push({ t: 'ability', id: inc.id, ability: 'counter_soul', label: ABILITY_DEFS.counter_soul.name });
        } else if (inc.ability === 'refresh_tag' && inc.hp < inc.maxHp) {
          const rh = Math.max(1, Math.floor(inc.maxHp * 0.14));
          inc.hp = Math.min(inc.maxHp, inc.hp + rh);
          this.events.push({ t: 'heal', id: inc.id, amount: rh });
          this.events.push({ t: 'ability', id: inc.id, ability: 'refresh_tag', label: ABILITY_DEFS.refresh_tag.name });
        } else if (inc.ability === 'momentum_tag') {
          for (let i = 0; i < inc.cd.length; i++) inc.cd[i] = Math.max(0, inc.cd[i] - 1.5 * HZ);
          this.events.push({ t: 'ability', id: inc.id, ability: 'momentum_tag', label: ABILITY_DEFS.momentum_tag.name });
        }
        this.beginAttack(inc, inc.swapMove, -2);
      } else {
        misread = true;
      }
    }
    this.events.push({ t: 'swap', side: s.id, from: out.id, to: inc.id, just, misread });
    this.triggerEnterAbility(inc);
    // 交代登場時に相手トラップがあれば踏む
    for (const h of this.hazards) {
      if (h.side === inc.side || dist(inc.x, inc.z, h.x, h.z) > h.radius + inc.radius + 1.5) continue;
      this.applyHazard(inc, h);
    }
  }

  /** 登場時に発動するとくせい（威圧・天候起動・陣地展開・疾風登場） */
  private triggerEnterAbility(a: Actor): void {
    const ab = a.ability;
    if (!ab) return;
    if (ab === 'drought' || ab === 'drizzle' || ab === 'snow_warning' || ab === 'sand_stream') {
      const wId: WeatherId = ab === 'drought' ? 'sunny' : ab === 'drizzle' ? 'rain' : ab === 'snow_warning' ? 'snow' : 'sandstorm';
      this.weatherOverride = wId;
      this.weatherOverrideT = 30 * HZ;
      this.events.push({ t: 'weather', weather: wId });
      this.events.push({ t: 'ability', id: a.id, ability: ab, label: ABILITY_DEFS[ab].name });
    } else if (ab === 'electric_surge') {
      if (this.fieldZones.length >= 3) this.fieldZones.shift();
      this.fieldZones.push({ id: ++this.fieldSeq, side: a.side, kind: 'electric', x: a.x, z: a.z, radius: 7.5, left: 18 * HZ });
      this.events.push({ t: 'fieldZone', kind: 'electric', x: a.x, z: a.z, radius: 7.5 });
      this.events.push({ t: 'ability', id: a.id, ability: ab, label: ABILITY_DEFS[ab].name });
    } else if (ab === 'grassy_surge') {
      if (this.fieldZones.length >= 3) this.fieldZones.shift();
      this.fieldZones.push({ id: ++this.fieldSeq, side: a.side, kind: 'grass', x: a.x, z: a.z, radius: 7.5, left: 18 * HZ });
      this.events.push({ t: 'fieldZone', kind: 'grass', x: a.x, z: a.z, radius: 7.5 });
      this.events.push({ t: 'ability', id: a.id, ability: ab, label: ABILITY_DEFS[ab].name });
    } else if (ab === 'quick_entry') {
      this.boost(a, 'spe', 1);
      this.events.push({ t: 'ability', id: a.id, ability: ab, label: ABILITY_DEFS[ab].name });
    } else if (ab === 'intimidate') {
      let hit = false;
      for (const e of this.actors) {
        if (!this.alive(e) || !this.hostile(a, e)) continue;
        if (!this.isEngaged(e) && dist(a.x, a.z, e.x, e.z) > 22) continue;
        this.boost(e, 'atk', -1);
        hit = true;
      }
      if (hit) this.events.push({ t: 'ability', id: a.id, ability: ab, label: ABILITY_DEFS[ab].name });
    }
  }

  /** 星晶リンク（タッグ最大3体による連携クロスバースト） */
  triggerLinkBurst(sideId: number): boolean {
    const s = this.sides[sideId];
    if (!s || (s.linkGauge ?? 0) < 100) return false;
    const act = this.active(s);
    if (!act || !this.alive(act)) return false;
    const foe = this.nearestFoe(act, 24);
    if (!foe) return false;
    s.linkGauge = 0;
    const members: string[] = [];
    let totalDmg = 0;
    for (let i = 0; i < s.tag.length && members.length < 3; i++) {
      const m = this.actors[s.party[s.tag[i]]];
      if (!m || m.fainted) continue;
      members.push(m.species.id);
      const eff = effectiveness(m.types[0], foe.types);
      const base = Math.max(25, Math.floor((m.stats.atk + m.stats.spa) * 0.42 * (eff === 0 ? 0.5 : Math.max(0.75, eff))));
      totalDmg += base;
    }
    if (this.hasRelic('relic_link')) totalDmg = Math.floor(totalDmg * 1.4);
    foe.hp = Math.max(0, foe.hp - totalDmg);
    foe.poise = Math.max(0, foe.poise - Math.floor(foe.maxPoise * 0.45));
    if (foe.poise <= 0 && foe.state !== 'break') {
      foe.state = 'break'; foe.t = 0; foe.attack = null;
      this.events.push({ t: 'break', id: foe.id });
      if (act.ability === 'break_rush') {
        s.swapCd = 0;
        this.events.push({ t: 'ability', id: act.id, ability: 'break_rush', label: ABILITY_DEFS.break_rush.name });
      }
    }
    // 味方全員を少し回復
    for (const id of s.party) {
      const m = this.actors[id];
      if (m && !m.fainted && m.hp < m.maxHp) m.hp = Math.min(m.maxHp, m.hp + Math.floor(m.maxHp * 0.1));
    }
    this.events.push({ t: 'linkBurst', side: sideId, dmg: totalDmg, x: foe.x, z: foe.z, members });
    this.events.push({ t: 'hit', from: act.id, to: foe.id, dmg: totalDmg, eff: 2, crit: true, x: foe.x, z: foe.z, type: act.types[0], combo: '星晶リンク！' });
    if (foe.hp <= 0) this.faint(foe);
    return true;
  }

  /** アシスト召喚／ヌシ戦2体共闘（world.tactic に従う AI 仲間を呼び出す） */
  summonAssist(sideId: number, bossCoop = false): boolean {
    const s = this.sides[sideId];
    if (!s || s.mode !== 'tag') return false;
    const act = this.active(s);
    if (!act || !this.alive(act)) return false;
    if ((s.allyActorId ?? -1) >= 0) {
      const cur = this.actors[s.allyActorId!];
      if (cur && cur.onField && !cur.fainted) return false;
      s.allyActorId = -1;
    }
    if (!bossCoop && (s.assistCd ?? 0) > 0) return false;
    // アクティブ以外の元気な控えを1体選ぶ
    let helper: Actor | null = null;
    for (const ti of this.swapTargets(s)) {
      const cand = this.actors[s.party[s.tag[ti]]];
      if (cand && !cand.fainted && !cand.onField) { helper = cand; break; }
    }
    if (!helper) {
      for (const id of s.party) {
        const cand = this.actors[id];
        if (cand && cand !== act && !cand.fainted && !cand.onField) { helper = cand; break; }
      }
    }
    if (!helper) return false;
    helper.isAlly = true;
    helper.assistTimer = bossCoop ? -1 : 12 * HZ;
    helper.onField = true;
    helper.state = 'enter'; helper.t = 0;
    helper.x = act.x + 2.2; helper.z = act.z + 1.4;
    this.ground.pushOut(helper, helper.radius);
    helper.fx = act.fx; helper.fz = act.fz;
    if (!helper.ai) helper.ai = aiCreate(rngInt(this.rng, 1, 0x7fffffff), 2);
    s.allyActorId = helper.id;
    s.assistCd = bossCoop ? 0 : 18 * HZ;
    this.events.push({ t: 'assist', id: helper.id, species: helper.species.id });
    this.triggerEnterAbility(helper);
    return true;
  }

  private dismissAlly(s: Side): void {
    if ((s.allyActorId ?? -1) < 0) return;
    const al = this.actors[s.allyActorId!];
    if (al && al.isAlly) {
      al.isAlly = false;
      al.assistTimer = 0;
      al.onField = false;
      al.attack = null;
      if (!al.fainted) al.state = 'bench';
    }
    s.allyActorId = -1;
  }

  private applyHazard(a: Actor, h: Hazard): void {
    if (h.hitIds.includes(a.id)) return;
    h.hitIds.push(a.id);
    if (h.kind === 'rock') {
      if (a.ability === 'levitate') return;
      const eff = effectiveness('rock', a.types);
      const dmg = Math.max(1, Math.floor(a.maxHp * 0.08 * Math.max(0.5, eff)));
      a.hp = Math.max(1, a.hp - dmg);
      this.events.push({ t: 'hit', from: h.owner, to: a.id, dmg, eff, crit: false, x: a.x, z: a.z, type: 'rock', combo: 'いわのわな！' });
    } else if (h.kind === 'poison') {
      this.addStatus(a, 'psn', 65);
    } else if (h.kind === 'ice') {
      this.addStatus(a, 'frz', 55);
      this.boost(a, 'spe', -1);
    } else if (h.kind === 'web') {
      this.addStatus(a, 'par', 45);
      this.boost(a, 'spe', -1);
    }
  }

  private stepHazards(): void {
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      if (--h.left <= 0) { this.hazards.splice(i, 1); continue; }
      for (const a of this.actors) {
        if (!this.alive(a) || a.side === h.side || a.state === 'dodge') continue;
        if (dist(a.x, a.z, h.x, h.z) <= h.radius + a.radius) this.applyHazard(a, h);
      }
    }
  }

  private stepFieldZones(): void {
    for (let i = this.fieldZones.length - 1; i >= 0; i--) {
      const f = this.fieldZones[i];
      if (--f.left <= 0) { this.fieldZones.splice(i, 1); continue; }
      if (f.kind === 'grass' && this.frame % 120 === 0) {
        for (const a of this.actors) {
          if (!this.alive(a) || a.hp >= a.maxHp) continue;
          if (dist(a.x, a.z, f.x, f.z) <= f.radius) {
            const amt = Math.max(1, Math.floor(a.maxHp * 0.04));
            a.hp = Math.min(a.maxHp, a.hp + amt);
            this.events.push({ t: 'heal', id: a.id, amount: amt });
          }
        }
      }
    }
  }

  private activeFieldAt(x: number, z: number): FieldZone | undefined {
    for (const f of this.fieldZones) if (dist(x, z, f.x, f.z) <= f.radius) return f;
    return undefined;
  }

  /** a に 当たりそうな 攻撃（いまの 位置の まま なら）。within フレーム 以内の もの */
  threatsAgainst(a: Actor, within: number): Threat[] {
    const out: Threat[] = [];
    for (const e of this.actors) {
      if (!e.onField || e.state !== 'attack' || !e.attack || !this.hostile(a, e)) continue;
      const inst = e.attack, m = inst.move, sh = m.shape;
      if (sh.kind === 'self' || sh.kind === 'guard' || sh.kind === 'trap' || sh.kind === 'field' || inst.hit.includes(a.id)) continue;
      const rem = m.startup - e.t;
      const rx = a.x - e.x, rz = a.z - e.z;
      const d = len(rx, rz);
      const along = rx * inst.dx + rz * inst.dz;
      const perp = Math.abs(rx * inst.dz - rz * inst.dx);
      let frames = -1;
      if (rem >= 0) {
        if (sh.kind === 'arc') {
          const reach = sh.range + e.radius + a.radius + (m.stepIn ?? 0);
          if (d <= reach && (d < 0.001 || along / d >= cosDeg(sh.halfDeg) || d <= e.radius + a.radius + 0.3)) frames = rem;
        } else if (sh.kind === 'ring') {
          if (d <= sh.radius + a.radius) frames = rem;
        } else if (sh.kind === 'beam') {
          if (along >= -a.radius && along <= sh.length + a.radius && perp <= sh.width / 2 + a.radius) frames = rem;
        } else if (sh.kind === 'dash') {
          if (along >= -a.radius && along <= sh.dist + e.radius + a.radius && perp <= sh.width / 2 + a.radius + e.radius * 0.5) {
            frames = rem + Math.floor(Math.max(0, along - e.radius - a.radius) / (sh.dist / m.active));
          }
        } else if (sh.kind === 'spot') {
          if (dist(a.x, a.z, inst.ax, inst.az) <= sh.radius + a.radius * 0.5) frames = rem;
        } else if (sh.kind === 'shot') {
          if (along >= 0 && along <= sh.range && perp <= sh.radius + a.radius + along * 0.12 * ((sh.count ?? 1) > 1 ? 1 : 0)) {
            frames = rem + Math.floor(along / (sh.speed / HZ));
          }
        }
      } else if (sh.kind === 'dash' && e.t <= m.startup + m.active) {
        if (along >= -a.radius && along <= sh.dist && perp <= sh.width / 2 + a.radius + e.radius * 0.5) {
          frames = Math.floor(Math.max(0, along - e.radius - a.radius) / (sh.dist / m.active));
        }
      }
      if (frames >= 0 && frames <= within) out.push({ id: inst.id, type: m.type, frames, age: e.t });
    }
    for (const s of this.shots) {
      if (s.inst.hit.includes(a.id)) continue;
      const owner = this.actors[s.owner];
      if (!this.hostile(a, owner)) continue;
      const rx = a.x - s.x, rz = a.z - s.z;
      const along = rx * s.dx + rz * s.dz;
      if (along < 0 || along > s.left) continue;
      const perp = Math.abs(rx * s.dz - rz * s.dx);
      if (perp > s.radius + a.radius) continue;
      const frames = Math.floor(along / (s.speed / HZ));
      if (frames <= within) out.push({ id: s.inst.id, type: s.inst.move.type, frames, age: 999 });
    }
    return out;
  }

  // ── 1 体ぶん ──

  private stepActor(a: Actor): void {
    const s = this.sides[a.side];
    const isPlayer = a.side === 0;
    const comboCdMul = (s.comboHits ?? 0) >= 10 ? 1.15 : 1;
    const relicCdMul = isPlayer && this.hasRelic('relic_cd') ? 1.15 : 1;
    const cw = this.currentWeather();
    const weatherAbMul = (cw === 'rain' && a.ability === 'swift_swim') || (cw === 'sunny' && a.ability === 'chlorophyll') ? 1.18 : 1;
    // 時間で 変わる もの
    const cdStep = a.cdRate * (a.status === 'par' ? 0.8 : 1) * comboCdMul * relicCdMul * weatherAbMul;
    for (let i = 0; i < a.cd.length; i++) if (a.cd[i] > 0) a.cd[i] = Math.max(0, a.cd[i] - cdStep);
    if (a.dodges < TUNE.dodgeCharges) {
      a.dodgeRegen += a.cdRate * (isPlayer && this.hasRelic('relic_dodge') ? (this.hasSynergy('syn_phantom') ? 1.4 : 1.25) : 1);
      if (a.dodgeRegen >= TUNE.dodgeRegen) { a.dodgeRegen = 0; a.dodges++; }
    }
    if (a.invul > 0) a.invul--;
    if (a.staggerImmune > 0) a.staggerImmune--;
    if (a.counterT > 0) a.counterT--;
    if (a.breakResist > 0) a.breakResist--;
    if ((a.guardFrames ?? 0) > 0) a.guardFrames!--;
    if ((a.justGuardWindow ?? 0) > 0) a.justGuardWindow!--;
    if (a.bufT > 0 && --a.bufT === 0) a.buf = 0;
    if (a.statusResist > 0) a.statusResist--;

    // アシスト仲間のタイマー（-1 はヌシ共闘で戦闘終了まで維持）
    if (a.isAlly && (a.assistTimer ?? 0) > 0) {
      a.assistTimer!--;
      if (a.assistTimer === 0) {
        this.dismissAlly(s);
        return;
      }
    }

    if (a.state !== 'break' && a.state !== 'faint') {
      if (a.poiseDelay > 0) a.poiseDelay--;
      else if (a.poise < a.maxPoise) a.poise = Math.min(a.maxPoise, a.poise + (a.maxPoise * TUNE.poiseRegenPerSec) / HZ);
    }
    for (const k of BOOST_KEYS) {
      if (a.boosts[k] !== 0 && --a.boostT[k] <= 0) {
        a.boosts[k] += a.boosts[k] > 0 ? -1 : 1;
        a.boostT[k] = TUNE.boostFrames;
      }
    }
    if (a.status && a.state !== 'faint') {
      if (a.status === 'brn' || a.status === 'psn') {
        const perTurn = a.status === 'brn' ? 1 / 16 : 1 / 8;
        if (this.frame % HZ === 0) {
          a.hp = Math.max(1, a.hp - Math.max(1, Math.floor((a.maxHp * perTurn * HZ) / TUNE.turnFrames)));
        }
      }
      if (a.side === 0 && a.bond >= 65 && this.frame % 180 === 0 && hash2(a.id, this.frame, 773) % 100 < 30) {
        a.status = null; a.statusResist = TUNE.statusResistFrames;
        this.events.push({ t: 'bond', id: a.id, kind: 'cure' });
      } else if (--a.statusT <= 0) { a.status = null; a.statusResist = TUNE.statusResistFrames; }
    }
    for (const k of ALL_STATUSES) if (a.buildup[k] > 0) a.buildup[k] = Math.max(0, a.buildup[k] - 4 / HZ);

    // 継続回復もちもの＆レリック
    if (this.mode === 'battle' && !a.fainted) {
      if (a.heldItem === 'leftovers' && a.hp < a.maxHp && this.frame % 180 === 0) {
        const amt = Math.max(1, Math.floor(a.maxHp * 0.04));
        a.hp = Math.min(a.maxHp, a.hp + amt);
        this.events.push({ t: 'heal', id: a.id, amount: amt });
      }
      if (isPlayer && this.hasRelic('relic_regen') && a.hp < a.maxHp && this.frame % 240 === 0) {
        const amt = Math.max(1, Math.floor(a.maxHp * (this.hasSynergy('syn_fortress') ? 0.07 : 0.05)));
        a.hp = Math.min(a.maxHp, a.hp + amt);
        this.events.push({ t: 'heal', id: a.id, amount: amt });
      }
    }

    // 全モンスター標準のガード／ジャストガード
    if (this.mode === 'battle' && a.state === 'idle' && (a.pressed & BTN.GUARD) && (a.guardFrames ?? 0) <= 0) {
      a.guardFrames = 26;
      a.justGuardWindow = 12;
    }

    // 押した ボタンを 先行うけつけに 入れる
    const want = a.pressed & ACTION_MASK;
    if (want) {
      let b = 0;
      if (want & BTN.DODGE) b = BTN.DODGE;
      else {
        for (const mb of MOVE_BTNS) if (want & mb) { b = mb; break; }
        if (!b) b = BTN.ATTACK;
      }
      a.buf = b; a.bufT = TUNE.bufferFrames;
    }

    a.t++;
    a.moving = 0;
    // ねむり中は行動停止（被弾で即覚醒＋1.35倍）
    if (a.status === 'slp' && a.state === 'idle') return;
    switch (a.state) {
      case 'idle':
        if (!this.tryAct(a, false)) this.walk(a);
        break;
      case 'attack':
        this.stepAttack(a);
        break;
      case 'dodge': {
        const v = TUNE.dodgeDist / TUNE.dodgeFrames;
        // はじめが 速く、おわりが 遅い
        const k = a.t <= TUNE.dodgeInvul ? 1.45 : 0.45;
        this.moveBy(a, a.ddx * v * k, a.ddz * v * k, a.radius);
        if (a.t >= TUNE.dodgeFrames) { a.state = 'idle'; a.t = 0; }
        break;
      }
      case 'stagger':
        if (a.t >= TUNE.staggerFrames) { a.state = 'idle'; a.t = 0; a.staggerImmune = TUNE.staggerImmune; }
        break;
      case 'break':
        if (a.t >= (a.boss ? TUNE.breakFramesBoss : TUNE.breakFrames)) {
          a.state = 'idle'; a.t = 0; a.poise = a.maxPoise; a.breakResist = TUNE.breakResistFrames;
        }
        break;
      case 'enter':
        if (a.t >= TUNE.swapEnterFrames) { a.state = 'idle'; a.t = 0; }
        break;
      default:
        break;
    }
  }

  private walk(a: Actor): void {
    const inp = a.input;
    let m = len(inp.mx, inp.mz);
    if (m < 0.05) return;
    let nx = inp.mx / m, nz = inp.mz / m;
    if ((a.guardFrames ?? 0) > 0) m *= 0.35;
    // こんらん：移動方向がゆらぐ
    if (a.status === 'cnf') {
      const wob = sinDeg((this.frame * 7 + a.id * 43) % 360) * 0.65;
      const c = Math.sqrt(Math.max(0, 1 - wob * wob));
      const rx = nx * c - nz * wob, rz = nx * wob + nz * c;
      nx = rx; nz = rz;
    }
    if (m > 1.15) m = 1.15;
    let sp = (a.speed * m) / HZ;
    const cw = this.currentWeather();
    if ((cw === 'rain' && a.ability === 'swift_swim') || (cw === 'sunny' && a.ability === 'chlorophyll')) sp *= 1.18;
    if (a.status === 'par') sp *= 0.7;
    if (a.status === 'frz') sp *= 0.62;
    sp *= 1 + 0.06 * a.boosts.spe;
    this.moveBy(a, nx * sp, nz * sp, a.radius);
    this.turn(a, nx, nz, 0.3);
    a.moving = m;
  }

  private turn(a: Actor, nx: number, nz: number, rate: number): void {
    const fx = a.fx + (nx - a.fx) * rate, fz = a.fz + (nz - a.fz) * rate;
    const l = len(fx, fz);
    if (l > 0.001) { a.fx = fx / l; a.fz = fz / l; } else { a.fx = nx; a.fz = nz; }
  }

  private moveBy(p: { x: number; z: number }, dx: number, dz: number, r = 0.5, mode: 'land' | 'water' | 'fly' = 'land', airborne = false): void {
    const g = this.ground;
    const ok = (x: number, z: number): boolean => {
      if (mode === 'fly') return g.flyWalkable ? g.flyWalkable(x, z) : true;
      if (mode === 'water') return g.waterWalkable ? g.waterWalkable(x, z) : g.walkable(x, z);
      return g.walkable(x, z);
    };
    const nx = p.x + dx, nz = p.z + dz;
    if (ok(nx, nz)) { p.x = nx; p.z = nz; }
    else if (ok(nx, p.z)) p.x = nx;
    else if (ok(p.x, nz)) p.z = nz;
    if (!airborne) g.pushOut(p, r);
  }

  /** 先行うけつけ（と 押しっぱなしの 攻撃）から 行動を 始める */
  private tryAct(a: Actor, inAttack: boolean): boolean {
    const b = a.buf;
    if (b === BTN.DODGE) {
      if (a.dodges <= 0) return false;
      a.buf = 0;
      this.beginDodge(a);
      return true;
    }
    for (let i = 0; i < MOVE_BTNS.length; i++) {
      if (b !== MOVE_BTNS[i]) continue;
      a.buf = 0;
      const mv = a.moves[i];
      if (!mv || a.cd[i] > 0) return false;
      if (a.bossPart?.broken && i === a.bossPart.sealedSlot) return false;
      if (a.lockedMoveSlot !== undefined && i !== a.lockedMoveSlot) return false;
      this.beginAttack(a, mv, i);
      return true;
    }
    if (b === BTN.ATTACK || a.input.buttons & BTN.ATTACK) {
      if (b === BTN.ATTACK) a.buf = 0;
      const next = inAttack && a.combo > 0 && a.combo < a.basic.length ? a.combo : 0;
      this.beginAttack(a, a.basic[next], -1);
      a.combo = next + 1;
      return true;
    }
    return false;
  }

  private beginDodge(a: Actor): void {
    const inp = a.input;
    const m = len(inp.mx, inp.mz);
    if (m > 0.2) { a.ddx = inp.mx / m; a.ddz = inp.mz / m; a.fx = a.ddx; a.fz = a.ddz; }
    else { a.ddx = -a.fx; a.ddz = -a.fz; } // 入力が なければ 後ろへ
    a.state = 'dodge'; a.t = 0; a.attack = null; a.combo = 0;
    a.invul = Math.max(a.invul, TUNE.dodgeInvul);
    a.dodges--;
    this.events.push({ t: 'dodge', id: a.id, just: false });
  }

  private target(a: Actor): Actor | null {
    const t = a.input.target;
    if (t < 0 || t >= this.actors.length) return null;
    const e = this.actors[t];
    return this.alive(e) && this.hostile(a, e) ? e : null;
  }

  private aim(a: Actor, inst: AttackInst): void {
    const tg = this.target(a);
    const sh = inst.move.shape;
    if (tg) {
      const d = dist(a.x, a.z, tg.x, tg.z);
      if (d > 0.01 && d < 40) { a.fx = (tg.x - a.x) / d; a.fz = (tg.z - a.z) / d; }
      if (sh.kind === 'spot') {
        const k = d > sh.range ? sh.range / d : 1;
        inst.ax = a.x + (tg.x - a.x) * k; inst.az = a.z + (tg.z - a.z) * k;
      }
    } else if (sh.kind === 'spot') {
      const r = Math.min(sh.range, 6);
      inst.ax = a.x + a.fx * r; inst.az = a.z + a.fz * r;
    }
    inst.dx = a.fx; inst.dz = a.fz;
  }

  private beginAttack(a: Actor, move: ActionMove, slot: number): void {
    const inp = a.input;
    const m = len(inp.mx, inp.mz);
    if (m > 0.3 && !this.target(a)) { a.fx = inp.mx / m; a.fz = inp.mz / m; }
    const inst: AttackInst = { id: ++this.seq, move, slot, dx: a.fx, dz: a.fz, ax: a.x, az: a.z, hit: [] };
    a.state = 'attack'; a.t = 0; a.attack = inst;
    if (slot !== -1) a.combo = 0;
    this.aim(a, inst);
    if (slot >= 0) {
      a.cd[slot] = move.cooldown;
      if (a.heldItem === 'choice_band' || a.heldItem === 'choice_specs') {
        a.lockedMoveSlot = slot;
      }
    }
    // ガード技は発生瞬間から構え開始（先頭 14F がジャストガード受付）
    if (move.shape.kind === 'guard') {
      a.guardFrames = move.shape.frames;
      a.justGuardWindow = 14;
    }
    this.events.push({ t: 'attack', id: a.id, slot, move: move.id });
  }

  private stepAttack(a: Actor): void {
    const inst = a.attack!, m = inst.move, sh = m.shape;
    const t = a.t;
    const total = m.startup + m.active + m.recovery;
    if (t <= m.startup) {
      // 発生の はじめの うちは 相手を 追う（おわりの 10 フレームは 向きを 固定。避ける 余地）
      if (t <= m.startup - Math.min(10, Math.floor(m.startup / 2))) this.aim(a, inst);
      if (m.stepIn && t > m.startup - 8) {
        const tg = this.target(a);
        const near = tg ? dist(a.x, a.z, tg.x, tg.z) - a.radius - tg.radius : 99;
        if (near > 0.6) this.moveBy(a, inst.dx * (m.stepIn / 8), inst.dz * (m.stepIn / 8), a.radius);
      }
      // 通常攻撃の 出はじめは 回避で 切り上げられる
      if (m.combo && a.buf === BTN.DODGE && a.dodges > 0) this.tryAct(a, true);
      return;
    }
    if (t === m.startup + 1) this.fire(a, inst);
    if (t <= m.startup + m.active) {
      if (sh.kind === 'dash') this.moveBy(a, inst.dx * (sh.dist / m.active), inst.dz * (sh.dist / m.active), a.radius);
      if (sh.kind === 'arc' || sh.kind === 'ring' || sh.kind === 'beam' || sh.kind === 'dash') this.meleeHits(a, inst);
      return;
    }
    const rec = t - m.startup - m.active;
    if (rec >= (m.cancelFrom ?? m.recovery) && this.tryAct(a, true)) return;
    if (t >= total) {
      a.state = 'idle'; a.t = 0; a.attack = null;
      if (m.combo && m.combo >= a.basic.length) a.combo = 0;
    }
  }

  /** 当たりが 出る 最初の フレームに 1 度だけ */
  private fire(a: Actor, inst: AttackInst): void {
    const m = inst.move, sh = m.shape;
    if (sh.kind === 'shot') {
      const n = sh.count ?? 1, spread = sh.spreadDeg ?? 0;
      for (let i = 0; i < n; i++) {
        const deg = n === 1 ? 0 : (i - (n - 1) / 2) * spread;
        const c = cosDeg(deg), s = sinDeg(deg);
        const dx = inst.dx * c - inst.dz * s, dz = inst.dx * s + inst.dz * c;
        this.shots.push({
          id: ++this.shotSeq, owner: a.id, side: a.side, inst,
          x: a.x + dx * (a.radius + 0.2), z: a.z + dz * (a.radius + 0.2), dx, dz,
          speed: sh.speed, radius: sh.radius, left: sh.range,
        });
      }
    } else if (sh.kind === 'spot') {
      this.events.push({ t: 'spot', x: inst.ax, z: inst.az, radius: sh.radius, type: m.type });
      for (const e of this.actors) {
        if (!this.alive(e) || !this.hostile(a, e)) continue;
        if (dist(e.x, e.z, inst.ax, inst.az) <= sh.radius + e.radius * 0.5) this.applyHit(a, inst, e);
      }
    } else if (sh.kind === 'ring') {
      this.events.push({ t: 'ring', x: a.x, z: a.z, radius: sh.radius, type: m.type });
    } else if (sh.kind === 'trap') {
      const tx = a.x + inst.dx * 2.2, tz = a.z + inst.dz * 2.2;
      if (this.hazards.length >= 6) this.hazards.shift();
      this.hazards.push({
        id: ++this.hazardSeq, side: a.side, owner: a.id, kind: sh.trapKind,
        x: tx, z: tz, radius: sh.radius, left: sh.duration, hitIds: [],
      });
      this.events.push({ t: 'hazard', kind: sh.trapKind, x: tx, z: tz, radius: sh.radius });
    } else if (sh.kind === 'field') {
      if (this.fieldZones.length >= 3) this.fieldZones.shift();
      this.fieldZones.push({
        id: ++this.fieldSeq, side: a.side, kind: sh.fieldKind,
        x: a.x, z: a.z, radius: sh.radius, left: sh.duration,
      });
      this.events.push({ t: 'fieldZone', kind: sh.fieldKind, x: a.x, z: a.z, radius: sh.radius });
    } else if (sh.kind === 'guard') {
      a.guardFrames = Math.max(a.guardFrames ?? 0, sh.frames);
      a.justGuardWindow = Math.max(a.justGuardWindow ?? 0, 14);
      for (const ef of m.effects ?? []) {
        if (ef.kind === 'boost' && ef.who === 'self') this.boost(a, ef.stat, ef.stages);
      }
    } else if (sh.kind === 'self') {
      for (const ef of m.effects ?? []) {
        if (ef.kind === 'heal') {
          const amt = Math.min(a.maxHp - a.hp, Math.floor(a.maxHp * ef.frac));
          a.hp += amt;
          this.events.push({ t: 'heal', id: a.id, amount: amt });
        } else if (ef.kind === 'boost' && ef.who === 'self') this.boost(a, ef.stat, ef.stages);
        else if (ef.kind === 'weather') {
          this.weatherOverride = ef.weather;
          this.weatherOverrideT = ef.frames ?? 30 * HZ;
          this.events.push({ t: 'weather', weather: ef.weather });
        }
      }
    }
  }

  private meleeHits(a: Actor, inst: AttackInst): void {
    const m = inst.move, sh = m.shape;
    for (const e of this.actors) {
      if (!this.alive(e) || !this.hostile(a, e) || inst.hit.includes(e.id)) continue;
      const rx = e.x - a.x, rz = e.z - a.z;
      const d = len(rx, rz);
      let hit = false;
      if (sh.kind === 'arc') {
        hit = d <= sh.range + a.radius + e.radius
          && (d <= a.radius + e.radius + 0.3 || (rx * inst.dx + rz * inst.dz) / d >= cosDeg(sh.halfDeg));
      } else if (sh.kind === 'ring') {
        hit = d <= sh.radius + e.radius;
      } else if (sh.kind === 'beam') {
        const along = rx * inst.dx + rz * inst.dz, perp = Math.abs(rx * inst.dz - rz * inst.dx);
        hit = along >= -e.radius && along <= sh.length + e.radius && perp <= sh.width / 2 + e.radius;
      } else if (sh.kind === 'dash') {
        hit = d <= sh.width / 2 + a.radius * 0.6 + e.radius;
      }
      if (hit) this.applyHit(a, inst, e);
    }
  }

  private stepShots(): void {
    const shots = this.shots;
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      const v = s.speed / HZ;
      s.x += s.dx * v; s.z += s.dz * v; s.left -= v;
      let gone = s.left <= 0;
      if (!gone) {
        const owner = this.actors[s.owner];
        for (const e of this.actors) {
          if (!this.alive(e) || !this.hostile(owner, e) || s.inst.hit.includes(e.id)) continue;
          if (dist(s.x, s.z, e.x, e.z) <= s.radius + e.radius) {
            this.applyHit(owner, s.inst, e);
            gone = true;
            break;
          }
        }
      }
      if (gone) { shots[i] = shots[shots.length - 1]; shots.pop(); }
    }
  }

  // ── 当たった ──

  private applyHit(att: Actor, inst: AttackInst, def: Actor): void {
    const m = inst.move;
    inst.hit.push(def.id);
    if (def.invul > 0) {
      if (def.state === 'dodge') {
        // ジャスト回避：クールダウンが 少し 縮み、カウンター受付時間が 発生する（DESIGN §4.7）
        for (let i = 0; i < def.cd.length; i++) def.cd[i] = Math.max(0, def.cd[i] - TUNE.justDodgeCdCut);
        def.counterT = TUNE.justDodgeCounterFrames;
        const ds = this.sides[def.side];
        ds.linkGauge = Math.min(100, (ds.linkGauge ?? 0) + 12);
        this.events.push({ t: 'dodge', id: def.id, just: true });
      }
      return;
    }

    // ガード／ジャストガード判定（ガード不可技・怒りボス大技はジャストガードか回避のみ有効）
    const isUnblockable = !!m.unblockable || (att.boss && !!att.enraged && m.power >= 90);
    let normalGuarded = false;
    if ((def.guardFrames ?? 0) > 0 && m.category !== 'status') {
      const just = (def.justGuardWindow ?? 0) > 0;
      if (!isUnblockable || just) {
        const ds = this.sides[def.side];
        this.events.push({ t: 'guard', id: def.id, just });
        if (just) {
          if (this.sides[def.side].mode === 'herd' && !def.engaged) this.engageGroup(def);
          def.counterT = TUNE.justDodgeCounterFrames;
          ds.linkGauge = Math.min(100, (ds.linkGauge ?? 0) + 18);
          if (att.state !== 'break') {
            const reflect = Math.floor(att.maxPoise * (def.side === 0 && this.hasRelic('relic_guard') ? 0.5 : 0.35));
            att.poise = Math.max(0, att.poise - reflect);
            if (att.poise <= 0) {
              att.state = 'break'; att.t = 0; att.attack = null; att.combo = 0;
              this.events.push({ t: 'break', id: att.id });
              if (def.ability === 'break_rush') {
                ds.swapCd = 0;
                this.events.push({ t: 'ability', id: def.id, ability: 'break_rush', label: ABILITY_DEFS.break_rush.name });
              }
            }
          }
          return;
        }
        normalGuarded = true;
      }
    }

    // 攻められた 野生は 戦いに 入る
    if (this.sides[def.side].mode === 'herd' && !def.engaged) this.engageGroup(def);

    // とくせいによる属性無効・吸収
    if (def.ability === 'levitate' && m.type === 'ground') {
      this.events.push({ t: 'immune', to: def.id });
      this.events.push({ t: 'ability', id: def.id, ability: 'levitate', label: ABILITY_DEFS.levitate.name });
      return;
    }
    if (def.ability === 'water_absorb' && m.type === 'water') {
      const heal = Math.max(1, Math.floor(def.maxHp * 0.12));
      def.hp = Math.min(def.maxHp, def.hp + heal);
      this.events.push({ t: 'heal', id: def.id, amount: heal });
      this.events.push({ t: 'ability', id: def.id, ability: 'water_absorb', label: ABILITY_DEFS.water_absorb.name });
      return;
    }
    if (def.ability === 'volt_absorb' && m.type === 'electric') {
      const heal = Math.max(1, Math.floor(def.maxHp * 0.12));
      def.hp = Math.min(def.maxHp, def.hp + heal);
      this.events.push({ t: 'heal', id: def.id, amount: heal });
      this.events.push({ t: 'ability', id: def.id, ability: 'volt_absorb', label: ABILITY_DEFS.volt_absorb.name });
      return;
    }
    if (def.ability === 'flash_fire' && m.type === 'fire') {
      def.flashFire = true;
      this.events.push({ t: 'ability', id: def.id, ability: 'flash_fire', label: ABILITY_DEFS.flash_fire.name });
      return;
    }

    const eff = effectiveness(m.type, def.types);
    if (eff === 0) { this.events.push({ t: 'immune', to: def.id }); return; }

    const attSide = this.sides[att.side];
    const isPlayerAtt = att.side === 0;
    const isPlayerDef = def.side === 0;
    const cw = this.currentWeather();
    const fz = this.activeFieldAt(def.x, def.z);

    // レリック「みかわし」：12%回避
    if (isPlayerDef && this.hasRelic('relic_evade') && rngNext(this.rng) < 0.12) {
      this.events.push({ t: 'dodge', id: def.id, just: false });
      return;
    }

    const isStatusZero = m.category === 'status' && m.power === 0;
    const critBonus = (att.side === 0 && att.bond >= 40 ? 0.05 : 0)
      + (isPlayerAtt && this.hasRelic('relic_crit') ? (this.hasSynergy('syn_phantom') ? 0.18 : 0.10) : 0);
    const critP = TUNE.critChance + critBonus;
    const critRoll = isStatusZero ? 1 : def.state === 'break' ? 0 : rngNext(this.rng);
    const crit = !isStatusZero && (def.state === 'break' || critRoll < critP);
    const bondCrit = !isStatusZero && def.state !== 'break' && crit && critRoll >= TUNE.critChance && att.bond >= 40;
    const phys = m.category === 'physical';
    const isContact = m.shape.kind === 'arc' || m.shape.kind === 'dash';
    let A = (phys ? att.stats.atk : att.stats.spa) * stageMul(phys ? att.boosts.atk : att.boosts.spa);
    let D = (phys ? def.stats.def : def.stats.spd) * stageMul(phys ? def.boosts.def : def.boosts.spd);

    const lvDiff = att.level - def.level;
    const effLv = Math.abs(lvDiff) > 22 ? def.level + (lvDiff > 0 ? 22 + (lvDiff - 22) * 0.45 : -22 + (lvDiff + 22) * 0.45) : att.level;
    let dmg = isStatusZero ? 0 : Math.floor(Math.floor((Math.floor((2 * Math.max(1, effLv)) / 5 + 2) * m.power * A) / Math.max(1, D)) / 50) + 2;
    let mul = (85 + rngInt(this.rng, 0, 15)) / 100;
    if (crit) mul *= TUNE.critMul * (att.ability === 'sniper_eye' ? 1.25 : 1);
    if (att.types.includes(m.type)) mul *= att.ability === 'adaptability' ? 1.75 : TUNE.stab;
    let combo: string | undefined;
    let comboPoiseBonus = 0;
    mul *= eff * weatherMul(cw, m.type);

    // フィールド陣地の補正
    if (fz) {
      if (fz.kind === 'electric' && m.type === 'electric') mul *= 1.25;
      if (fz.kind === 'grass' && m.type === 'grass') mul *= 1.25;
      if (fz.kind === 'psychic' && m.type === 'psychic') mul *= 1.25;
      if (fz.kind === 'mist' && m.type === 'dragon') mul *= 0.5;
    }

    // 夜の生態ボーナス（ゴースト・あく・むし・フェアリー）
    if (this.nightFrac > 0.55 && (att.types.includes('ghost') || att.types.includes('dark') || att.types.includes('bug') || att.types.includes('fairy'))) {
      mul *= 1.1;
    }

    // 天候＆状態異常コンボ（決定論的コンボ）
    if (!isStatusZero) {
      if (def.status === 'brn' && m.type === 'water') {
        mul *= 1.3; combo = '蒸発コンボ！'; def.status = null; def.statusResist = TUNE.statusResistFrames;
      } else if (def.status === 'brn' && (m.type === 'grass' || m.type === 'flying')) {
        mul *= 1.25; combo = '烈風炎上！';
      } else if (def.status === 'par' && m.type === 'fire') {
        mul *= 1.3; combo = '過負荷爆発！'; def.status = null; def.statusResist = TUNE.statusResistFrames; comboPoiseBonus += 12;
      } else if (def.status === 'par' && m.type === 'water') {
        mul *= 1.25; combo = '通電水流！';
      } else if (def.status === 'psn' && m.type === 'fire') {
        mul *= 1.3; combo = '毒霧爆燃！'; def.status = null; def.statusResist = TUNE.statusResistFrames;
      } else if (def.status === 'frz' && m.type === 'fire') {
        mul *= 1.35; combo = '融解爆発！'; def.status = null; def.statusResist = TUNE.statusResistFrames; comboPoiseBonus += 12;
      } else if (def.status === 'slp') {
        mul *= 1.35; combo = 'ねおき直撃！'; def.status = null; def.statusResist = TUNE.statusResistFrames;
      } else if (cw === 'snow' && (m.type === 'fighting' || m.type === 'rock' || m.type === 'steel')) {
        mul *= 1.18; combo = '氷雪粉砕！'; comboPoiseBonus += 10;
      } else if (cw === 'rain' && m.type === 'electric') {
        mul *= 1.18; combo = '豪雨雷撃！'; comboPoiseBonus += 8;
      } else if (cw === 'sandstorm' && (m.type === 'rock' || m.type === 'ground')) {
        mul *= 1.18; combo = '砂塵粉砕！'; comboPoiseBonus += 8;
      }
    }
    const isCounter = !isStatusZero && att.counterT > 0 && m.category !== 'status';
    if (isCounter) {
      att.counterT = 0;
      mul *= 1.22;
      combo = combo ? `カウンター＋${combo}` : 'カウンター！';
    }

    // 攻撃側とくせい
    if (att.ability === 'counter_soul' && inst.slot === -2) mul *= 1.4;
    if (att.ability === 'technician' && m.power <= 50) mul *= 1.25;
    if (att.ability === 'tough_claws' && isContact) mul *= 1.2;
    if (att.ability === 'flash_fire' && att.flashFire && m.type === 'fire') mul *= 1.25;
    if (att.hp <= att.maxHp * 0.35) {
      if (att.ability === 'blaze_heart' && m.type === 'fire') mul *= 1.35;
      if (att.ability === 'torrent_heart' && m.type === 'water') mul *= 1.35;
      if (att.ability === 'overgrow_heart' && m.type === 'grass') mul *= 1.35;
    }

    // 防御側とくせい・天候・ガード軽減
    if (normalGuarded) mul *= 0.25;
    if (cw === 'snow' && def.types.includes('ice')) mul *= 0.84;
    if (cw === 'sandstorm' && def.types.includes('rock') && !phys) mul *= 0.84;
    if (def.ability === 'thick_fat' && (m.type === 'fire' || m.type === 'ice')) mul *= 0.65;

    // もちもの・レリック・シナジー補正
    if (phys && att.heldItem === 'power_band') mul *= 1.15;
    if (!phys && att.heldItem === 'wise_glasses') mul *= 1.15;
    if (phys && att.heldItem === 'choice_band') mul *= 1.35;
    if (!phys && att.heldItem === 'choice_specs') mul *= 1.35;
    if (att.heldItem === 'life_orb') mul *= 1.25;
    if (def.heldItem === 'focus_charm') mul *= 0.90;
    if (!phys && def.heldItem === 'assault_vest') mul *= 0.72;
    if (eff > 1 && def.heldItem === 'weakness_berry' && !def.berryUsed) {
      mul *= 0.65; def.berryUsed = true;
    }
    if (isPlayerAtt) {
      if (phys && this.hasRelic('relic_atk')) mul *= 1.18;
      if (!phys && this.hasRelic('relic_spa')) mul *= 1.18;
      if (def.boss && this.hasRelic('relic_boss')) mul *= 1.22;
      if (this.hasSynergy('syn_destroyer')) mul *= 1.15;
    }
    if (isPlayerDef && this.hasRelic('relic_def')) mul *= this.hasSynergy('syn_fortress') ? 0.765 : 0.85;
    if (phys && att.status === 'brn') mul *= 0.5;
    dmg = isStatusZero ? 0 : Math.max(1, Math.floor(dmg * mul));

    // コンボ＆星晶リンクゲージ加算
    if (!isStatusZero) {
      attSide.comboHits = (attSide.comboHits ?? 0) + 1;
      attSide.comboTimer = 210;
    }
    const linkAdd = (crit || eff > 1 || combo ? 18 : 10) * (isPlayerAtt && this.hasRelic('relic_link') ? 1.5 : 1);
    attSide.linkGauge = Math.min(100, (attSide.linkGauge ?? 0) + linkAdd);

    if (!isStatusZero) {
      // 不屈の芯／きあいのタスキ／絆の根性（HP 1 耐え）
      if (def.ability === 'sturdy' && !def.sturdyUsed && def.hp >= def.maxHp * 0.95 && def.hp - dmg <= 0) {
        dmg = Math.max(1, def.hp - 1);
        def.hp = 1; def.sturdyUsed = true;
        this.events.push({ t: 'hit', from: att.id, to: def.id, dmg, eff, crit, x: def.x, z: def.z, type: m.type, combo });
        this.events.push({ t: 'ability', id: def.id, ability: 'sturdy', label: ABILITY_DEFS.sturdy.name });
      } else if (def.heldItem === 'focus_sash' && !def.sashUsed && def.hp >= def.maxHp * 0.85 && def.hp - dmg <= 0) {
        dmg = Math.max(1, def.hp - 1);
        def.hp = 1; def.sashUsed = true;
        this.events.push({ t: 'hit', from: att.id, to: def.id, dmg, eff, crit, x: def.x, z: def.z, type: m.type, combo });
        this.events.push({ t: 'sash', id: def.id });
      } else if (def.side === 0 && def.bond >= 90 && !def.bondUsed && def.hp > 1 && def.hp - dmg <= 0) {
        dmg = Math.max(1, def.hp - 1);
        def.hp = 1; def.bondUsed = true;
        this.events.push({ t: 'hit', from: att.id, to: def.id, dmg, eff, crit, x: def.x, z: def.z, type: m.type, combo });
        this.events.push({ t: 'bond', id: def.id, kind: 'endure' });
      } else {
        def.hp = Math.max(0, def.hp - dmg);
        this.events.push({ t: 'hit', from: att.id, to: def.id, dmg, eff, crit, x: def.x, z: def.z, type: m.type, combo });
      }
      if (bondCrit) this.events.push({ t: 'bond', id: att.id, kind: 'crit' });

      // 吸血レリック
      if (isPlayerAtt && this.hasRelic('relic_vamp') && att.hp < att.maxHp) {
        const vamp = Math.max(1, Math.floor(dmg * 0.1));
        att.hp = Math.min(att.maxHp, att.hp + vamp);
      }

      // 接触反射とくせい
      if (isContact && att.hp > 1) {
        if (def.ability === 'static_body') this.addStatus(att, 'par', 35);
        if (def.ability === 'flame_body') this.addStatus(att, 'brn', 35);
        if (def.ability === 'poison_point') this.addStatus(att, 'psn', 35);
      }

      // いのちのしずく：攻撃成功時に HP を 6% 消費（HP 1 未満にはならない）
      if (att.heldItem === 'life_orb' && att.hp > 1) {
        att.hp = Math.max(1, att.hp - Math.max(1, Math.floor(att.maxHp * 0.06)));
      }
    }

    if (def.hp <= 0) { this.faint(def); return; }

    // ヌシ部位破壊（破壊すると封印技が1つ使えなくなり体勢を大きく削る）
    if (!isStatusZero && def.boss && def.bossPart && !def.bossPart.broken) {
      def.bossPart.hp = Math.max(0, def.bossPart.hp - dmg);
      if (def.bossPart.hp <= 0) {
        def.bossPart.broken = true;
        const sealedMove = def.moves[def.bossPart.sealedSlot]?.name;
        def.poise = Math.max(0, def.poise - Math.floor(def.maxPoise * 0.5));
        this.events.push({ t: 'partBreak', id: def.id, part: def.bossPart.name, sealedMove });
        if (def.poise <= 0 && def.state !== 'break') {
          def.state = 'break'; def.t = 0; def.attack = null; def.combo = 0;
          this.events.push({ t: 'break', id: def.id });
          if (att.ability === 'break_rush') {
            attSide.swapCd = 0;
            this.events.push({ t: 'ability', id: att.id, ability: 'break_rush', label: ABILITY_DEFS.break_rush.name });
          }
        }
      }
    }

    // ヌシ・伝説ボス 第2形態（HP 50% 以下で 怒りフェーズ＋衝撃波パルス発動！）
    if (def.boss && !def.enraged && def.hp <= def.maxHp * 0.5) {
      def.enraged = true;
      this.boost(def, 'atk', 1);
      this.boost(def, 'spa', 1);
      this.boost(def, 'spe', 1);
      def.poise = Math.min(def.maxPoise, def.poise + Math.floor(def.maxPoise * 0.4));
      this.events.push({ t: 'ring', x: def.x, z: def.z, radius: 5.5, type: def.types[0] });
      this.events.push({ t: 'enrage', id: def.id });
    }

    // 追加の 効果
    for (const ef of m.effects ?? []) {
      if (ef.kind === 'status') {
        const bMul = (isPlayerAtt && this.hasRelic('relic_status') ? 1.45 : 1) * (normalGuarded ? 0.35 : 1);
        this.addStatus(def, ef.status, Math.round(ef.build * bMul));
      } else if (ef.kind === 'boost') {
        this.boost(ef.who === 'self' ? att : def, ef.stat, ef.stages);
      } else if (ef.kind === 'heal' && dmg > 0 && att.hp < att.maxHp) {
        const hAmt = Math.max(1, Math.min(att.maxHp - att.hp, Math.floor(Math.max(dmg, att.maxHp * 0.25) * ef.frac)));
        att.hp += hAmt;
        this.events.push({ t: 'heal', id: att.id, amount: hAmt });
      }
    }

    // 体勢（弱点ブレイクボーナス：ばつぐん時は ×1.35、雨＋電気コンボ・カウンター・5連コンボ・こおり2倍削り・鉄壁の体幹）
    if (!isStatusZero && def.state !== 'break') {
      let cut = (m.poise + comboPoiseBonus) * eff * (eff > 1 ? 1.35 : 1);
      if (cw === 'rain' && m.type === 'electric') cut *= 1.3;
      if (def.status === 'frz') cut *= 2.0;
      if ((attSide.comboHits ?? 0) >= 5) cut *= 1.1;
      if (isPlayerAtt && this.hasRelic('relic_poise')) cut *= this.hasSynergy('syn_destroyer') ? 1.4 : 1.25;
      if (isCounter) cut *= 1.35;
      if (normalGuarded) cut *= 0.35;
      if (def.breakResist > 0) cut *= TUNE.breakResistMul;
      if (def.ability === 'iron_stance') cut *= 0.75;
      if (def.heldItem === 'focus_charm') cut *= 0.75;
      def.poise -= cut;
      def.poiseDelay = TUNE.poiseRegenDelay;
      if (def.poise <= 0) {
        def.poise = 0; def.state = 'break'; def.t = 0; def.attack = null; def.combo = 0;
        this.events.push({ t: 'break', id: def.id });
        if (att.ability === 'break_rush') {
          attSide.swapCd = 0;
          this.events.push({ t: 'ability', id: att.id, ability: 'break_rush', label: ABILITY_DEFS.break_rush.name });
        }
        return;
      }
      // のけぞり（大型・通常ガード中・サイコフィールド中と、のけぞらない 技の 最中は 止まらない）
      const armored = def.boss || normalGuarded || fz?.kind === 'psychic' || (def.state === 'attack' && def.attack?.move.armor);
      if (!armored && def.staggerImmune <= 0 && def.state !== 'dodge' && def.state !== 'enter'
        && (m.poise >= TUNE.staggerPoise || this.sides[def.side].mode === 'herd')) {
        def.state = 'stagger'; def.t = 0; def.attack = null; def.combo = 0;
        const d = dist(att.x, att.z, def.x, def.z);
        if (d > 0.01) this.moveBy(def, ((def.x - att.x) / d) * 0.35, ((def.z - att.z) / d) * 0.35, def.radius);
      }
    }
  }

  private boost(a: Actor, stat: BoostKey, stages: number): void {
    const before = a.boosts[stat];
    a.boosts[stat] = clamp(before + stages, -6, 6);
    a.boostT[stat] = TUNE.boostFrames;
    if (a.boosts[stat] !== before) this.events.push({ t: 'boost', id: a.id, stat, stages });
  }

  /** 状態異常は たまり値が 満ちると かかる（DESIGN §4.12） */
  private addStatus(a: Actor, st: StatusId, build: number): void {
    if (a.status || a.statusResist > 0) return;
    if (st === 'brn' && a.types.includes('fire')) return;
    if (st === 'par' && (a.types.includes('electric') || a.types.includes('ground'))) return;
    if (st === 'psn' && (a.types.includes('poison') || a.types.includes('steel'))) return;
    if (st === 'frz' && a.types.includes('ice')) return;
    const fz = this.activeFieldAt(a.x, a.z);
    if (fz?.kind === 'mist') return;
    if (fz?.kind === 'electric' && st === 'slp') return;
    a.buildup[st] += build;
    if (a.buildup[st] >= TUNE.statusThreshold) {
      a.buildup[st] = 0;
      a.status = st;
      a.statusT = st === 'slp' ? 300 : st === 'frz' ? 420 : st === 'cnf' ? 480 : TUNE.statusFrames;
      this.events.push({ t: 'status', id: a.id, status: st });
    }
  }

  private faint(a: Actor): void {
    const s = this.sides[a.side];
    const wasAlly = !!a.isAlly;
    if (wasAlly) {
      a.isAlly = false; a.assistTimer = 0;
      if (s.allyActorId === a.id) s.allyActorId = -1;
    }
    a.fainted = true; a.state = 'faint'; a.t = 0; a.attack = null; a.combo = 0; a.hp = 0;
    a.status = null; a.guardFrames = 0; a.justGuardWindow = 0;
    this.events.push({ t: 'faint', id: a.id });
    if (s.mode === 'tag') {
      if (!wasAlly) s.faintT = TUNE.faintSwapFrames;
    } else a.respawnT = TUNE.respawnFrames;
    if (a.side !== 0 && this.field) this.awardExp(a);
  }

  // ── 育成（経験値・レベル・技・進化。DESIGN §4.22） ──

  /** 相手 1 体ぶんの 経験値を、元気な 手持ち ぜんぶに 配る（場に 出ていない 仲間は 半分） */
  private awardExp(foe: Actor): void {
    const ps = this.sides[0];
    const act = this.active(ps);
    const hasCoin = ps.party.some((id) => this.actors[id]?.heldItem === 'amulet_coin');
    for (const id of ps.party) {
      const a = this.actors[id];
      if (a.fainted) continue;
      const share = a === act ? 1 : TUNE.expShare;
      const bondMul = a.bond >= 90 ? 1.1 : 1;
      if (a === act) a.bond = clamp(a.bond + 1, 0, 100);
      this.addExp(a, Math.floor(expGain(foe.species.expYield, foe.level, a.level, share) * TUNE.expK * (foe.boss ? 2 : 1) * (hasCoin ? 1.3 : 1) * bondMul));
    }
  }

  addExp(a: Actor, amount: number): void {
    if (a.level >= MAX_LEVEL || amount <= 0) return;
    a.exp += amount;
    this.events.push({ t: 'exp', id: a.id, amount });
    while (a.level < MAX_LEVEL && a.exp >= expForLevel(a.species.growth, a.level + 1)) {
      a.level++;
      this.refit(a, a.species);
      this.events.push({ t: 'levelup', id: a.id, level: a.level });
      for (const [lv, mid] of a.species.learn) {
        if (lv !== a.level || a.moves.some((m) => m.id === mid)) continue;
        const equipped = a.moves.length < 4;
        if (equipped) a.moves.push(MOVES[mid]);
        this.events.push({ t: 'learn', id: a.id, move: mid, equipped });
      }
    }
  }

  /** レベルや 種族が 変わった あと、能力を 計算しなおす（HP は 増えた ぶんだけ 増える） */
  private refit(a: Actor, sp: SpeciesDef): void {
    const stats = calcStats(sp, a.level, a.nature, a.evs);
    const wild = this.sides[a.side].mode === 'herd' && !a.boss;
    const maxHp = Math.floor(stats.hp * TUNE.hpK * (a.boss ? TUNE.bossHpK : wild ? TUNE.wildHpK : 1));
    const norm = clamp((sp.base[5] - 20) / 110, 0, 1);
    const cat = sp.base[1] >= sp.base[3] ? 'physical' : 'special';
    const swiftSpd = a.heldItem === 'swift_feather' ? 1.12 : 1;
    const swiftCd = a.heldItem === 'swift_feather' ? 1.15 : 1;
    if (!a.fainted) a.hp = Math.min(maxHp, a.hp + Math.max(0, maxHp - a.maxHp));
    a.species = sp; a.ability = sp.ability ?? abilityOf(sp); a.stats = stats; a.types = sp.types; a.maxHp = maxHp;
    a.maxPoise = Math.floor((SIZE_POISE[sp.size] + (sp.base[2] + sp.base[4]) / 6) * (a.boss ? 1.6 : 1));
    a.poise = Math.min(a.poise, a.maxPoise);
    a.basic = sp.attackStyle === 'melee' ? basicMelee(sp.types[0], cat) : basicRanged(sp.types[0], cat);
    a.swapMove = swapMoveOf(sp);
    a.radius = SIZE_RADIUS[sp.size];
    a.speed = TUNE.baseSpeed * (TUNE.speedMin + (TUNE.speedMax - TUNE.speedMin) * norm) * swiftSpd;
    a.cdRate = (TUNE.cdRateMin + (TUNE.cdRateMax - TUNE.cdRateMin) * norm) * swiftCd;
  }

  private checkEvolve(): void {
    for (const id of this.sides[0].party) {
      const a = this.actors[id];
      const evo = a.species.evo;
      if (!evo || a.fainted || a.evoLock || a.level < evo.level) continue;
      const to = SPECIES[evo.to];
      if (!to) continue;
      const from = a.species.id;
      a.attack = null; a.combo = 0;
      this.refit(a, to);
      this.events.push({ t: 'evolve', id: a.id, from, to: to.id });
      return;
    }
  }

  // ── 捕獲（DESIGN §4.21） ──

  /** 捕獲成功率のリアルタイム推定（捕獲放物線・リングの色分け用。計算は決定論） */
  estimateCaptureChance(targetId: number): { chance: number; stealth: boolean; canThrow: boolean; reason?: string } {
    const tr = this.trainer;
    const t = targetId >= 0 ? this.actors[targetId] : null;
    if (!tr || !t || !this.alive(t) || t.side === 0) return { chance: 0, stealth: false, canThrow: false, reason: 'none' };
    if (this.ballCount <= 0) return { chance: 0, stealth: false, canThrow: false, reason: 'balls' };
    if (this.sides[t.side].mode !== 'herd') return { chance: 0, stealth: false, canThrow: false, reason: 'trainer' };
    const d = dist(t.x, t.z, tr.x, tr.z);
    if (d > TUNE.ballRange) return { chance: 0, stealth: false, canThrow: false, reason: 'far' };
    if (t.boss && t.state !== 'break') return { chance: 0, stealth: false, canThrow: false, reason: 'boss' };
    const behind = (t.x - tr.x) * t.fx + (t.z - tr.z) * t.fz > 0.3 * d;
    const nightSleep = this.nightFrac > 0.55 && t.behavior === 'docile' && !t.engaged;
    const stealth = !t.engaged && !!(tr.crouching || tr.inGrass || nightSleep);
    let effBonus = (behind || stealth)
      ? this.ballBonus * (this.stealthBall ? 2.15 : 1.35)
      : this.ballBonus;
    if (nightSleep && (tr.crouching || tr.inGrass || behind)) effBonus *= 1.35;
    const a = catchValue(t.species.catchRate, t.hp, t.maxHp, effBonus, t.status, t.state === 'break', behind || stealth);
    const sc = shakeChance(a);
    return { chance: sc * sc * sc, stealth: behind || stealth, canThrow: true };
  }

  private stepBalls(input: InputFrame): void {
    const tr = this.trainer;
    if (tr && (input.buttons & BTN.BALL) && !(this.lastBall & BTN.BALL)) this.throwBall(input.target);
    this.lastBall = input.buttons;
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      const t = this.actors[b.target];
      b.t++;
      if (b.phase === 'fly') {
        if (!this.alive(t)) { this.balls.splice(i, 1); this.ballCount++; continue; }
        const k = b.t / b.dur;
        b.x = b.sx + (t.x - b.sx) * k; b.z = b.sz + (t.z - b.sz) * k;
        if (b.t < b.dur) continue;
        // 当たった：中へ 入る（背後・草むら・しのび足・夜の睡眠ステルス捕獲ボーナス）
        const behind = (t.x - b.sx) * t.fx + (t.z - b.sz) * t.fz > 0.3 * dist(t.x, t.z, b.sx, b.sz);
        const nightSleep = this.nightFrac > 0.55 && t.behavior === 'docile' && !t.engaged;
        const stealth = !t.engaged && !!(tr?.crouching || tr?.inGrass || nightSleep);
        let effBonus = (behind || stealth)
          ? b.bonus * (this.stealthBall ? 2.15 : 1.35)
          : b.bonus;
        if (nightSleep && (tr?.crouching || tr?.inGrass || behind)) effBonus *= 1.35;
        const a = catchValue(t.species.catchRate, t.hp, t.maxHp, effBonus, t.status, t.state === 'break', behind || stealth);
        b.chance = shakeChance(a);
        b.phase = 'shake'; b.t = 0; b.shakes = 0; b.x = t.x; b.z = t.z;
        if (!t.engaged) this.engageGroup(t);
        t.onField = false; t.attack = null; t.combo = 0; t.moving = 0;
        this.events.push({ t: 'ballIn', ball: b.id, target: t.id, behind, stealth });
        continue;
      }
      if (b.t < TUNE.ballShakeFrames) continue;
      b.t = 0;
      if (rngNext(this.rng) >= b.chance) {
        // 出てきた
        t.onField = true; t.state = 'idle'; t.t = 0; t.invul = TUNE.ballEscapeInvul; t.engaged = true; t.returning = false;
        this.events.push({ t: 'ballBreak', ball: b.id, target: t.id });
        this.balls.splice(i, 1);
        continue;
      }
      b.shakes++;
      this.events.push({ t: 'ballShake', ball: b.id, n: b.shakes });
      if (b.shakes < TUNE.ballShakes) continue;
      this.balls.splice(i, 1);
      this.capture(t);
    }
  }

  private lastBall = 0;

  private throwBall(targetId: number): void {
    const tr = this.trainer!;
    // 1 度に 投げられるのは 1 個（ゆれている あいだは 次を 投げない）
    if (this.balls.length > 0) return;
    if (this.ballCount <= 0) { this.events.push({ t: 'ballRefuse', reason: 'none' }); return; }
    let t: Actor | null = targetId >= 0 ? this.actors[targetId] ?? null : null;
    if (t && (!this.alive(t) || t.side === 0)) t = null;
    if (!t) {
      let bd = 1e9;
      for (const e of this.actors) {
        if (e.side === 0 || !this.alive(e)) continue;
        const d = dist(e.x, e.z, tr.x, tr.z);
        if (d < bd) { bd = d; t = e; }
      }
    }
    if (!t || dist(t.x, t.z, tr.x, tr.z) > TUNE.ballRange) { this.events.push({ t: 'ballRefuse', reason: 'far' }); return; }
    if (this.sides[t.side].mode !== 'herd') { this.events.push({ t: 'ballRefuse', reason: 'trainer' }); return; }
    // ヌシは、体勢を くずした ときだけ カプセルに 入る
    if (t.boss && t.state !== 'break') { this.events.push({ t: 'ballRefuse', reason: 'boss' }); return; }
    const d = dist(t.x, t.z, tr.x, tr.z);
    const b: Ball = {
      id: this.ballSeq++, target: t.id, x: tr.x, z: tr.z, sx: tr.x, sz: tr.z, phase: 'fly', t: 0,
      dur: clamp(Math.floor((d / TUNE.ballSpeed) * HZ), 10, 44), shakes: 0, chance: 0, bonus: this.ballBonus,
    };
    this.balls.push(b);
    this.ballCount--;
    if (d > 0.01) { tr.fx = (t.x - tr.x) / d; tr.fz = (t.z - tr.z) / d; }
    this.events.push({ t: 'ballThrow', ball: b.id, target: t.id });
  }

  private capture(t: Actor): void {
    const ps = this.sides[0];
    const hpFrac = t.hp / t.maxHp;
    // 野から いなくなる（しばらくすると、同じ 場所に 別の 個体が 出る）
    t.fainted = true; t.state = 'faint'; t.t = 40; t.hp = 0; t.onField = false; t.engaged = false;
    t.respawnT = TUNE.respawnFrames; t.status = null;
    this.awardExp(t);
    const mon: PartyMember = {
      species: t.species.id, level: t.level, moves: t.moves.map((m) => m.id), hpFrac,
      ...(t.shiny ? { shiny: true } : {}),
      ...(t.nature ? { nature: t.nature } : {}),
      ...(t.evs && EV_KEYS.some((k) => (t.evs?.[k] ?? 0) > 0) ? { evs: { ...t.evs } } : {}),
      ...(t.extraMoves?.length ? { extraMoves: [...t.extraMoves] } : {}),
    };
    const boxed = ps.party.length >= TUNE.partyMax;
    let id = -1;
    if (boxed) this.boxed.push(mon);
    else {
      const a = this.addActor(ps, mon);
      a.ai = null;
      id = a.id;
      if (ps.tag.length < 3) ps.tag.push(ps.party.length - 1);
    }
    this.events.push({ t: 'caught', id, species: t.species.id, level: t.level, boxed, shiny: t.shiny, boss: t.boss });
  }

  // ── 手持ちの 出し入れ（画面の 側から 呼ぶ。探索中だけ） ──

  /** 手持ちの いまの 状態（セーブ用） */
  exportParty(): PartyMember[] {
    return this.sides[0].party.map((id) => {
      const a = this.actors[id];
      return {
        species: a.species.id, level: a.level, exp: a.exp, moves: a.moves.map((m) => m.id),
        hpFrac: a.fainted ? 0 : a.hp / a.maxHp,
        ...(a.shiny ? { shiny: true } : {}),
        ...(a.nature ? { nature: a.nature } : {}),
        ...(a.evs && EV_KEYS.some((k) => (a.evs?.[k] ?? 0) > 0) ? { evs: { ...a.evs } } : {}),
        ...(a.extraMoves?.length ? { extraMoves: [...a.extraMoves] } : {}),
        ...(a.heldItem ? { heldItem: a.heldItem } : {}),
        ...(a.bond > 0 ? { bond: a.bond } : {}),
        ...(a.evoLock ? { evoLock: true } : {}),
        ...(a.favorite ? { favorite: true } : {}),
      };
    });
  }

  /** 手持ちの なかよし度を 増やす（キャンプふれあい・おやつ） */
  addBond(index: number, delta: number): number {
    const a = this.actors[this.sides[0].party[index]];
    if (!a) return 0;
    a.bond = clamp(a.bond + delta, 0, 100);
    return a.bond;
  }

  /** 手持ちに もちものを 持たせる／外す（以前 持っていた 道具 id を 返す） */
  setHeldItem(index: number, itemId: string | undefined): string | undefined {
    const a = this.actors[this.sides[0].party[index]];
    if (!a) return undefined;
    const prev = a.heldItem;
    a.heldItem = itemId;
    this.refit(a, a.species);
    return prev;
  }

  /** 性格ミントで 手持ちの せいかくを 変更する */
  setNature(index: number, nature: NatureId): boolean {
    const a = this.actors[this.sides[0].party[index]];
    if (!a || a.nature === nature) return false;
    a.nature = nature;
    this.refit(a, a.species);
    return true;
  }

  /** 探索中の しゃがみ・しのび足 切替（ライド中は 自動的に 解除） */
  toggleCrouch(): boolean {
    if (!this.trainer || this.mode !== 'explore' || this.rideSpecies) return false;
    this.trainer.crouching = !this.trainer.crouching;
    return this.trainer.crouching;
  }

  /** 戦闘中の パートナーAI 作戦を 切り替える */
  cycleTactic(): AiTactic {
    const order: AiTactic[] = ['aggressive', 'defensive', 'conserve'];
    const idx = order.indexOf(this.tactic);
    this.tactic = order[(idx + 1) % order.length];
    return this.tactic;
  }

  /** 手持ちの 並びを 変える（order は、いまの 並びの 位置の 列） */
  reorderParty(order: number[]): void {
    const ps = this.sides[0];
    if (order.length !== ps.party.length || this.mode !== 'explore') return;
    const was = this.active(ps);
    ps.party = order.map((i) => ps.party[i]);
    ps.party.forEach((id, i) => { this.actors[id].slot = i; });
    this.resetTag(ps);
    this.showLead(was);
  }

  /** 手持ちに 加える（預かり所から 出す・もらう） */
  addToParty(m: PartyMember): boolean {
    const ps = this.sides[0];
    if (ps.party.length >= TUNE.partyMax) return false;
    const was = this.active(ps);
    const a = this.addActor(ps, m);
    a.ai = null;
    this.resetTag(ps);
    this.showLead(was);
    return true;
  }

  /** 手持ちから 外す（預かり所へ）。外した 1 体の 状態を 返す。最後の 元気な 1 体は 外せない */
  removeFromParty(index: number): PartyMember | null {
    const ps = this.sides[0];
    if (this.mode !== 'explore' || index < 0 || index >= ps.party.length) return null;
    const a = this.actors[ps.party[index]];
    const others = ps.party.filter((id) => id !== a.id && !this.actors[id].fainted).length;
    if (others === 0) return null;
    const was = this.active(ps);
    const out = this.exportParty()[index];
    ps.party.splice(index, 1);
    ps.party.forEach((id, i) => { this.actors[id].slot = i; });
    a.onField = false; a.state = 'bench'; a.fainted = true; a.hp = 0;
    this.resetTag(ps);
    this.showLead(was === a ? null : was);
    return out;
  }

  private showLead(was: Actor | null): void {
    const ps = this.sides[0], tr = this.trainer;
    const lead = this.active(ps);
    if (was && was !== lead) { was.onField = false; was.state = 'bench'; }
    if (!lead || lead.fainted || !tr) return;
    if (!lead.onField) {
      lead.onField = true; lead.state = 'idle'; lead.t = 0; lead.attack = null;
      lead.x = was ? was.x : tr.x + 1.2; lead.z = was ? was.z : tr.z;
    }
  }

  /** 努力値を加算する（各252、合計510まで） */
  addEv(index: number, stat: keyof Stats, delta: number): boolean {
    const a = this.actors[this.sides[0].party[index]];
    if (!a || delta <= 0) return false;
    const evs: Partial<Stats> = a.evs ? { ...a.evs } : {};
    const cur = evs[stat] ?? 0;
    const total = EV_KEYS.reduce((sum, k) => sum + (evs[k] ?? 0), 0);
    if (cur >= EV_MAX_STAT || total >= EV_MAX_TOTAL) return false;
    const add = Math.min(delta, EV_MAX_STAT - cur, EV_MAX_TOTAL - total);
    if (add <= 0) return false;
    evs[stat] = cur + add;
    a.evs = evs;
    this.refit(a, a.species);
    return true;
  }

  /** 努力値をすべてリセットする */
  resetEvs(index: number): boolean {
    const a = this.actors[this.sides[0].party[index]];
    if (!a || !a.evs) return false;
    if (!EV_KEYS.some((k) => (a.evs?.[k] ?? 0) > 0)) return false;
    a.evs = undefined;
    this.refit(a, a.species);
    return true;
  }

  /** 技マシン等で技を覚えさせる */
  teachMove(index: number, moveId: string, replaceSlot?: number): boolean {
    const a = this.actors[this.sides[0].party[index]];
    const mv = MOVES[moveId];
    if (!a || !mv) return false;
    if (!a.extraMoves) a.extraMoves = [];
    if (!a.extraMoves.includes(moveId)) a.extraMoves.push(moveId);
    if (!a.moves.some((m) => m.id === moveId)) {
      if (a.moves.length < 4) a.moves.push(mv);
      else if (replaceSlot !== undefined && replaceSlot >= 0 && replaceSlot < 4) a.moves[replaceSlot] = mv;
    }
    for (let i = 0; i < a.cd.length; i++) a.cd[i] = 0;
    return true;
  }

  /** おびきエサ：野生の警戒を解き、体勢を少し削る */
  applyBait(targetId: number): boolean {
    const t = this.actors[targetId];
    if (!t || t.side === 0 || !this.alive(t) || this.sides[t.side].mode !== 'herd' || t.boss) return false;
    t.behavior = 'docile';
    t.engaged = false;
    t.poise = Math.max(1, t.poise - Math.floor(t.maxPoise * 0.3));
    return true;
  }

  /** けむりだま：ヌシ以外の野生との戦闘を離脱する */
  applySmoke(): boolean {
    if (!this.field || this.npcBattle >= 0) return false;
    let cleared = false;
    for (const e of this.actors) {
      if (e.side === 0 || !e.engaged || e.boss || this.sides[e.side].mode !== 'herd') continue;
      e.engaged = false; e.returning = true;
      cleared = true;
    }
    if (cleared) this.calmT = 40;
    return cleared;
  }

  /** 使う 技を 入れかえる（覚えている 技の 中から） */
  setMoves(index: number, moves: string[]): boolean {
    const a = this.actors[this.sides[0].party[index]];
    if (!a || moves.length === 0 || moves.length > 4) return false;
    const known = knownMoves(a.species, a.level);
    const extra = a.extraMoves ?? [];
    for (const m of moves) if ((!known.includes(m) && !extra.includes(m)) || !MOVES[m]) return false;
    a.moves = moves.map((m) => MOVES[m]);
    for (let i = 0; i < a.cd.length; i++) a.cd[i] = 0;
    return true;
  }

  /** 道具で 回復する。frac は 最大 HP に 対する 割合。revive なら 倒れた 仲間を 起こす。使えたら true */
  useHeal(index: number, frac: number, revive: boolean): boolean {
    const ps = this.sides[0];
    const a = this.actors[ps.party[index]];
    if (!a) return false;
    const before = a.hp;
    if (revive) {
      if (!a.fainted) return false;
      a.fainted = false; a.hp = Math.max(1, Math.floor(a.maxHp * frac)); a.poise = a.maxPoise;
      if (!a.onField) a.state = 'bench';
      if (this.mode === 'explore') { const was = this.active(ps); this.resetTag(ps); this.showLead(was); }
    } else {
      if (a.fainted || a.hp >= a.maxHp) return false;
      a.hp = Math.min(a.maxHp, a.hp + Math.ceil(a.maxHp * frac));
    }
    this.events.push({ t: 'heal', id: a.id, amount: Math.max(1, Math.round(a.hp - before)) });
    return true;
  }

  /** 話しかけて 始める 勝負（試練の主など） */
  challenge(npcId: number): boolean {
    const n = this.npcs[npcId];
    if (!n || n.defeated || this.npcBattle >= 0 || this.mode !== 'explore') return false;
    this.startNpcBattle(n);
    return true;
  }

  /** 重なった モンスターを 押しはなす */
  private separate(): void {
    const as = this.actors;
    for (let i = 0; i < as.length; i++) {
      const a = as[i];
      if (!this.alive(a) || a.state === 'dodge') continue;
      for (let j = i + 1; j < as.length; j++) {
        const b = as[j];
        if (!this.alive(b) || b.state === 'dodge') continue;
        const dx = b.x - a.x, dz = b.z - a.z;
        const need = a.radius + b.radius;
        const d2 = dx * dx + dz * dz;
        if (d2 >= need * need) continue;
        const d = Math.sqrt(d2);
        const push = (need - d) * 0.5;
        const nx = d > 0.0001 ? dx / d : 1, nz = d > 0.0001 ? dz / d : 0;
        // 大型は 動かない
        const wa = a.boss ? 0 : b.boss ? 2 : 1, wb = b.boss ? 0 : a.boss ? 2 : 1;
        this.moveBy(a, -nx * push * wa, -nz * push * wa, a.radius);
        this.moveBy(b, nx * push * wb, nz * push * wb, b.radius);
      }
    }
  }

  /** 倒れた あとの 処理（次を 出す・場から 下げる・決着） */
  private stepFaint(): void {
    for (const s of this.sides) {
      if (s.defeated) continue;
      if (s.mode === 'herd') {
        for (const id of s.party) {
          const a = this.actors[id];
          if (a.fainted && a.onField && a.t >= 40) { a.onField = false; a.engaged = false; }
        }
        continue;
      }
      const a = this.active(s);
      if (!a || !a.fainted) continue;
      if (s.faintT > 0) { s.faintT--; continue; }
      // 控えから タッグ枠を 補う
      const used = new Set(s.tag);
      for (let pi = 0; pi < s.party.length; pi++) {
        if (used.has(pi) || this.actors[s.party[pi]].fainted) continue;
        s.tag[s.active] = pi;
        used.add(pi);
        break;
      }
      let next = -1;
      for (let i = 0; i < s.tag.length; i++) if (!this.actors[s.party[s.tag[i]]].fainted) { next = i; break; }
      if (next < 0) { this.sideDefeated(s); continue; }
      if (this.actors[s.party[s.tag[s.active]]].fainted) {
        this.doSwap(s, next, true);
      } else {
        // 補った 1 体が そのまま 出る
        const inc = this.actors[s.party[s.tag[s.active]]];
        if (inc.isAlly) { inc.isAlly = false; inc.assistTimer = 0; }
        if (s.allyActorId === inc.id) s.allyActorId = -1;
        inc.lockedMoveSlot = undefined; inc.attack = null; inc.buf = 0;
        inc.onField = true; inc.x = a.x; inc.z = a.z; inc.fx = a.fx; inc.fz = a.fz;
        inc.state = 'enter'; inc.t = 0; inc.prevButtons = a.prevButtons;
        a.onField = false;
        this.events.push({ t: 'swap', side: s.id, from: a.id, to: inc.id, just: false, misread: false });
        this.triggerEnterAbility(inc);
        for (const h of this.hazards) {
          if (h.side !== inc.side && dist(inc.x, inc.z, h.x, h.z) <= h.radius + inc.radius) this.applyHazard(inc, h);
        }
      }
      s.swapCd = 0;
    }
  }

  private sideDefeated(s: Side): void {
    s.defeated = true;
    const a = this.active(s);
    if (a) a.onField = false;
    if (!this.field) {
      this.over = true;
      this.winner = s.id === 0 ? 1 : 0;
      this.events.push({ t: 'over', winner: this.winner });
      return;
    }
    if (s.id === 0) { this.whiteout(); return; }
    const npc = this.npcs.find((n) => n.side === s.id);
    if (npc) {
      npc.defeated = true;
      this.npcBattle = -1;
      this.events.push({ t: 'npcWin', npc: npc.id });
    }
  }

  // ── モンスターライド（陸上・水上・滑空・飛行） ──

  /** パーティ（元気な仲間）から 乗れる モンスターの 種族一覧を 返す */
  rideableSpecies(): SpeciesDef[] {
    const ps = this.sides[0];
    if (!ps) return [];
    const seen = new Set<string>();
    const out: SpeciesDef[] = [];
    for (const id of ps.party) {
      const a = this.actors[id];
      if (!a || a.fainted || !a.species.ride || seen.has(a.species.id)) continue;
      seen.add(a.species.id);
      out.push(a.species);
    }
    return out;
  }

  /** いま 乗っている モンスターの ライド性能（徒歩なら null） */
  rideProfile(): RideProfile | null {
    if (!this.rideSpecies) return null;
    return SPECIES[this.rideSpecies]?.ride ?? null;
  }

  /** 指定（省略時は 候補の 先頭）モンスターに 乗る */
  mountRide(speciesId?: string): boolean {
    if (this.mode !== 'explore' || !this.trainer) return false;
    const list = this.rideableSpecies();
    if (list.length === 0) return false;
    const chosen = speciesId ? list.find((s) => s.id === speciesId) : list[0];
    if (!chosen) return false;
    // 水上では 水上／飛行対応モンスターにしか 乗り換えられない
    const onWater = !!this.ground.isWater?.(this.trainer.x, this.trainer.z) && this.trainer.alt <= 0.35;
    if (onWater && !chosen.ride?.water) return false;
    this.rideSpecies = chosen.id;
    this.events.push({ t: 'rideChange', species: chosen.id });
    return true;
  }

  /** ライドから 降りる（水上の 場合は 安全のため 陸でのみ 下車） */
  dismountRide(force = false): boolean {
    if (!this.rideSpecies) return true;
    const tr = this.trainer;
    if (!force && tr) {
      if (tr.alt > 0.6 || (this.ground.isWater?.(tr.x, tr.z) && !this.ground.walkable(tr.x, tr.z))) return false;
    }
    this.rideSpecies = null;
    if (tr) {
      tr.vx = 0; tr.vz = 0; tr.gliding = false; tr.flying = false; tr.bank = 0;
      if (force) { tr.alt = 0; tr.vy = 0; }
    }
    this.events.push({ t: 'rideChange', species: null });
    return true;
  }

  /** ライドの 騎乗／下車トグル */
  toggleRide(preferred?: string): boolean {
    if (this.rideSpecies) return this.dismountRide(false);
    return this.mountRide(preferred);
  }

  /** パーティの ライド候補を 次の モンスターへ 切り替える */
  cycleRide(): SpeciesDef | null {
    if (this.mode !== 'explore' || !this.trainer) return null;
    const all = this.rideableSpecies();
    const onWater = !!this.ground.isWater?.(this.trainer.x, this.trainer.z) && this.trainer.alt <= 0.35;
    const list = onWater ? all.filter((s) => !!s.ride?.water) : all;
    if (list.length === 0) return null;
    const idx = this.rideSpecies ? list.findIndex((s) => s.id === this.rideSpecies) : -1;
    const next = list[(idx + 1) % list.length];
    this.rideSpecies = next.id;
    this.events.push({ t: 'rideChange', species: next.id });
    return next;
  }

  /** カスタム相手（コロシアム連戦など）を その場に 呼んで 対戦を 始める */
  challengeCustom(name: string, party: PartyMember[], aiLevel: number): number {
    const tr = this.trainer!;
    const s = this.addSide('tag', 'ai', aiLevel);
    for (const m of party) this.addActor(s, m);
    s.tag = s.party.slice(0, 3).map((_, i) => i);
    const nx = tr.x + tr.fx * 4.5, nz = tr.z + tr.fz * 4.5;
    const npc: Npc = { id: this.npcs.length, name, x: nx, z: nz, side: s.id, defeated: false, auto: false, key: `custom_${this.npcs.length}` };
    this.npcs.push(npc);
    this.startNpcBattle(npc);
    this.setMode('battle');
    return npc.id;
  }

  // ── フィールド（探索と、戦闘への 切れ目のない 出入り） ──

  private stepField(input: InputFrame): void {
    const tr = this.trainer!, f = this.field!;
    const ps = this.sides[0];
    const act = this.active(ps);
    const stance = !!(input.buttons & BTN.STANCE) && !(this.lastButtons & BTN.STANCE);
    const jumpEdge = !!(input.buttons & BTN.JUMP) && !(this.lastButtons & BTN.JUMP);
    const jumpHold = !!(input.buttons & BTN.JUMP);
    const descHold = !!(input.buttons & BTN.DESCEND);
    this.lastButtons = input.buttons;
    tr.moving = 0;

    if (this.mode === 'explore') {
      // パーティから 乗っていた モンスターが いなくなったら 自動下車
      if (this.rideSpecies && !this.rideableSpecies().some((s) => s.id === this.rideSpecies)) {
        this.dismountRide(true);
      }
      const rp = this.rideProfile();
      const dt = 1 / HZ;
      tr.onWater = !!this.ground.isWater?.(tr.x, tr.z) && tr.alt <= 0.35;

      let m = len(input.mx, input.mz);
      const nx = m > 0.05 ? input.mx / m : 0;
      const nz = m > 0.05 ? input.mz / m : 0;
      if (m > 1) m = 1;

      if (!rp) {
        // ── 徒歩（しゃがみ・しのび足中は ゆっくり静かに 移動） ──
        tr.vx = 0; tr.vz = 0; tr.gliding = false; tr.flying = false; tr.bank *= 0.8;
        const spMul = tr.crouching ? 0.68 : 1;
        if (m > 0.05) {
          this.moveBy(tr, (nx * TUNE.trainerSpeed * spMul * m) / HZ, (nz * TUNE.trainerSpeed * spMul * m) / HZ, 0.4, 'land', false);
          const fx = tr.fx + (nx - tr.fx) * 0.25, fz = tr.fz + (nz - tr.fz) * 0.25, l = len(fx, fz);
          if (l > 0.001) { tr.fx = fx / l; tr.fz = fz / l; }
          tr.moving = m * spMul;
        }
        if (jumpEdge && tr.alt <= 0.02) {
          tr.crouching = false;
          tr.vy = 5.6;
          this.events.push({ t: 'rideJump', x: tr.x, z: tr.z, kind: 'foot' });
        }
        if (tr.alt > 0 || tr.vy > 0) {
          tr.vy -= 18 * dt;
          tr.alt += tr.vy * dt;
          if (tr.alt <= 0) { tr.alt = 0; tr.vy = 0; }
        }
      } else {
        tr.crouching = false;
        // ── モンスターライド（種族ごとの速度・慣性ハンドリング・跳躍・水上・滑空・飛行） ──
        let baseSp = TUNE.trainerSpeed * rp.speed;
        if (rp.kind === 'water' && tr.onWater) baseSp *= 1.22;
        if (tr.gliding || tr.flying) baseSp *= rp.airSpeed ?? 1.25;

        let tvx = m > 0.05 ? nx * baseSp * m : 0;
        let tvz = m > 0.05 ? nz * baseSp * m : 0;
        // 滑空中は スティックを 離していても 前方へ ゆるやかに 滑空推進
        if (tr.gliding && m < 0.25) {
          tvx = tr.fx * baseSp * 0.58;
          tvz = tr.fz * baseSp * 0.58;
        }
        tr.vx += (tvx - tr.vx) * rp.handling;
        tr.vz += (tvz - tr.vz) * rp.handling;
        const curSp = len(tr.vx, tr.vz);

        const moveMode: 'land' | 'water' | 'fly' =
          (tr.flying || tr.gliding || tr.alt > 0.55) ? 'fly' : (rp.water ? 'water' : 'land');
        const airborne = tr.alt > 1.6;
        if (curSp > 0.04) {
          this.moveBy(tr, tr.vx * dt, tr.vz * dt, 0.48, moveMode, airborne);
          tr.moving = clamp(curSp / (TUNE.trainerSpeed * rp.speed), 0, 1.35);
        }
        if (m > 0.05) {
          const cross = tr.fx * nz - tr.fz * nx;
          tr.bank += (clamp(cross * 2.4, -1, 1) - tr.bank) * 0.2;
          const turnRate = clamp(rp.handling * 1.15, 0.1, 0.3);
          const fx = tr.fx + (nx - tr.fx) * turnRate, fz = tr.fz + (nz - tr.fz) * turnRate, l = len(fx, fz);
          if (l > 0.001) { tr.fx = fx / l; tr.fz = fz / l; }
        } else {
          tr.bank *= 0.85;
        }

        // ジャンプ・滑空・飛行の 垂直物理
        if (tr.alt <= 0.02 && tr.vy <= 0) {
          if (jumpEdge) {
            tr.vy = rp.jumpVel;
            if (rp.kind === 'fly') tr.flying = true;
            this.events.push({ t: 'rideJump', x: tr.x, z: tr.z, kind: rp.kind });
          } else if (rp.kind === 'fly' && jumpHold) {
            tr.vy = rp.climbSpeed ?? 7.0;
            tr.flying = true;
            this.events.push({ t: 'rideJump', x: tr.x, z: tr.z, kind: 'fly' });
          }
        }
        if (tr.alt > 0.02 || tr.vy > 0 || tr.flying) {
          if (rp.kind === 'fly') {
            tr.flying = true;
            tr.gliding = false;
            const climb = rp.climbSpeed ?? 7.0;
            if (jumpHold) tr.vy += (climb - tr.vy) * 0.22;
            else if (descHold) tr.vy += (-climb - tr.vy) * 0.22;
            else tr.vy *= 0.84;
            tr.alt += tr.vy * dt;
            const cap = rp.maxAlt ?? 16;
            if (tr.alt > cap) { tr.alt = cap; if (tr.vy > 0) tr.vy = 0; }
          } else if (rp.kind === 'glide') {
            if (jumpHold && tr.vy <= 0.8) {
              tr.gliding = true;
              tr.vy = Math.max(tr.vy - 5.5 * dt, -(rp.glideFall ?? 1.5));
            } else {
              tr.gliding = false;
              tr.vy -= 18 * dt;
            }
            tr.alt += tr.vy * dt;
          } else {
            tr.gliding = false;
            tr.flying = false;
            tr.vy -= 19.5 * dt;
            tr.alt += tr.vy * dt;
          }
          if (tr.alt <= 0) {
            // 水上非対応の 滑空ライドが 水面に 落ちそうな ときは ギリギリで 滑空維持
            if (!rp.water && this.ground.isWater?.(tr.x, tr.z) && !this.ground.walkable(tr.x, tr.z)) {
              tr.alt = 0.35;
              tr.vy = 0;
              tr.gliding = true;
            } else {
              tr.alt = 0; tr.vy = 0; tr.gliding = false; tr.flying = false;
            }
          }
        }
      }
      tr.onWater = !!this.ground.isWater?.(tr.x, tr.z) && tr.alt <= 0.35;
      tr.inGrass = !rp && tr.alt <= 0.25 && !!this.ground.tallGrassAt?.(tr.x, tr.z);

      // 元気な 手持ちは、歩いていると 少しずつ 回復する（倒れた 仲間は、休むか 道具で 起こす）
      if (this.frame % 30 === 0) {
        for (const id of ps.party) {
          const a = this.actors[id];
          if (a.fainted) continue;
          a.hp = Math.min(a.maxHp, a.hp + Math.ceil((a.maxHp * TUNE.regenOutOfBattlePerSec) / 2));
        }
      }
      // たき火で 休む
      if (f.camp && tr.alt < 1.5 && dist(tr.x, tr.z, f.camp.x, f.camp.z) < 2.2 && this.frame % 60 === 0) this.rest();
      // 進化（戦いが 終わってから、1 体ずつ）
      if (this.frame % 45 === 0) this.checkEvolve();
      // 飛行中（高空）は 地上の 野生や トレーナーに 絡まれない
      if (tr.alt < 2.5) {
        // ライド突撃先制（高速ライドで野生へ接触すると先制ブレイク＋星晶リンク+20）
        if (this.rideSpecies && tr.moving >= 0.72 && tr.alt < 1.5) {
          for (const e of this.actors) {
            if (e.side === 0 || !this.alive(e) || this.sides[e.side].mode !== 'herd' || e.engaged || e.returning) continue;
            if (dist(e.x, e.z, tr.x, tr.z) > e.radius + 1.6) continue;
            this.engageGroup(e);
            e.poise = Math.max(0, e.poise - Math.floor(e.maxPoise * 0.35));
            e.poiseDelay = TUNE.poiseRegenDelay;
            ps.linkGauge = Math.min(100, (ps.linkGauge ?? 0) + 20);
            const leadId = ps.party[ps.tag[ps.active]] ?? 0;
            this.events.push({ t: 'rideCharge', id: leadId, to: e.id });
            if (e.poise <= 0 && e.state !== 'break') {
              e.state = 'break'; e.t = 0; e.attack = null; e.combo = 0;
              this.events.push({ t: 'break', id: e.id });
            }
            break;
          }
        }
        const stealthMul = (tr.crouching || tr.inGrass) ? 0.45 : 1;
        const night = this.nightFrac > 0.55;
        // なわばりに 入ると 向かってくる（夜は温厚種が眠り索敵縮小、夜行性は拡大）
        for (const e of this.actors) {
          if (e.side === 0 || !this.alive(e) || this.sides[e.side].mode !== 'herd') continue;
          if (e.engaged || e.returning || e.behavior !== 'territorial') continue;
          const noct = night && (e.types.includes('ghost') || e.types.includes('dark') || e.types.includes('bug') || e.types.includes('fairy'));
          const ecoMul = night ? (noct ? 1.2 : 0.85) : 1;
          const r = (e.boss ? TUNE.aggroRadius * 1.4 : TUNE.aggroRadius) * stealthMul * ecoMul;
          if (dist(e.x, e.z, tr.x, tr.z) < r || (!tr.crouching && !tr.inGrass && act && dist(e.x, e.z, act.x, act.z) < r)) this.engageGroup(e);
        }
        // トレーナーに 近づくと 勝負
        for (const n of this.npcs) {
          if (n.defeated || !n.auto || dist(n.x, n.z, tr.x, tr.z) > 5.5) continue;
          this.startNpcBattle(n);
          break;
        }
      }
      if (stance) this.manual = true;
      if (this.manual || this.engagedCount() > 0 || this.npcBattle >= 0) this.setMode('battle');
    } else {
      // 主人公は 後ろで ついていく（攻撃は 受けない）
      if (act) {
        const d = dist(tr.x, tr.z, act.x, act.z);
        if (d > 9) {
          const k = (TUNE.trainerSpeed * 0.95) / HZ;
          this.moveBy(tr, ((act.x - tr.x) / d) * k, ((act.z - tr.z) / d) * k, 0.4);
          tr.fx = (act.x - tr.x) / d; tr.fz = (act.z - tr.z) / d;
          tr.moving = 1;
        } else if (d > 0.01) {
          const fx = tr.fx + ((act.x - tr.x) / d - tr.fx) * 0.1, fz = tr.fz + ((act.z - tr.z) / d - tr.fz) * 0.1, l = len(fx, fz);
          if (l > 0.001) { tr.fx = fx / l; tr.fz = fz / l; }
        }
      }
      // 遠くへ はなれた 野生は なわばりへ 帰る
      for (const e of this.actors) {
        if (e.side === 0 || !e.engaged || !this.alive(e) || !act) continue;
        const home = e.ai!;
        if (dist(e.x, e.z, act.x, act.z) > TUNE.leashRadius || dist(e.x, e.z, home.homeX, home.homeZ) > TUNE.leashRadius * 1.4) {
          e.engaged = false; e.returning = true;
        }
      }
      if (stance && this.manual) this.manual = false;
      if (this.engagedCount() === 0 && this.npcBattle < 0 && !this.manual) {
        if (++this.calmT > 45) this.setMode('explore');
      } else this.calmT = 0;
    }

    // 倒れた 野生は しばらくして もどる（近くに いない とき）
    for (const e of this.actors) {
      if (e.side === 0 || !e.fainted || this.sides[e.side].mode !== 'herd') continue;
      if (e.respawnT > 0) { e.respawnT--; continue; }
      if (dist(e.ai!.homeX, e.ai!.homeZ, tr.x, tr.z) > 45) this.reviveWild(e);
    }
  }

  private lastButtons = 0;

  private setMode(mode: 'explore' | 'battle'): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.calmT = 0;
    const ps = this.sides[0];
    const act = this.playerActive();
    if (mode === 'battle' && this.rideSpecies) {
      // 戦闘開始時は 安全に 下車して 地上へ 着地
      this.dismountRide(true);
    }
    if (mode === 'battle') {
      // ヌシ戦では自動で2体共闘（アシスト仲間）を召喚
      const hasBoss = this.actors.some((e) => e.side !== 0 && this.alive(e) && e.boss && this.isEngaged(e));
      if (hasBoss) this.summonAssist(0, true);
    }
    if (mode === 'explore' && act && this.trainer) {
      // 主人公に 操作が もどる。先頭の 1 体は その場から ついてくる
      this.dismissAlly(ps);
      this.hazards.length = 0;
      this.fieldZones.length = 0;
      this.battleEnterAbilityDone = false;
      ps.comboHits = 0; ps.comboTimer = 0;
      act.attack = null; act.combo = 0;
      if (act.state === 'attack' || act.state === 'dodge') { act.state = 'idle'; act.t = 0; }
      act.prevButtons = 0; act.buf = 0;
      for (const id of ps.party) {
        const p = this.actors[id];
        p.sashUsed = false; p.bondUsed = false; p.berryUsed = false; p.sturdyUsed = false;
        p.flashFire = false; p.lockedMoveSlot = undefined; p.guardFrames = 0; p.justGuardWindow = 0;
      }
    }
    this.events.push({ t: 'mode', mode });
  }

  private engageGroup(e: Actor): void {
    const firstEngaged = !this.battleEnterAbilityDone;
    let leadFoeTriggered = false;
    let bossJoined = false;
    for (const o of this.actors) {
      if (o.side !== e.side || !this.alive(o) || o.engaged) continue;
      if (o === e || (o.group === e.group && e.group >= 0 && dist(o.x, o.z, e.x, e.z) < 30)) {
        o.engaged = true; o.returning = false; o.nightSleeping = false;
        if (o.boss) bossJoined = true;
        this.events.push({ t: 'engage', id: o.id });
        if (!leadFoeTriggered && (o === e || o.boss)) {
          leadFoeTriggered = true;
          this.triggerEnterAbility(o);
        }
      }
    }
    if (bossJoined && this.mode === 'battle') this.summonAssist(0, true);
    if (firstEngaged) {
      this.battleEnterAbilityDone = true;
      const pLead = this.playerActive();
      if (pLead && this.alive(pLead)) this.triggerEnterAbility(pLead);
    }
  }

  private startNpcBattle(n: Npc): void {
    const s = this.sides[n.side];
    const tr = this.trainer!;
    const a = this.active(s);
    if (!a) return;
    const d = dist(n.x, n.z, tr.x, tr.z) || 1;
    a.onField = true; a.state = 'enter'; a.t = 0;
    a.x = n.x + ((tr.x - n.x) / d) * 1.8; a.z = n.z + ((tr.z - n.z) / d) * 1.8;
    a.fx = (tr.x - n.x) / d; a.fz = (tr.z - n.z) / d;
    this.npcBattle = n.id;
    this.events.push({ t: 'npcBattle', npc: n.id });
    if (!this.battleEnterAbilityDone) {
      this.battleEnterAbilityDone = true;
      const pLead = this.playerActive();
      if (pLead && this.alive(pLead)) this.triggerEnterAbility(pLead);
    }
    this.triggerEnterAbility(a);
  }

  private reviveWild(e: Actor): void {
    const m = e.ai!;
    e.fainted = false; e.onField = true; e.state = 'idle'; e.t = 0;
    e.hp = e.maxHp; e.poise = e.maxPoise; e.x = m.homeX; e.z = m.homeZ;
    e.engaged = false; e.returning = false; e.status = null; e.enraged = false;
    e.guardFrames = 0; e.justGuardWindow = 0; e.sturdyUsed = false; e.berryUsed = false; e.flashFire = false;
    if (e.bossPart) { e.bossPart.hp = e.bossPart.maxHp; e.bossPart.broken = false; }
    for (let i = 0; i < e.cd.length; i++) e.cd[i] = 0;
  }

  /** たき火で 休む：手持ちを 全回復し、野生と トレーナーを もとに もどす */
  private rest(): void {
    const ps = this.sides[0];
    let changed = false;
    for (const id of ps.party) {
      const a = this.actors[id];
      if (a.hp < a.maxHp || a.fainted) changed = true;
      this.healFull(a);
    }
    for (const e of this.actors) if (e.side !== 0 && e.fainted && this.sides[e.side].mode === 'herd') { this.reviveWild(e); changed = true; }
    if (changed) {
      // 先頭が 倒れていた なら、元気に なった 先頭を 出しなおす
      const lead = this.active(ps);
      if (lead && !lead.onField && this.trainer) {
        lead.onField = true; lead.state = 'idle'; lead.t = 0;
        lead.x = this.trainer.x + 1.2; lead.z = this.trainer.z;
      }
      this.events.push({ t: 'rest' });
    }
  }

  /** 町の 回復所など：手持ちを 全回復する（画面の 側から 呼ぶ） */
  healParty(): void {
    const ps = this.sides[0];
    for (const id of ps.party) this.healFull(this.actors[id]);
    if (this.mode === 'explore') {
      const was = this.active(ps);
      this.resetTag(ps);
      const lead = this.active(ps);
      if (was && lead && was !== lead) { was.onField = false; was.state = 'bench'; }
      if (lead && !lead.onField && this.trainer) {
        lead.onField = true; lead.state = 'idle'; lead.t = 0;
        lead.x = this.trainer.x + 1.2; lead.z = this.trainer.z;
      }
    }
    this.events.push({ t: 'rest' });
  }

  private healFull(a: Actor): void {
    a.fainted = false; a.hp = a.maxHp; a.poise = a.maxPoise; a.status = null;
    a.sashUsed = false; a.bondUsed = false; a.berryUsed = false; a.sturdyUsed = false;
    a.flashFire = false; a.lockedMoveSlot = undefined; a.guardFrames = 0; a.justGuardWindow = 0;
    if (a.bossPart) { a.bossPart.hp = a.bossPart.maxHp; a.bossPart.broken = false; }
    if (!a.onField) a.state = 'bench';
    else if (a.state === 'faint') { a.state = 'idle'; a.t = 0; }
    for (let i = 0; i < a.cd.length; i++) a.cd[i] = 0;
    for (const k of BOOST_KEYS) { a.boosts[k] = 0; a.boostT[k] = 0; }
  }

  /** 手持ちが 全滅：たき火へ もどる */
  private whiteout(): void {
    const tr = this.trainer!, ps = this.sides[0];
    const home = this.homePoint();
    this.dismissAlly(ps);
    ps.defeated = false; ps.swapCd = 0; ps.comboHits = 0; ps.comboTimer = 0;
    for (const id of ps.party) { const a = this.actors[id]; a.onField = false; this.healFull(a); a.state = 'bench'; }
    this.resetTag(ps);
    const lead = this.active(ps)!;
    lead.onField = true; lead.state = 'idle'; lead.t = 0;
    tr.x = home.x; tr.z = home.z; tr.fx = 0; tr.fz = 1;
    lead.x = home.x + 1.5; lead.z = home.z - 1;
    this.shots.length = 0;
    this.hazards.length = 0;
    this.fieldZones.length = 0;
    // 飛んでいる カプセルは 消え、中の 相手は 外へ 出る
    for (const b of this.balls) if (b.phase === 'shake') { const t = this.actors[b.target]; t.onField = true; t.state = 'idle'; t.t = 0; }
    this.balls.length = 0;
    for (const e of this.actors) {
      if (e.side === 0) continue;
      const s = this.sides[e.side];
      if (s.mode === 'herd') { if (this.alive(e)) { e.engaged = false; e.returning = true; e.hp = e.maxHp; } }
      else { e.onField = false; this.healFull(e); e.state = 'bench'; }
    }
    for (const n of this.npcs) {
      if (n.defeated) continue;
      const s = this.sides[n.side];
      s.defeated = false; s.active = 0; s.tag = s.party.slice(0, 3).map((_, i) => i);
    }
    this.npcBattle = -1;
    this.manual = false;
    this.events.push({ t: 'whiteout' });
    this.setMode('explore');
  }

  // ── 状態の 指紋（再現できる ことの 確認に 使う） ──

  hash(): number {
    let h = mixHash(0x811c9dc5, this.frame);
    h = mixHash(h, this.rng.s / 1024);
    for (const a of this.actors) {
      h = mixHash(h, a.x); h = mixHash(h, a.z); h = mixHash(h, a.hp); h = mixHash(h, a.poise);
      h = mixHash(h, a.t); h = mixHash(h, a.onField ? 1 : 0);
    }
    for (const s of this.shots) { h = mixHash(h, s.x); h = mixHash(h, s.z); }
    h = mixHash(h, this.hazards.length);
    h = mixHash(h, this.fieldZones.length);
    h = mixHash(h, this.sides[0]?.linkGauge ?? 0);
    if (this.trainer) { h = mixHash(h, this.trainer.x); h = mixHash(h, this.trainer.z); }
    return h >>> 0;
  }
}
