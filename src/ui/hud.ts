/**
 * 画面の 上の 表示と ボタン（DOM）。計算の 状態を 読むだけで、書きかえない。
 * ボタンの 押し下げは Input に つなぐ（計算へは 入力として しか 伝わらない）。
 */
import type { Input } from '../engine/input';
import type { SceneView } from '../render/scene';
import { MOVES, SPECIES, expForLevel } from '../sim/defs';
import { BTN, type Actor, type SimEvent } from '../sim/state';
import { TYPE_COLORS, TYPE_NAMES, effectiveness } from '../sim/types';
import type { World } from '../sim/world';
import type { Zone } from '../world/zone';

const BASE = import.meta.env.BASE_URL;
/** 納品された 絵（顔・アイコン）の 場所 */
export const portraitUrl = (id: string): string => `${BASE}textures/portrait/${id}.png`;
export const iconUrl = (id: string): string => `${BASE}textures/ui/${id}.png`;

const STATUS_NAME = { brn: 'やけど', psn: 'どく', par: 'まひ', frz: 'こおり', slp: 'ねむり', cnf: 'こんらん' } as const;
const BOOST_NAME = { atk: 'こうげき', def: 'ぼうぎょ', spa: 'とくこう', spd: 'とくぼう', spe: 'すばやさ' } as const;
const WEATHER_INFO: Record<string, { name: string; boost: string; icon: string }> = {
  sunny: { name: 'はれ', boost: 'ほのお↑', icon: 'weather_sunny' },
  rain: { name: 'あめ', boost: 'みず↑', icon: 'weather_rain' },
  snow: { name: 'ゆき', boost: 'こおり↑', icon: 'weather_snow' },
  sandstorm: { name: 'すなあらし', boost: 'いわ・じめん↑', icon: 'weather_sandstorm' },
  wind: { name: 'そよかぜ', boost: '竜・飛・妖↑', icon: 'weather_wind' },
  fog: { name: 'きり', boost: '霊・悪↑', icon: 'weather_fog' },
};
const RIDE_KIND_LABEL = { land: '陸', water: '水', glide: '滑空', fly: '飛行' } as const;
const RIDE_KIND_ICON = { land: 'tool_ride', water: 'tool_surf', glide: 'tool_glide', fly: 'tool_glide' } as const;

function el(cls: string, parent: HTMLElement, html = ''): HTMLDivElement {
  const d = document.createElement('div');
  d.className = cls;
  d.innerHTML = html;
  parent.appendChild(d);
  return d;
}

interface Btn { el: HTMLDivElement; ic: HTMLDivElement; icon: string; cd: HTMLDivElement; lbl: HTMLDivElement; x: number; y: number; r: number; w?: number; h?: number; last: string; wasReady: boolean }
interface Tag { el: HTMLDivElement; nm: HTMLDivElement; hp: HTMLElement; poise: HTMLElement; st: HTMLDivElement; id: number }
interface Num { el: HTMLDivElement; x: number; y: number; z: number; t: number; dur: number }

export type HudPreset = 'standard' | 'compact' | 'minimal';
export interface HudOptions { perf: boolean; swapHint: boolean; hudScale: number; preset?: HudPreset; minimapRotate?: boolean; colorblind?: boolean }
/** 画面の 側から 渡す、その ときの 状況 */
export interface HudCtx {
  /** 話しかけられる 相手・調べられる 物（いなければ null） */
  talk: string | null;
  /** ボタンの 表示（「はなす」「しらべる」「ワープ」など） */
  talkAction?: string;
  /** 残りの カプセルと、その 名前 */
  balls: number;
  ballName: string;
  /** 残りの クイック回復薬の 数 */
  heals?: number;
  /** 長押しホイール用の候補一覧 */
  wheelBalls?: { id: string; label: string; count: number }[];
  wheelHeals?: { id: string; label: string; count: number }[];
  nowSec?: number;
  zone?: Zone;
  objective?: string;
  flags?: Record<string, number>;
  waypoint?: { zone: string; x: number; z: number } | null;
  outbreak?: { zone: string; x: number; z: number } | null;
}

export class Hud {
  opts: HudOptions = { perf: true, swapHint: true, hudScale: 1, preset: 'standard', minimapRotate: false, colorblind: false };
  /** タグを タップして 選んだ 相手（読んだら -1 に もどす） */
  pickedTarget = -1;
  menuOpen = false;
  /** メニューが 開いた・閉じた */
  onMenu: (open: boolean) => void = () => {};
  /** ≡ ボタンが 押された（中身は game が 組み立てる） */
  onMenuButton: () => void = () => {};
  /** ミニマップが 押された（ワールドマップを 開く） */
  onMapButton: () => void = () => {};
  /** ライド騎乗／下車ボタンが 押された */
  onRideButton: () => void = () => {};
  /** ライド切替ボタンが 押された */
  onRideCycleButton: () => void = () => {};
  /** クイック回復ボタンが 押された */
  onQuickHealButton: () => void = () => {};
  /** カプセル切替ボタンが 押された */
  onBallCycleButton: () => void = () => {};
  /** しのび足（ステルス）ボタンが 押された */
  onCrouchButton: () => void = () => {};
  /** 作戦切替ボタンが 押された */
  onTacticButton: () => void = () => {};
  /** フォトモードボタンが 押された */
  onPhotoButton: () => void = () => {};
  /** 長押しホイールで選択された時 */
  onPickBall: (itemId: string) => void = () => {};
  onPickHeal: (itemId: string) => void = () => {};

  private inputRef: Input;
  private root: HTMLElement;
  private atk!: Btn;
  private dodge!: Btn;
  private guardBtn!: Btn;
  private moves: Btn[] = [];
  private swaps: Btn[] = [];
  private stance!: Btn;
  private ball!: Btn;
  private ballCycleBtn!: Btn;
  private quickHealBtn!: Btn;
  private crouchBtn!: Btn;
  private tacticBtn!: Btn;
  private linkBtn!: Btn;
  private assistBtn!: Btn;
  private photoBtn!: Btn;
  private lock!: Btn;
  private rideBtn!: Btn;
  private rideCycleBtn!: Btn;
  private descBtn!: Btn;
  private menuBtn!: Btn;
  private all: Btn[] = [];
  private wheelEl!: HTMLDivElement;
  private swapCutIn!: HTMLDivElement;
  private cutInT = 0;
  private bossPartRow!: HTMLDivElement;
  private bossPartFill!: HTMLElement;
  private bossPartLbl!: HTMLDivElement;
  private me: HTMLDivElement;
  private mePic: HTMLImageElement;
  private meId = '';
  private meExp: HTMLElement;
  private queue: { text: string; sec: number }[] = [];
  private meName: HTMLDivElement;
  private meHp: HTMLElement;
  private mePoise: HTMLElement;
  private meTags: HTMLDivElement;
  private objBar: HTMLDivElement;
  private objLast = '';
  private weatherPill: HTMLDivElement;
  private weatherLast = '';
  private ridePill: HTMLDivElement;
  private rideLast = '';
  private bossBar: HTMLDivElement;
  private bossPic: HTMLImageElement;
  private bossId = '';
  private bossName: HTMLDivElement;
  private bossHp: HTMLElement;
  private bossPoise: HTMLElement;
  private mmBox: HTMLDivElement;
  private mmCanvas: HTMLCanvasElement;
  private mmCtx: CanvasRenderingContext2D;
  private mmLbl: HTMLDivElement;
  private mmBakedZone = '';
  private mmBg: HTMLCanvasElement;
  private mmTick = 0;
  private tags: Tag[] = [];
  private nums: Num[] = [];
  private banner: HTMLDivElement;
  private bannerT = 0;
  private comboBox: HTMLDivElement;
  private comboCount = 0;
  private comboT = 0;
  private calloutEl: HTMLDivElement;
  private calloutT = 0;
  private hint: HTMLDivElement;
  private perf: HTMLDivElement;
  private menu: HTMLDivElement;
  private menuBody: HTMLDivElement;
  private fxDmg: HTMLDivElement;
  private fxLowHp: HTMLDivElement;
  private fxFocus: HTMLDivElement;
  private warnArrows: HTMLDivElement[] = [];
  private edgeFlash: HTMLDivElement;
  private edgeFlashT = 0;
  private dmgFxT = 0;
  private dmgFxDur = 0.24;
  private focusFxT = 0;
  private focusFxDur = 0.65;
  private fxPulse = 0;
  private pt = { x: 0, y: 0 };
  private perfT = 0;

  constructor(root: HTMLElement, input: Input) {
    this.root = root;
    this.inputRef = input;
    const fxWrap = el('immersion-fx', root);
    this.fxDmg = el('fx-dmg', fxWrap);
    this.fxLowHp = el('fx-lowhp', fxWrap);
    this.fxFocus = el('fx-focus', fxWrap);
    const mk = (x: number, y: number, r: number, bit: number, label: string, cls = '', w?: number, h?: number, onTap?: () => void, skipBind = false): Btn => {
      const e = el(`btn ${cls}`, root);
      const ic = el('ic', e);
      const cd = el('cd', e);
      const lbl = el('lbl', e, label);
      if (!skipBind) input.bindButton(e, bit, onTap);
      const b: Btn = { el: e, ic, icon: '', cd, lbl, x, y, r, w, h, last: label, wasReady: true };
      this.all.push(b);
      return b;
    };
    // 位置は 右下からの 距離（高さ 400px を 1 と した 単位）
    this.atk = mk(70, 70, 44, BTN.ATTACK, 'こうげき');
    this.dodge = mk(168, 48, 32, BTN.DODGE | BTN.JUMP, 'かいひ');
    this.moves = [
      mk(176, 122, 31, BTN.M1, ''), mk(128, 178, 31, BTN.M2, ''), mk(60, 182, 31, BTN.M3, ''), mk(238, 70, 31, BTN.M4, ''),
    ];
    this.swaps = [mk(64, 238, 0, BTN.SWAP1, '', 'swap', 108, 44), mk(178, 238, 0, BTN.SWAP2, '', 'swap', 108, 44)];
    for (const s of this.swaps) el('hp', s.el, '<i></i>');
    this.stance = mk(246, 148, 26, BTN.STANCE, 'いけ！');
    this.guardBtn = mk(298, 46, 24, BTN.GUARD, 'ガード', 'guard-btn');
    this.ball = mk(298, 104, 25, 0, '', 'ball', undefined, undefined, undefined, true);
    this.ballCycleBtn = mk(300, 314, 18, 0, '切替', 'kbd-btn', undefined, undefined, () => this.onBallCycleButton());
    this.quickHealBtn = mk(300, 162, 23, 0, '回復', '', undefined, undefined, undefined, true);
    this.crouchBtn = mk(246, 214, 21, 0, 'しのび', '', undefined, undefined, () => this.onCrouchButton());
    this.tacticBtn = mk(238, 290, 19, 0, '作戦', '', undefined, undefined, () => this.onTacticButton());
    this.linkBtn = mk(300, 218, 23, BTN.LINK, '星晶', 'link-btn');
    this.assistBtn = mk(300, 268, 20, BTN.ASSIST, '共闘', 'assist-btn');
    this.photoBtn = mk(28, 72, 18, 0, '📷', 'photo-btn', undefined, undefined, () => this.onPhotoButton());
    this.lock = mk(258, 238, 20, 0, '', '', undefined, undefined, () => { input.lockPressed = true; });
    this.rideBtn = mk(298, 162, 26, 0, 'ライド', '', undefined, undefined, () => this.onRideButton());
    this.rideCycleBtn = mk(298, 224, 21, 0, '切替', '', undefined, undefined, () => this.onRideCycleButton());
    this.descBtn = mk(236, 48, 25, BTN.DESCEND, '下降');
    this.menuBtn = mk(28, 0, 20, 0, '≡', '', undefined, undefined, () => this.onMenuButton());
    this.setIcon(this.atk, iconUrl('icon_attack'));
    this.setIcon(this.dodge, iconUrl('icon_dodge'));
    this.setIcon(this.ball, iconUrl('icon_ball'));
    this.setIcon(this.quickHealBtn, iconUrl('item_potion'));
    this.setIcon(this.lock, iconUrl('icon_lock'));
    this.setIcon(this.rideBtn, iconUrl('tool_ride'));

    // タップで即使用／0.35秒長押しで選択ホイール（誤消費を防ぐため短押しは pointerup で発動）
    this.wheelEl = el('quick-wheel', root);
    this.bindTapOrLongPress(this.ball.el, () => input.pulseButton(BTN.BALL), () => this.openWheel('ball'));
    this.bindTapOrLongPress(this.quickHealBtn.el, () => this.onQuickHealButton(), () => this.openWheel('heal'));

    this.me = el('me', root);
    this.mePic = document.createElement('img');
    this.mePic.alt = '';
    this.me.appendChild(this.mePic);
    const col = el('col', this.me);
    this.meName = el('name', col);
    this.meHp = el('bar', col, '<i></i>').firstElementChild as HTMLElement;
    this.mePoise = el('bar poise', col, '<i></i>').firstElementChild as HTMLElement;
    this.meExp = el('bar exp', col, '<i></i>').firstElementChild as HTMLElement;
    this.meTags = el('tags', col);

    this.objBar = el('obj-bar', root);
    this.weatherPill = el('weather-pill', root);
    this.ridePill = el('ride-pill', root);

    this.bossBar = el('boss-bar', root);
    this.bossPic = document.createElement('img');
    this.bossPic.alt = '';
    this.bossBar.appendChild(this.bossPic);
    const bcol = el('bcol', this.bossBar);
    this.bossName = el('bname', bcol);
    this.bossHp = el('bhp', bcol, '<i></i>').firstElementChild as HTMLElement;
    this.bossPoise = el('bpoise', bcol, '<i></i>').firstElementChild as HTMLElement;
    this.bossPartRow = el('bpart-row', bcol);
    this.bossPartLbl = el('bpart-lbl', this.bossPartRow);
    this.bossPartFill = el('bpart-bar', this.bossPartRow, '<i></i>').firstElementChild as HTMLElement;

    this.swapCutIn = el('swap-cutin', root);

    this.mmBox = el('minimap', root);
    this.mmCanvas = document.createElement('canvas');
    this.mmCanvas.width = 104; this.mmCanvas.height = 104;
    this.mmCtx = this.mmCanvas.getContext('2d')!;
    this.mmBox.appendChild(this.mmCanvas);
    this.mmLbl = el('mm-lbl', this.mmBox);
    this.mmBg = document.createElement('canvas');
    this.mmBg.width = 104; this.mmBg.height = 104;
    this.mmBox.addEventListener('pointerdown', (ev) => { ev.stopPropagation(); this.onMapButton(); });

    for (let i = 0; i < 10; i++) {
      const e = el('tag-e', root);
      const nm = el('nm', e);
      const hp = el('bar', e, '<i></i>').firstElementChild as HTMLElement;
      const poise = el('bar poise', e, '<i></i>').firstElementChild as HTMLElement;
      const st = el('st', e);
      const tag: Tag = { el: e, nm, hp, poise, st, id: -1 };
      e.style.display = 'none';
      e.addEventListener('pointerdown', (ev) => { if (tag.id >= 0) this.pickedTarget = tag.id; ev.stopPropagation(); });
      this.tags.push(tag);
    }
    for (let i = 0; i < 18; i++) {
      const e = el('num', root);
      e.style.display = 'none';
      this.nums.push({ el: e, x: 0, y: 0, z: 0, t: 1, dur: 1 });
    }
    for (let i = 0; i < 4; i++) {
      const wa = el('warn-arrow', root);
      wa.style.display = 'none';
      this.warnArrows.push(wa);
    }
    this.edgeFlash = el('edge-flash', root);
    this.banner = el('banner', root);
    this.comboBox = el('combo-box', root);
    this.calloutEl = el('callout-pill', root);
    this.hint = el('hint', root);
    this.perf = el('perf', root);
    this.menu = el('menu', root);
    this.menuBody = el('panel', this.menu);
    window.addEventListener('resize', () => this.layout());
    this.layout();
  }

  /** 画面端の瞬間フラッシュ（被弾・ジャストガード・バースト） */
  flashEdge(kind: 'hit' | 'guard' | 'burst'): void {
    this.edgeFlash.className = `edge-flash ${kind} show`;
    this.edgeFlashT = 0.24;
    void this.edgeFlash.offsetWidth;
    this.edgeFlash.classList.remove('show');
  }

  private lastCtx: HudCtx | null = null;

  private bindTapOrLongPress(target: HTMLElement, onShortTap: () => void, onHold: () => void): void {
    let timer = 0;
    let activeId = -1;
    let held = false;
    target.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') { this.inputRef.usingTouch = true; this.inputRef.inputMode = 'touch'; }
      activeId = e.pointerId;
      held = false;
      target.classList.add('down');
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { held = true; onHold(); }, 350);
      e.preventDefault();
      e.stopPropagation();
    });
    const finish = (e: PointerEvent, fire: boolean): void => {
      if (e.pointerId !== activeId) return;
      activeId = -1;
      target.classList.remove('down');
      window.clearTimeout(timer);
      if (fire && !held) onShortTap();
    };
    target.addEventListener('pointerup', (e) => finish(e, true));
    target.addEventListener('pointercancel', (e) => finish(e, false));
    target.addEventListener('pointerleave', (e) => finish(e, false));
  }

  private openWheel(kind: 'ball' | 'heal'): void {
    const items = kind === 'ball' ? (this.lastCtx?.wheelBalls ?? []) : (this.lastCtx?.wheelHeals ?? []);
    if (items.length === 0) return;
    this.wheelEl.innerHTML = '';
    for (const it of items) {
      const b = document.createElement('button');
      b.className = 'qw-item';
      b.textContent = `${it.label} ×${it.count}`;
      b.disabled = it.count <= 0;
      b.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.wheelEl.classList.remove('show');
        if (kind === 'ball') this.onPickBall(it.id);
        else this.onPickHeal(it.id);
      });
      this.wheelEl.appendChild(b);
    }
    const close = document.createElement('button');
    close.className = 'qw-item close';
    close.textContent = '×';
    close.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.wheelEl.classList.remove('show'); });
    this.wheelEl.appendChild(close);
    this.wheelEl.classList.add('show');
  }

  layout(): void {
    const U = Math.min(1.5, Math.max(0.78, Math.min(window.innerHeight / 400, window.innerWidth / 760))) * (this.opts.hudScale || 1);
    for (const b of this.all) {
      const s = b.el.style;
      if (b === this.menuBtn) {
        s.right = `calc(${b.x * U}px + var(--sar))`; s.top = `calc(${26 * U}px + var(--sat))`; s.left = 'auto'; s.bottom = 'auto';
        s.transform = 'translate(50%, -50%)';
      } else if (b === this.photoBtn) {
        s.right = `calc(${b.x * U}px + var(--sar))`; s.top = `calc(${b.y * U}px + var(--sat))`; s.left = 'auto'; s.bottom = 'auto';
        s.transform = 'translate(50%, -50%)';
      } else {
        s.right = `calc(${b.x * U}px + var(--sar))`; s.bottom = `calc(${b.y * U}px + var(--sab))`; s.left = 'auto'; s.top = 'auto';
        s.transform = 'translate(50%, 50%)';
      }
      const w = (b.w ?? b.r * 2) * U, h = (b.h ?? b.r * 2) * U;
      s.width = `${w}px`; s.height = `${h}px`;
      s.fontSize = `${Math.max(9, (b.r >= 40 ? 15 : b.r >= 30 ? 11 : 12) * U)}px`;
    }
  }

  private setIcon(b: Btn, url: string): void {
    if (b.icon === url) return;
    b.icon = url;
    b.ic.style.backgroundImage = url ? `url(${url})` : '';
  }

  private setLabel(b: Btn, html: string): void {
    if (b.last === html) return;
    b.last = html;
    b.lbl.innerHTML = html;
  }

  private cool(b: Btn, frac: number, off: boolean, flash = true): void {
    b.cd.style.setProperty('--p', `${Math.round(frac * 100)}%`);
    b.el.classList.toggle('off', off);
    const ready = frac <= 0;
    if (ready && !b.wasReady && flash) { b.el.classList.remove('ready-flash'); void b.el.offsetWidth; b.el.classList.add('ready-flash'); }
    b.wasReady = ready;
  }

  toggleMenu(open = !this.menuOpen): void {
    if (this.menuOpen === open) return;
    this.menuOpen = open;
    this.menu.classList.toggle('show', open);
    this.onMenu(open);
  }

  /** メニューの 中身を 入れかえて、開く（game が 組み立てる） */
  setMenu(build: (panel: HTMLDivElement) => void): void {
    this.menuBody.innerHTML = '';
    build(this.menuBody);
    this.menuBody.scrollTop = 0;
    this.toggleMenu(true);
  }

  /** 操作の ボタンを かくす（会話・切りかえの あいだ） */
  setHidden(hidden: boolean): void { this.root.classList.toggle('talking', hidden); }

  /** まんなかに 短い 知らせを 出す。前の 知らせが 出ていれば、その あとに 出す（urgent なら すぐ 出す） */
  say(text: string, sec = 1.6, urgent = false): void {
    if (this.bannerT > 0 && !urgent) { if (this.queue.length < 8) this.queue.push({ text, sec }); return; }
    this.banner.textContent = text;
    this.banner.classList.add('show');
    this.bannerT = sec;
  }

  /** アクションの 手ごたえを 即座に 出す短いコールアウト（ジャスト回避・カウンター・コンボ等） */
  callout(text: string, gold = false, sec = 1.05): void {
    this.calloutEl.textContent = text;
    this.calloutEl.classList.toggle('gold', gold);
    this.calloutEl.classList.remove('show');
    void this.calloutEl.offsetWidth;
    this.calloutEl.classList.add('show');
    this.calloutT = sec;
  }

  private bumpCombo(): void {
    this.comboCount++;
    this.comboT = 3.2;
    if (this.comboCount >= 2) {
      const label = this.comboCount >= 10 ? 'HIT!!' : this.comboCount >= 5 ? 'HIT!' : 'HIT';
      this.comboBox.innerHTML = `<b>${this.comboCount}</b><small>${label}</small>`;
      this.comboBox.classList.toggle('hot', this.comboCount >= 5);
      this.comboBox.classList.add('show');
      this.comboBox.classList.remove('pop');
      void this.comboBox.offsetWidth;
      this.comboBox.classList.add('pop');
    }
  }

  private num(x: number, y: number, z: number, text: string, cls: string, dur = 0.8): void {
    let n = this.nums[0];
    for (const k of this.nums) { if (k.t >= k.dur) { n = k; break; } if (k.t / k.dur > n.t / n.dur) n = k; }
    n.x = x + (Math.random() - 0.5) * 0.7; n.y = y; n.z = z + (Math.random() - 0.5) * 0.7; n.t = 0; n.dur = dur;
    n.el.className = `num ${cls}`;
    n.el.textContent = text;
    n.el.style.display = 'block';
  }

  pulseDamage(heavy = false): void {
    this.dmgFxDur = heavy ? 0.34 : 0.22;
    this.dmgFxT = this.dmgFxDur;
  }

  pulseFocus(dur = 0.65): void {
    this.focusFxDur = Math.max(0.2, dur);
    this.focusFxT = Math.max(this.focusFxT, dur);
  }

  onEvents(world: World, scene: SceneView, events: readonly SimEvent[]): void {
    for (const e of events) {
      switch (e.t) {
        case 'attack': {
          const a = world.actors[e.id];
          if (a?.side === 0 && (a.attack?.move.power ?? 0) >= 80) this.pulseFocus(0.62);
          break;
        }
        case 'hit': {
          const to = world.actors[e.to];
          const from = world.actors[e.from];
          if (to.side === 0) this.pulseDamage(e.crit || e.eff > 1);
          if (from?.side === 0) this.bumpCombo();
          const cls = to.side === 0 ? 'me-hit' : e.eff > 1 ? 'se' : e.eff < 1 ? 'nve' : '';
          this.num(e.x, scene.headY(to) - 0.2, e.z, `${e.dmg}${e.crit ? '!' : ''}`, cls);
          if (e.combo) {
            this.num(e.x, scene.headY(to) + 0.55, e.z, e.combo, 'se', 1.25);
            if (from?.side === 0) this.callout(e.combo, true, 1.15);
          }
          break;
        }
        case 'immune': { const a = world.actors[e.to]; this.num(a.x, scene.headY(a), a.z, 'こうかなし', 'nve'); break; }
        case 'dodge': if (e.just) { const a = world.actors[e.id]; this.num(a.x, scene.headY(a) + 0.3, a.z, 'ジャスト回避！', 'good', 0.9); if (a.side === 0) this.callout('JUST DODGE! 反撃チャンス！', false, 1.1); } break;
        case 'break': { const a = world.actors[e.id]; this.num(a.x, scene.headY(a) + 0.5, a.z, 'ブレイク！', 'se', 1.2); this.pulseFocus(0.7); this.callout('BREAK!', true, 1.15); break; }
        case 'sash': { const a = world.actors[e.id]; this.say(`${a.species.name}は きあいのタスキで 持ちこたえた！`, 1.8, true); break; }
        case 'bond': {
          const a = world.actors[e.id];
          if (e.kind === 'crit') this.num(a.x, scene.headY(a) + 0.65, a.z, '♡ 絆の急所！', 'se', 1.25);
          else if (e.kind === 'cure') this.say(`♡ ${a.species.name}は 気合で 状態異常を 振り払った！`, 1.8, true);
          else if (e.kind === 'endure') this.say(`♡ ${a.species.name}は 主人公との 絆で 持ちこたえた！`, 2.0, true);
          break;
        }
        case 'status': { const a = world.actors[e.id]; this.num(a.x, scene.headY(a) + 0.3, a.z, STATUS_NAME[e.status], 'txt', 1.1); break; }
        case 'boost': { const a = world.actors[e.id]; this.num(a.x, scene.headY(a) + 0.3, a.z, `${BOOST_NAME[e.stat]} ${e.stages > 0 ? '↑' : '↓'}`, e.stages > 0 ? 'good' : 'nve', 1.1); break; }
        case 'heal': { const a = world.actors[e.id]; if (e.amount > 0) this.num(a.x, scene.headY(a), a.z, `+${e.amount}`, 'good', 1.0); break; }
        case 'swap':
          if (e.side !== 0) break;
          if (e.just) {
            const inc = world.actors[e.to];
            this.say('ジャスト交代！', 1.2, true);
            this.callout('JUST SWAP!', true, 1.1);
            if (inc) {
              this.swapCutIn.innerHTML = `<img src="${portraitUrl(inc.species.id)}" alt=""><div><strong>${inc.species.name}</strong><small>JUST SWAP — ${inc.swapMove.name}！</small></div>`;
              this.swapCutIn.classList.add('show');
              this.cutInT = 0.95;
            }
          } else if (e.misread) this.say('読みちがい…', 1.0, true);
          break;
        case 'guard': {
          const a = world.actors[e.id];
          if (a) this.num(a.x, scene.headY(a) + 0.3, a.z, e.just ? 'ジャストガード！' : 'ガード', e.just ? 'se' : 'good', 0.95);
          if (e.just && a?.side === 0) this.callout('JUST GUARD!', true, 1.05);
          break;
        }
        case 'partBreak': {
          const a = world.actors[e.id];
          this.say(`💥 部位破壊「${e.part}」！${e.sealedMove ? `（${e.sealedMove} を封印！）` : ''}`, 2.4, true);
          this.callout('PART BREAK!', true, 1.3);
          if (a) this.pulseFocus(0.75);
          break;
        }
        case 'linkBurst':
          this.say(`✨ 星晶リンク発動！ ${e.dmg} ダメージ！`, 2.2, true);
          this.callout('SEISHO LINK!', true, 1.35);
          this.pulseFocus(0.85);
          break;
        case 'ability': {
          const a = world.actors[e.id];
          if (a) this.num(a.x, scene.headY(a) + 0.55, a.z, `特性:${e.label}`, 'txt', 1.15);
          break;
        }
        case 'rideCharge':
          this.callout('ライド突撃先制！ 体勢-35% & リンク+20', true, 1.25);
          break;
        case 'assist':
          this.say(`${SPECIES[e.species]?.name ?? e.species} が共闘に駆けつけた！`, 1.8, true);
          break;
        case 'rest': this.say('たき火で 休んだ（全回復）', 1.8); break;
        case 'faint': { const a = world.actors[e.id]; if (a.boss) this.say(`ヌシ ${a.species.name}を 倒した！`, 2.6); break; }
        case 'exp': { const a = world.actors[e.id]; if (a.onField) this.num(a.x, scene.headY(a) + 0.5, a.z, `+${e.amount} けいけんち`, 'exp', 1.3); break; }
        case 'levelup': { const a = world.actors[e.id]; this.say(`${a.species.name}は レベル ${e.level}に 上がった！`, 1.7); break; }
        case 'learn': {
          const a = world.actors[e.id], mv = MOVES[e.move];
          if (mv) this.say(e.equipped ? `${a.species.name}は「${mv.name}」を 覚えた！` : `${a.species.name}は「${mv.name}」を 覚えた（メニューで 入れかえる）`, 2.1);
          break;
        }
        case 'evolve': this.say(`✨ ${SPECIES[e.from].name}は ${SPECIES[e.to].name}に 進化した！`, 3.2, true); break;
        case 'ballIn':
          if (e.stealth) this.say('👁 ステルス隠密捕獲！捕獲率 大幅アップ！', 1.6, true);
          else if (e.behind) this.say('背後からの 不意打ち！捕獲率アップ！', 1.4, true);
          break;
        case 'ballShake': this.say('・'.repeat(e.n), 0.5, true); break;
        case 'ballBreak': this.say('ああっ、出てきて しまった！', 1.2, true); break;
        case 'ballRefuse':
          this.say(e.reason === 'trainer' ? '人の モンスターには 投げられない' : e.reason === 'boss' ? 'ヌシは、体勢を くずさないと 入らない' : e.reason === 'far' ? '遠すぎる（もっと 近くで）' : 'カプセルを 投げる 相手が いない', 1.4, true);
          break;
        case 'caught':
          this.say(`${e.shiny ? '★色違いの ' : ''}${SPECIES[e.species].name}を 捕まえた！${e.boxed ? '（預かり所へ 送った）' : ''}`, 2.8, true);
          this.pulseFocus(0.7);
          break;
        case 'enrage': {
          const a = world.actors[e.id];
          if (a) this.say(`${a.species.name}は 怒りで 力を 解放した！`, 2.4, true);
          this.pulseFocus(0.7);
          break;
        }
        default: break;
      }
    }
  }

  update(world: World, scene: SceneView, targetId: number, dt: number, perfText: () => string, ctx: HudCtx): void {
    this.lastCtx = ctx;
    this.root.classList.toggle('is-touch', this.inputRef.usingTouch);
    const preset = this.opts.preset ?? 'standard';
    this.root.classList.toggle('hud-compact', preset === 'compact');
    this.root.classList.toggle('hud-minimal', preset === 'minimal');
    if (this.cutInT > 0 && (this.cutInT -= dt) <= 0) this.swapCutIn.classList.remove('show');
    const side = world.playerSide();
    const act = world.playerActive();
    const battle = world.mode === 'battle';
    const tr = world.trainer;
    const rp = world.rideProfile();
    const rideables = world.rideableSpecies();
    const tg = targetId >= 0 ? world.actors[targetId] ?? null : null;

    // 画面端ビネット＆戦闘中 UI フェード＆コンボ・コールアウト減衰
    this.root.classList.toggle('in-battle', battle);
    if (this.calloutT > 0 && (this.calloutT -= dt) <= 0) this.calloutEl.classList.remove('show');
    if (this.comboT > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0 || !battle) { this.comboCount = 0; this.comboT = 0; this.comboBox.classList.remove('show'); }
    } else if (!battle && this.comboCount > 0) {
      this.comboCount = 0;
      this.comboBox.classList.remove('show');
    }
    this.fxPulse += dt;
    if (this.dmgFxT > 0) this.dmgFxT = Math.max(0, this.dmgFxT - dt);
    if (this.focusFxT > 0) this.focusFxT = Math.max(0, this.focusFxT - dt);
    const dmgOp = this.dmgFxT > 0 ? this.dmgFxT / this.dmgFxDur : 0;
    this.fxDmg.style.opacity = dmgOp.toFixed(3);
    const hpFrac = act && act.maxHp > 0 ? act.hp / act.maxHp : 1;
    const lowHpOp = battle && act && act.hp > 0 && hpFrac < 0.28
      ? Math.max(0, Math.min(1, (0.45 + 0.55 * (0.5 + 0.5 * Math.sin(this.fxPulse * 5.2))) * (1 - hpFrac / 0.28)))
      : 0;
    this.fxLowHp.style.opacity = lowHpOp.toFixed(3);
    const focusK = this.focusFxT > 0 ? Math.sin((this.focusFxT / this.focusFxDur) * Math.PI) : 0;
    const airborneFast = !battle && !!tr && (tr.flying || tr.gliding) && tr.moving > 0.65;
    this.fxFocus.style.opacity = Math.max(focusK * 0.9, airborneFast ? 0.32 : 0).toFixed(3);

    // ── 自分 ──
    if (act) {
      if (this.meId !== act.species.id) { this.meId = act.species.id; this.mePic.src = portraitUrl(act.species.id); }
      const e0 = expForLevel(act.species.growth, act.level), e1 = expForLevel(act.species.growth, act.level + 1);
      this.meExp.style.width = `${Math.max(0, Math.min(1, (act.exp - e0) / Math.max(1, e1 - e0))) * 100}%`;
      this.meName.innerHTML = `${act.shiny ? '<span style="color:#ffd848">★</span>' : ''}${act.species.name} <small>Lv${act.level}　${act.types.map((t) => TYPE_NAMES[t]).join('・')}</small>`;
      const hp = Math.max(0, act.hp / act.maxHp);
      this.meHp.style.width = `${hp * 100}%`;
      this.meHp.style.background = hp > 0.5 ? '#58d868' : hp > 0.2 ? '#f0c838' : '#f05848';
      this.mePoise.style.width = `${Math.max(0, act.poise / act.maxPoise) * 100}%`;
      let tags = '';
      if (act.status) tags += `【${STATUS_NAME[act.status]}】`;
      for (const k of ['atk', 'def', 'spa', 'spd', 'spe'] as const) if (act.boosts[k] !== 0) tags += ` ${BOOST_NAME[k]}${act.boosts[k] > 0 ? '↑' : '↓'}`;
      if (act.state === 'break') tags += ' 【ブレイク】';
      if (this.meTags.textContent !== tags) this.meTags.textContent = tags;

      // ── ボタン ──
      const dim = !battle;
      const talk = !battle && !!ctx.talk;
      this.cool(this.atk, 0, dim && !talk, false);
      this.atk.el.classList.toggle('talk', talk);
      this.setLabel(this.atk, talk ? (ctx.talkAction ?? 'はなす') : 'こうげき');
      this.setLabel(this.ball, `<span class="sub cnt">×${ctx.balls}</span>`);
      this.ball.el.classList.toggle('off', ctx.balls <= 0 || world.balls.length > 0);
      this.setLabel(this.ballCycleBtn, `玉替<span class="sub">X</span>`);
      this.ballCycleBtn.el.style.display = this.inputRef.usingTouch ? 'none' : 'flex';
      const heals = ctx.heals ?? 0;
      this.quickHealBtn.el.style.display = battle ? 'flex' : 'none';
      this.guardBtn.el.style.display = battle ? 'flex' : 'none';
      this.tacticBtn.el.style.display = battle ? 'flex' : 'none';
      this.linkBtn.el.style.display = battle ? 'flex' : 'none';
      this.assistBtn.el.style.display = battle ? 'flex' : 'none';
      this.lock.el.style.display = battle ? 'flex' : 'none';
      this.photoBtn.el.style.display = battle ? 'none' : 'flex';
      this.crouchBtn.el.style.display = !battle && !world.rideSpecies ? 'flex' : 'none';
      if (battle) {
        const guarding = (act.guardFrames ?? 0) > 0;
        this.guardBtn.el.classList.toggle('ride-on', guarding);
        this.setLabel(this.guardBtn, `ガード<span class="sub kbd-hint">; / M</span>`);
        this.setLabel(this.quickHealBtn, `回復<span class="sub">×${heals}</span>`);
        this.quickHealBtn.el.classList.toggle('off', heals <= 0 || act.fainted || act.hp >= act.maxHp);
        const tLbl = world.tactic === 'aggressive' ? 'ガンガン' : world.tactic === 'defensive' ? 'まもり' : '温存';
        this.setLabel(this.tacticBtn, `${tLbl}<span class="sub kbd-hint">作戦G</span>`);
        const lg = Math.floor(side.linkGauge ?? 0);
        this.setLabel(this.linkBtn, `星晶<span class="sub">${lg}%</span>`);
        this.linkBtn.el.classList.toggle('off', lg < 100);
        this.linkBtn.el.classList.toggle('ready-glow', lg >= 100);
        const acd = side.assistCd ?? 0;
        const hasAlly = (side.allyActorId ?? -1) >= 0;
        this.setLabel(this.assistBtn, hasAlly ? `共闘中` : `共闘<span class="sub kbd-hint">N</span>`);
        this.assistBtn.el.classList.toggle('off', hasAlly || acd > 0);
        this.cool(this.assistBtn, acd > 0 ? acd / (18 * 60) : 0, hasAlly || acd > 0, false);
      } else if (!world.rideSpecies) {
        this.setLabel(this.crouchBtn, `${tr?.crouching ? '解除' : 'しのび'}<span class="sub kbd-hint">Z</span>`);
        this.crouchBtn.el.classList.toggle('ride-on', !!tr?.crouching);
      }
      if (battle) {
        this.cool(this.dodge, act.dodges > 0 ? 0 : act.dodgeRegen > 0 ? 1 - act.dodgeRegen / 150 : 0, act.dodges <= 0, false);
        this.setLabel(this.dodge, `かいひ<span class="sub">${'●'.repeat(act.dodges)}${'○'.repeat(Math.max(0, 2 - act.dodges))}</span>`);
      } else {
        this.cool(this.dodge, 0, false, false);
        const jLbl = rp?.kind === 'fly' ? (tr?.flying ? '上昇' : '離陸') : rp?.kind === 'glide' && tr && tr.alt > 0.2 ? '滑空' : 'ジャンプ';
        this.setLabel(this.dodge, `${jLbl}<span class="sub">Space</span>`);
      }
      for (let i = 0; i < 4; i++) {
        const b = this.moves[i], mv = act.moves[i];
        if (!battle || !mv) { b.el.style.display = 'none'; continue; }
        b.el.style.display = 'flex';
        let effBadge = '';
        if (battle && tg && tg.onField && !tg.fainted && mv.category !== 'status') {
          const ef = effectiveness(mv.type, tg.types);
          const cb = !!this.opts.colorblind;
          if (ef === 0) effBadge = `<span style="color:#ff6a6a;font-weight:800"> ${cb ? '✕無効' : '✕むこう'}</span>`;
          else if (ef > 1) effBadge = `<span style="color:#6cf8ff;font-weight:800"> ${cb ? '◆抜群' : '◎抜群'}</span>`;
          else if (ef < 1) effBadge = `<span style="color:#9aa4b4"> ${cb ? '▲半減' : '△半減'}</span>`;
        }
        this.setLabel(b, `<span class="${mv.name.length >= 6 ? 'long' : ''}">${mv.name}</span><span class="sub">${TYPE_NAMES[mv.type]}${effBadge}</span>`);
        this.setIcon(b, iconUrl(`type_${mv.type}`));
        b.el.style.borderColor = TYPE_COLORS[mv.type];
        this.cool(b, act.cd[i] > 0 ? act.cd[i] / mv.cooldown : 0, dim, battle);
      }
      // 交代：受けられる 仲間は ひかる（見えている 予兆の タイプから 判定）
      const targets = world.swapTargets(side);
      let threatType: string | null = null;
      if (battle && this.opts.swapHint) {
        let soon = 999;
        for (const th of world.threatsAgainst(act, 45)) if (th.frames < soon) { soon = th.frames; threatType = th.type; }
      }
      for (let i = 0; i < 2; i++) {
        const b = this.swaps[i];
        const ti = targets[i];
        if (!battle || ti === undefined) { b.el.style.display = 'none'; continue; }
        const mate = world.actors[side.party[side.tag[ti]]];
        b.el.style.display = 'flex';
        this.setLabel(b, `${mate.species.name}<span class="sub">Lv${mate.level} ${mate.types.map((t) => TYPE_NAMES[t]).join('・')}</span>`);
        this.setIcon(b, portraitUrl(mate.species.id));
        b.el.style.borderColor = TYPE_COLORS[mate.types[0]];
        (b.el.querySelector('.hp i') as HTMLElement).style.width = `${Math.max(0, mate.hp / mate.maxHp) * 100}%`;
        this.cool(b, side.swapCd > 0 ? side.swapCd / 360 : 0, dim || mate.fainted, battle);
        const hot = !!threatType && !mate.fainted && side.swapCd <= 0 && effectiveness(threatType as never, mate.types) <= 0.5;
        b.el.style.boxShadow = hot ? '0 0 0 4px #70f0ff, 0 0 18px 6px rgba(112,240,255,0.8)' : '';
      }
      this.setLabel(this.stance, battle ? (world.manual && world.engagedCount() === 0 && world.npcBattle < 0 ? 'もどれ' : '戦闘中') : 'いけ！');
      this.stance.el.classList.toggle('off', battle && !(world.manual && world.engagedCount() === 0 && world.npcBattle < 0));
      this.lock.el.classList.toggle('off', !battle);

      // ── モンスターライドボタン（探索時） ──
      const showRide = !battle;
      this.rideBtn.el.style.display = showRide ? 'flex' : 'none';
      this.rideCycleBtn.el.style.display = showRide && rideables.length >= 2 ? 'flex' : 'none';
      this.descBtn.el.style.display = showRide && !!tr?.flying ? 'flex' : 'none';
      if (showRide) {
        const activeRideSp = world.rideSpecies ? SPECIES[world.rideSpecies] : rideables[0];
        if (activeRideSp?.ride) {
          this.setIcon(this.rideBtn, world.rideSpecies ? portraitUrl(activeRideSp.id) : iconUrl(RIDE_KIND_ICON[activeRideSp.ride.kind]));
          const tag = RIDE_KIND_LABEL[activeRideSp.ride.kind];
          this.setLabel(this.rideBtn, `${world.rideSpecies ? '降りる' : '乗る'}<span class="sub">${tag}</span>`);
          this.rideBtn.el.classList.toggle('ride-on', !!world.rideSpecies);
          this.rideBtn.el.classList.toggle('off', false);
        } else {
          this.setIcon(this.rideBtn, iconUrl('tool_ride'));
          this.setLabel(this.rideBtn, 'ライド<span class="sub">なし</span>');
          this.rideBtn.el.classList.remove('ride-on');
          this.rideBtn.el.classList.add('off');
        }
        this.setLabel(this.rideCycleBtn, '切替<span class="sub">V</span>');
        this.setLabel(this.descBtn, '下降<span class="sub">C</span>');
      }
      if (!battle && world.rideSpecies && rp) {
        const sp = SPECIES[world.rideSpecies];
        const status = tr?.flying ? `飛行中 高度 ${tr.alt.toFixed(1)}m` : tr?.gliding ? '滑空中' : tr?.onWater ? '水上滑走中' : '騎乗中';
        const rHtml = `<b>${sp.name}【${RIDE_KIND_LABEL[rp.kind]}】</b>${status}<br>${rp.feel}`;
        if (this.rideLast !== rHtml) { this.rideLast = rHtml; this.ridePill.innerHTML = rHtml; }
        this.ridePill.classList.add('show');
      } else if (!battle && tr && (tr.crouching || tr.inGrass)) {
        const mode = tr.crouching && tr.inGrass ? '草むら＋しゃがみ隠密' : tr.crouching ? 'しのび足中' : '草むら隠密中';
        const rHtml = `<b>👁 ${mode}</b><br>気配を消している（背後からカプセルで超ボーナス！）`;
        if (this.rideLast !== rHtml) { this.rideLast = rHtml; this.ridePill.innerHTML = rHtml; }
        this.ridePill.classList.add('show');
      } else {
        this.ridePill.classList.remove('show');
      }
    }

    // ── ボス専用トップバー（技の予兆名もリアルタイム表示） ──
    const boss = battle ? world.actors.find((a) => a.side !== 0 && a.boss && a.onField && a.state !== 'faint' && world.isEngaged(a)) : null;
    if (boss) {
      if (this.bossId !== boss.species.id) { this.bossId = boss.species.id; this.bossPic.src = portraitUrl(boss.species.id); }
      const windup = boss.state === 'attack' && boss.attack && boss.t <= boss.attack.move.startup;
      const tag = windup
        ? `<span class="btag" style="background:#ff9428;color:#111">⚡ ${boss.attack!.move.name}！</span>`
        : boss.enraged ? '<span class="btag">怒り</span>'
        : boss.state === 'break' ? '<span class="btag" style="background:#d4a020;color:#111">ブレイク</span>' : '';
      const bHtml = `<span>ヌシ ${boss.species.name} Lv${boss.level}</span>${tag}`;
      if (this.bossName.innerHTML !== bHtml) this.bossName.innerHTML = bHtml;
      this.bossHp.style.width = `${Math.max(0, boss.hp / boss.maxHp) * 100}%`;
      this.bossPoise.style.width = `${Math.max(0, boss.poise / boss.maxPoise) * 100}%`;
      if (boss.bossPart) {
        this.bossPartRow.style.display = 'flex';
        this.bossPartLbl.textContent = boss.bossPart.broken ? `${boss.bossPart.name}（破壊済）` : boss.bossPart.name;
        this.bossPartFill.style.width = `${Math.max(0, boss.bossPart.hp / boss.bossPart.maxHp) * 100}%`;
        this.bossPartRow.classList.toggle('broken', boss.bossPart.broken);
      } else {
        this.bossPartRow.style.display = 'none';
      }
      this.bossBar.classList.add('show');
      this.bossBar.classList.toggle('enraged', !!boss.enraged);
    } else {
      this.bossBar.classList.remove('show', 'enraged');
    }

    // ── 目標ガイド & 天候ピル & ミニマップ ──
    if (ctx.zone) {
      const objHtml = `<b>${ctx.zone.def.name}</b>${ctx.objective ?? ''}`;
      if (this.objLast !== objHtml) { this.objLast = objHtml; this.objBar.innerHTML = objHtml; }
      const wi = WEATHER_INFO[world.currentWeather() ?? ctx.zone.def.weather ?? 'sunny'] ?? WEATHER_INFO.sunny;
      const isNight = scene.env.night > 0.45;
      const tIcon = isNight ? 'time_night' : 'time_day';
      const todLbl = scene.env.tod < 0.12 ? '朝' : scene.env.tod < 0.56 ? '昼' : scene.env.tod < 0.72 ? '夕' : '夜';
      const wHtml = `<img src="${iconUrl(tIcon)}" alt=""><span>${todLbl}</span><img src="${iconUrl(wi.icon)}" alt=""><span class="wboost">${wi.boost}</span>`;
      if (this.weatherLast !== wHtml) { this.weatherLast = wHtml; this.weatherPill.innerHTML = wHtml; }
      this.drawMinimap(ctx.zone, world, ctx.flags ?? {}, dt, ctx.nowSec ?? 0, scene.yaw, ctx.waypoint ?? null, ctx.outbreak ?? null);
    }

    // ── 画面外の敵攻撃予兆矢印（最大 4 体） ──
    if (this.edgeFlashT > 0) this.edgeFlashT = Math.max(0, this.edgeFlashT - dt);
    let waIdx = 0;
    if (battle && act) {
      const vw = window.innerWidth, vh = window.innerHeight;
      const cx = vw * 0.5, cy = vh * 0.5;
      const b = scene.basis();
      for (const a of world.actors) {
        if (waIdx >= this.warnArrows.length) break;
        if (a.side === 0 || !a.onField || a.state !== 'attack' || !a.attack || a.t > a.attack.move.startup) continue;
        if (!world.isEngaged(a)) continue;
        const onScreen = scene.project(a.x, scene.headY(a) * 0.6, a.z, this.pt)
          && this.pt.x >= 16 && this.pt.x <= vw - 16 && this.pt.y >= 16 && this.pt.y <= vh - 16;
        if (onScreen) continue;
        const dx = a.x - act.x, dz = a.z - act.z;
        const sx = dx * b.rx + dz * b.rz;
        const sy = -(dx * b.fx + dz * b.fz);
        const ang = Math.atan2(sy, sx);
        const rx = Math.max(80, cx - 36), ry = Math.max(80, cy - 36);
        const px = cx + Math.cos(ang) * rx;
        const py = cy + Math.sin(ang) * ry;
        const wa = this.warnArrows[waIdx++];
        wa.style.display = 'block';
        wa.classList.toggle('unblockable', !!a.attack.move.unblockable);
        wa.style.transform = `translate3d(${(px - 11).toFixed(1)}px, ${(py - 11).toFixed(1)}px, 0) rotate(${(ang + Math.PI * 0.5).toFixed(3)}rad)`;
      }
    }
    for (let i = waIdx; i < this.warnArrows.length; i++) {
      if (this.warnArrows[i].style.display !== 'none') this.warnArrows[i].style.display = 'none';
    }

    // ── 相手の 表示（技予兆名も表示） ──
    const cands: Actor[] = [];
    if (act) {
      for (const a of world.actors) {
        if (a.side === 0 || !a.onField || a.state === 'faint') continue;
        const d = Math.abs(a.x - act.x) + Math.abs(a.z - act.z);
        if (world.isEngaged(a) ? d < 60 : d < 22) cands.push(a);
      }
      cands.sort((p, q) => (Math.abs(p.x - act.x) + Math.abs(p.z - act.z)) - (Math.abs(q.x - act.x) + Math.abs(q.z - act.z)));
    }
    for (let i = 0; i < this.tags.length; i++) {
      const t = this.tags[i], a = cands[i];
      if (!a || !scene.project(a.x, scene.headY(a) + 0.35, a.z, this.pt)) { t.el.style.display = 'none'; t.id = -1; continue; }
      t.id = a.id;
      t.el.style.display = 'block';
      t.el.style.transform = `translate3d(${this.pt.x.toFixed(1)}px, ${(this.pt.y - 34).toFixed(1)}px, 0)`;
      const nm = `${a.shiny ? '★' : ''}${a.boss ? 'ヌシ ' : ''}${a.species.name} Lv${a.level}`;
      if (t.nm.textContent !== nm) t.nm.textContent = nm;
      t.hp.style.width = `${Math.max(0, a.hp / a.maxHp) * 100}%`;
      t.poise.style.width = `${Math.max(0, a.poise / a.maxPoise) * 100}%`;
      t.el.classList.toggle('target', a.id === targetId);
      t.el.classList.toggle('broken', a.state === 'break');
      const windup = a.state === 'attack' && a.attack && a.t <= a.attack.move.startup;
      const st = windup ? `⚡ ${a.attack!.move.name}！` : a.state === 'break' ? 'ブレイク' : a.enraged ? '怒り' : a.status ? STATUS_NAME[a.status] : world.isEngaged(a) ? '' : a.behavior === 'docile' ? '（おとなしい）' : '';
      if (t.st.textContent !== st) t.st.textContent = st;
    }

    // ── 数字 ──
    for (const n of this.nums) {
      if (n.t >= n.dur) { if (n.el.style.display !== 'none') n.el.style.display = 'none'; continue; }
      n.t += dt;
      const k = n.t / n.dur;
      if (!scene.project(n.x, n.y + k * 1.1, n.z, this.pt)) { n.el.style.opacity = '0'; continue; }
      n.el.style.transform = `translate3d(${this.pt.x.toFixed(1)}px, ${this.pt.y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${(k < 0.15 ? 0.7 + k * 3 : 1.15 - k * 0.15).toFixed(2)})`;
      n.el.style.opacity = k > 0.7 ? ((1 - k) / 0.3).toFixed(2) : '1';
    }

    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0) {
        const next = this.queue.shift();
        if (next) { this.banner.textContent = next.text; this.bannerT = next.sec; } else this.banner.classList.remove('show');
      }
    }

    const hint = battle
      ? (world.manual && world.engagedCount() === 0 && world.npcBattle < 0 ? 'モンスターを 操作中 ／ 「もどれ」で 主人公に もどる' : 'Tab ターゲット切替 ／ H クイック回復 ／ G 作戦切替 ／ 攻撃直前の交代で「ジャスト交代」')
      : ctx.talk ? `${ctx.talk}：「${ctx.talkAction ?? 'はなす'}」`
      : world.rideSpecies && rp ? (rp.kind === 'fly' ? '飛行ライド：Space 上昇 ／ C 下降 ／ V 乗り換え ／ Shift 下車 ／ 上昇気流リングで大上昇！' : rp.kind === 'glide' ? '滑空ライド：Space ジャンプ＆長押し滑空 ／ 上昇気流リングで高所へ ／ Shift 下車' : 'ライド中：Space ジャンプ ／ V 乗り換え ／ Shift 下車')
      : rideables.length > 0 ? 'Shift ライド ／ Z しのび足（ステルス捕獲）／ X 玉替 ／ 光る結晶で素材採集＆クラフト'
      : 'スティックで 歩く ／ Z しのび足 ／ 光るポイントで採集 ／ 右上マップでワープ';
    if (this.hint.textContent !== hint) this.hint.textContent = hint;

    this.perf.style.display = this.opts.perf ? 'block' : 'none';
    if (this.opts.perf && (this.perfT -= dt) <= 0) { this.perfT = 0.25; this.perf.textContent = perfText(); }
    void this.root;
  }

  private bakeMinimap(zone: Zone): void {
    const W = 104, ctx = this.mmBg.getContext('2d')!;
    const b = zone.def.biome ?? 'meadow';
    const land = b === 'snow' ? '#b8d0e4' : b === 'harbor' ? '#cbb278' : b === 'volcano' ? '#584b4c' : b === 'sanctum' ? '#529488'
      : b === 'canyon' ? '#b66e46' : b === 'mist' ? '#4a6b66' : b === 'ruins' ? '#4b5a82' : b === 'sea_cave' ? '#2c6076' : b === 'sky_spire' ? '#92bee2' : '#589448';
    const wall = b === 'snow' ? '#5c7288' : b === 'harbor' ? '#6e5c42' : b === 'volcano' ? '#2c2528' : b === 'sanctum' ? '#3a3c62'
      : b === 'canyon' ? '#623a28' : b === 'mist' ? '#2c3d44' : b === 'ruins' ? '#282f4c' : b === 'sea_cave' ? '#142a3a' : b === 'sky_spire' ? '#567298' : '#2f4e32';
    const road = b === 'snow' ? '#e8f0f8' : b === 'sanctum' || b === 'ruins' || b === 'sky_spire' ? '#dcd8f0' : b === 'sea_cave' ? '#68c8d8' : '#d8c28c';
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, W, W);
    const step = 2;
    for (let py = 0; py < W; py += step) {
      const wz = (py / W) * zone.size;
      for (let px = 0; px < W; px += step) {
        const wx = (px / W) * zone.size;
        const h = zone.heightAt(wx, wz);
        if (h < zone.sea - 0.2) { ctx.fillStyle = '#2d78b8'; }
        else if (!zone.ground.walkable(wx, wz)) { continue; }
        else if (zone.pathDist(wx, wz) < 4.5) { ctx.fillStyle = road; }
        else { ctx.fillStyle = land; }
        ctx.fillRect(px, py, step, step);
      }
    }
    this.mmLbl.textContent = zone.def.name;
    this.mmBakedZone = zone.def.id;
  }

  private drawMinimap(
    zone: Zone,
    world: World,
    flags: Record<string, number>,
    dt: number,
    nowSec = 0,
    camYaw = 0,
    waypoint: { zone: string; x: number; z: number } | null = null,
    outbreak: { zone: string; x: number; z: number } | null = null,
  ): void {
    if (this.mmBakedZone !== zone.def.id) this.bakeMinimap(zone);
    if ((this.mmTick -= dt) > 0) return;
    this.mmTick = 0.08;
    const W = 104, ctx = this.mmCtx, inv = W / zone.size;
    ctx.clearRect(0, 0, W, W);
    const rotate = !!this.opts.minimapRotate;
    ctx.save();
    if (rotate) {
      ctx.translate(W * 0.5, W * 0.5);
      ctx.rotate(camYaw + Math.PI);
      ctx.translate(-W * 0.5, -W * 0.5);
    }
    ctx.drawImage(this.mmBg, 0, 0);

    // 出入口（水色）
    ctx.fillStyle = '#6cf0ff';
    for (const e of zone.exits) ctx.fillRect(e.x * inv - 2.5, e.z * inv - 2.5, 5, 5);
    // ジャンプ台（明るいシアン）
    ctx.fillStyle = '#50ffe8';
    for (const jp of zone.jumpPads) { ctx.beginPath(); ctx.arc(jp.x * inv, jp.z * inv, 2.2, 0, Math.PI * 2); ctx.fill(); }
    // 上昇気流リング（シアン輪）
    ctx.strokeStyle = '#70f8ff';
    ctx.lineWidth = 1.2;
    for (const th of zone.thermals) { ctx.beginPath(); ctx.arc(th.x * inv, th.z * inv, 3, 0, Math.PI * 2); ctx.stroke(); }
    // 採集ポイント（復活判定つき・明るい緑）
    ctx.fillStyle = '#7cff88';
    for (const gn of zone.gatherables) {
      const ts = flags[`gather_${gn.key}`] ?? 0;
      if (ts === 0 || (ts >= 2 && nowSec - ts >= 180)) ctx.fillRect(gn.x * inv - 1.5, gn.z * inv - 1.5, 3, 3);
    }
    // 未解除クリスタルスイッチ（紫）
    ctx.fillStyle = '#d480ff';
    for (const sw of zone.switches) if (!flags[`sw_${sw.key}`]) ctx.fillRect(sw.x * inv - 2.5, sw.z * inv - 2.5, 5, 5);
    // 未解決の属性ギミック（オレンジ菱形）
    ctx.fillStyle = '#ff9d3b';
    for (const gm of zone.gimmicks ?? []) {
      if (flags[`gimmick_${gm.id}`]) continue;
      const gx = gm.x * inv, gz = gm.z * inv;
      ctx.beginPath();
      ctx.moveTo(gx, gz - 3.5);
      ctx.lineTo(gx + 3.5, gz);
      ctx.lineTo(gx, gz + 3.5);
      ctx.lineTo(gx - 3.5, gz);
      ctx.closePath();
      ctx.fill();
    }
    // 星晶牧場（緑金の丸）
    if (zone.ranchCenter) {
      ctx.fillStyle = '#b4ff6a';
      ctx.strokeStyle = '#204018';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(zone.ranchCenter.x * inv, zone.ranchCenter.z * inv, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    // 星晶異変オーラ（脈動する紫金の輪）
    if (outbreak && outbreak.zone === zone.def.id) {
      const pulse = 4.2 + Math.sin(nowSec * 5) * 1.4;
      ctx.strokeStyle = '#ffe066';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(outbreak.x * inv, outbreak.z * inv, pulse, 0, Math.PI * 2);
      ctx.stroke();
    }
    // ウェイポイントピン（脈動するシアン丸）
    if (waypoint && waypoint.zone === zone.def.id) {
      const pulse = 3.6 + Math.sin(nowSec * 6) * 1.2;
      ctx.strokeStyle = '#58f0ff';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(waypoint.x * inv, waypoint.z * inv, pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#58f0ff';
      ctx.beginPath();
      ctx.arc(waypoint.x * inv, waypoint.z * inv, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    // たき火・いやしの泉（緑）
    ctx.fillStyle = '#58ff9a';
    if (zone.field.camp) { ctx.beginPath(); ctx.arc(zone.field.camp.x * inv, zone.field.camp.z * inv, 3, 0, Math.PI * 2); ctx.fill(); }
    for (const sp of zone.springs) { ctx.beginPath(); ctx.arc(sp.x * inv, sp.z * inv, 2.5, 0, Math.PI * 2); ctx.fill(); }
    // 未開封の宝箱（金）
    ctx.fillStyle = '#ffd84a';
    for (const t of zone.treasures) if (!flags[`chest_${t.key}`]) ctx.fillRect(t.x * inv - 2, t.z * inv - 2, 4, 4);
    // NPC / 試練の主（橙）
    ctx.fillStyle = '#ffaa44';
    for (const p of zone.people) { ctx.beginPath(); ctx.arc(p.x * inv, p.z * inv, p.role === 'leader' ? 3 : 2, 0, Math.PI * 2); ctx.fill(); }
    // 野生・ヌシ（白 / 赤）
    for (const a of world.actors) {
      if (a.side === 0 || !a.onField || a.state === 'faint') continue;
      ctx.fillStyle = a.boss ? '#ff3850' : 'rgba(255,255,255,0.75)';
      ctx.beginPath();
      ctx.arc(a.x * inv, a.z * inv, a.boss ? 3.8 : 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // プレイヤー（矢印）
    const p = world.mode === 'battle' && world.playerActive()?.onField ? world.playerActive()! : world.trainer;
    if (p) {
      const px = p.x * inv, pz = p.z * inv;
      const ang = Math.atan2(p.fx, p.fz);
      ctx.save();
      ctx.translate(px, pz);
      ctx.rotate(-ang + Math.PI);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#0a1420';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -5);
      ctx.lineTo(3.5, 4);
      ctx.lineTo(0, 2);
      ctx.lineTo(-3.5, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
}
