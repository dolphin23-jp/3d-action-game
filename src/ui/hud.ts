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

const STATUS_NAME = { brn: 'やけど', psn: 'どく', par: 'まひ' } as const;
const BOOST_NAME = { atk: 'こうげき', def: 'ぼうぎょ', spa: 'とくこう', spd: 'とくぼう', spe: 'すばやさ' } as const;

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

export interface HudOptions { perf: boolean; swapHint: boolean }
/** 画面の 側から 渡す、その ときの 状況 */
export interface HudCtx {
  /** 話しかけられる 相手・調べられる 物（いなければ null） */
  talk: string | null;
  /** ボタンの 表示（「はなす」「しらべる」「ワープ」など） */
  talkAction?: string;
  /** 残りの カプセルと、その 名前 */
  balls: number;
  ballName: string;
  zone?: Zone;
  objective?: string;
  flags?: Record<string, number>;
}

export class Hud {
  opts: HudOptions = { perf: true, swapHint: true };
  /** タグを タップして 選んだ 相手（読んだら -1 に もどす） */
  pickedTarget = -1;
  menuOpen = false;
  /** メニューが 開いた・閉じた */
  onMenu: (open: boolean) => void = () => {};
  /** ≡ ボタンが 押された（中身は game が 組み立てる） */
  onMenuButton: () => void = () => {};
  /** ミニマップが 押された（ワールドマップを 開く） */
  onMapButton: () => void = () => {};

  private root: HTMLElement;
  private atk!: Btn;
  private dodge!: Btn;
  private moves: Btn[] = [];
  private swaps: Btn[] = [];
  private stance!: Btn;
  private ball!: Btn;
  private lock!: Btn;
  private menuBtn!: Btn;
  private all: Btn[] = [];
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
  private hint: HTMLDivElement;
  private perf: HTMLDivElement;
  private menu: HTMLDivElement;
  private menuBody: HTMLDivElement;
  private pt = { x: 0, y: 0 };
  private perfT = 0;

  constructor(root: HTMLElement, input: Input) {
    this.root = root;
    const mk = (x: number, y: number, r: number, bit: number, label: string, cls = '', w?: number, h?: number, onTap?: () => void): Btn => {
      const e = el(`btn ${cls}`, root);
      const ic = el('ic', e);
      const cd = el('cd', e);
      const lbl = el('lbl', e, label);
      input.bindButton(e, bit, onTap);
      const b: Btn = { el: e, ic, icon: '', cd, lbl, x, y, r, w, h, last: label, wasReady: true };
      this.all.push(b);
      return b;
    };
    // 位置は 右下からの 距離（高さ 400px を 1 と した 単位）
    this.atk = mk(70, 70, 44, BTN.ATTACK, 'こうげき');
    this.dodge = mk(168, 48, 32, BTN.DODGE, 'かいひ');
    this.moves = [
      mk(176, 122, 31, BTN.M1, ''), mk(128, 178, 31, BTN.M2, ''), mk(60, 182, 31, BTN.M3, ''), mk(238, 70, 31, BTN.M4, ''),
    ];
    this.swaps = [mk(58, 262, 0, BTN.SWAP1, '', 'swap', 88, 54), mk(154, 262, 0, BTN.SWAP2, '', 'swap', 88, 54)];
    for (const s of this.swaps) el('hp', s.el, '<i></i>');
    this.stance = mk(246, 152, 28, BTN.STANCE, 'いけ！');
    this.ball = mk(308, 92, 27, BTN.BALL, '', 'ball');
    this.lock = mk(236, 236, 22, 0, '', '', undefined, undefined, () => { input.lockPressed = true; });
    this.menuBtn = mk(28, 0, 20, 0, '≡', '', undefined, undefined, () => this.onMenuButton());
    this.setIcon(this.atk, iconUrl('icon_attack'));
    this.setIcon(this.dodge, iconUrl('icon_dodge'));
    this.setIcon(this.ball, iconUrl('icon_ball'));
    this.setIcon(this.lock, iconUrl('icon_lock'));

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
    this.banner = el('banner', root);
    this.hint = el('hint', root);
    this.perf = el('perf', root);
    this.menu = el('menu', root);
    this.menuBody = el('panel', this.menu);
    window.addEventListener('resize', () => this.layout());
    this.layout();
  }

  layout(): void {
    const U = Math.min(1.5, Math.max(0.78, Math.min(window.innerHeight / 400, window.innerWidth / 760)));
    for (const b of this.all) {
      const s = b.el.style;
      if (b === this.menuBtn) {
        s.right = `calc(${28 * U}px + var(--sar))`; s.top = `calc(${26 * U}px + var(--sat))`; s.left = 'auto';
        s.transform = 'translate(50%, -50%)';
      } else {
        s.right = `calc(${b.x * U}px + var(--sar))`; s.bottom = `calc(${b.y * U}px + var(--sab))`;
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

  private num(x: number, y: number, z: number, text: string, cls: string, dur = 0.8): void {
    let n = this.nums[0];
    for (const k of this.nums) { if (k.t >= k.dur) { n = k; break; } if (k.t / k.dur > n.t / n.dur) n = k; }
    n.x = x + (Math.random() - 0.5) * 0.7; n.y = y; n.z = z + (Math.random() - 0.5) * 0.7; n.t = 0; n.dur = dur;
    n.el.className = `num ${cls}`;
    n.el.textContent = text;
    n.el.style.display = 'block';
  }

  onEvents(world: World, scene: SceneView, events: readonly SimEvent[]): void {
    for (const e of events) {
      switch (e.t) {
        case 'hit': {
          const to = world.actors[e.to];
          const cls = to.side === 0 ? 'me-hit' : e.eff > 1 ? 'se' : e.eff < 1 ? 'nve' : '';
          this.num(e.x, scene.headY(to) - 0.2, e.z, `${e.dmg}${e.crit ? '!' : ''}`, cls);
          break;
        }
        case 'immune': { const a = world.actors[e.to]; this.num(a.x, scene.headY(a), a.z, 'こうかなし', 'nve'); break; }
        case 'dodge': if (e.just) { const a = world.actors[e.id]; this.num(a.x, scene.headY(a) + 0.3, a.z, 'ジャスト回避！', 'good', 0.9); } break;
        case 'break': { const a = world.actors[e.id]; this.num(a.x, scene.headY(a) + 0.5, a.z, 'ブレイク！', 'se', 1.2); break; }
        case 'status': { const a = world.actors[e.id]; this.num(a.x, scene.headY(a) + 0.3, a.z, STATUS_NAME[e.status], 'txt', 1.1); break; }
        case 'boost': { const a = world.actors[e.id]; this.num(a.x, scene.headY(a) + 0.3, a.z, `${BOOST_NAME[e.stat]} ${e.stages > 0 ? '↑' : '↓'}`, e.stages > 0 ? 'good' : 'nve', 1.1); break; }
        case 'heal': { const a = world.actors[e.id]; if (e.amount > 0) this.num(a.x, scene.headY(a), a.z, `+${e.amount}`, 'good', 1.0); break; }
        case 'swap':
          if (e.side !== 0) break;
          if (e.just) this.say('ジャスト交代！', 1.2, true);
          else if (e.misread) this.say('読みちがい…', 1.0, true);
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
        case 'evolve': this.say(`${SPECIES[e.from].name}は ${SPECIES[e.to].name}に 進化した！`, 3.0); break;
        case 'ballShake': this.say('・'.repeat(e.n), 0.5, true); break;
        case 'ballBreak': this.say('ああっ、出てきて しまった！', 1.2, true); break;
        case 'ballRefuse':
          this.say(e.reason === 'trainer' ? '人の モンスターには 投げられない' : e.reason === 'boss' ? 'ヌシは、体勢を くずさないと 入らない' : e.reason === 'far' ? '遠すぎる（もっと 近くで）' : 'カプセルを 投げる 相手が いない', 1.4, true);
          break;
        case 'caught': this.say(`${SPECIES[e.species].name}を 捕まえた！${e.boxed ? '（預かり所へ 送った）' : ''}`, 2.6, true); break;
        default: break;
      }
    }
  }

  update(world: World, scene: SceneView, targetId: number, dt: number, perfText: () => string, ctx: HudCtx): void {
    const side = world.playerSide();
    const act = world.playerActive();
    const battle = world.mode === 'battle';

    // ── 自分 ──
    if (act) {
      if (this.meId !== act.species.id) { this.meId = act.species.id; this.mePic.src = portraitUrl(act.species.id); }
      const e0 = expForLevel(act.species.growth, act.level), e1 = expForLevel(act.species.growth, act.level + 1);
      this.meExp.style.width = `${Math.max(0, Math.min(1, (act.exp - e0) / Math.max(1, e1 - e0))) * 100}%`;
      this.meName.innerHTML = `${act.species.name} <small>Lv${act.level}　${act.types.map((t) => TYPE_NAMES[t]).join('・')}</small>`;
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
      this.cool(this.dodge, act.dodges > 0 ? 0 : act.dodgeRegen > 0 ? 1 - act.dodgeRegen / 150 : 0, dim || act.dodges <= 0, false);
      this.setLabel(this.dodge, `かいひ<span class="sub">${'●'.repeat(act.dodges)}${'○'.repeat(Math.max(0, 2 - act.dodges))}</span>`);
      for (let i = 0; i < 4; i++) {
        const b = this.moves[i], mv = act.moves[i];
        if (!mv) { b.el.style.display = 'none'; continue; }
        b.el.style.display = 'flex';
        this.setLabel(b, `<span class="${mv.name.length >= 6 ? 'long' : ''}">${mv.name}</span><span class="sub">${TYPE_NAMES[mv.type]}</span>`);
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
        if (ti === undefined) { b.el.style.display = 'none'; continue; }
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
    }

    // ── 目標ガイド & ミニマップ ──
    if (ctx.zone) {
      const objHtml = `<b>${ctx.zone.def.name}</b>${ctx.objective ?? ''}`;
      if (this.objLast !== objHtml) { this.objLast = objHtml; this.objBar.innerHTML = objHtml; }
      this.drawMinimap(ctx.zone, world, ctx.flags ?? {}, dt);
    }

    // ── 相手の 表示 ──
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
      const nm = `${a.boss ? 'ヌシ ' : ''}${a.species.name} Lv${a.level}`;
      if (t.nm.textContent !== nm) t.nm.textContent = nm;
      t.hp.style.width = `${Math.max(0, a.hp / a.maxHp) * 100}%`;
      t.poise.style.width = `${Math.max(0, a.poise / a.maxPoise) * 100}%`;
      t.el.classList.toggle('target', a.id === targetId);
      t.el.classList.toggle('broken', a.state === 'break');
      const st = a.state === 'break' ? 'ブレイク' : a.status ? STATUS_NAME[a.status] : world.isEngaged(a) ? '' : a.behavior === 'docile' ? '（おとなしい）' : '';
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
      ? (world.manual && world.engagedCount() === 0 && world.npcBattle < 0 ? 'モンスターを 操作中 ／ 「もどれ」で 主人公に もどる' : '相手の 攻撃の 直前に、受けられる 仲間へ 交代すると「ジャスト交代」')
      : ctx.talk ? `${ctx.talk}：「${ctx.talkAction ?? 'はなす'}」` : world.field?.camp ? '「いけ！」で モンスターを 動かす ／ 右上マップで ワープ ／ たき火で 回復' : 'スティックで 歩く ／ 右上マップで ワープ ／ 人の 近くで「はなす」';
    if (this.hint.textContent !== hint) this.hint.textContent = hint;

    this.perf.style.display = this.opts.perf ? 'block' : 'none';
    if (this.opts.perf && (this.perfT -= dt) <= 0) { this.perfT = 0.25; this.perf.textContent = perfText(); }
    void this.root;
  }

  private bakeMinimap(zone: Zone): void {
    const W = 104, ctx = this.mmBg.getContext('2d')!;
    const b = zone.def.biome ?? 'meadow';
    const land = b === 'snow' ? '#b8d0e4' : b === 'harbor' ? '#cbb278' : b === 'volcano' ? '#584b4c' : b === 'sanctum' ? '#529488' : '#589448';
    const wall = b === 'snow' ? '#5c7288' : b === 'harbor' ? '#6e5c42' : b === 'volcano' ? '#2c2528' : b === 'sanctum' ? '#3a3c62' : '#2f4e32';
    const road = b === 'snow' ? '#e8f0f8' : b === 'sanctum' ? '#dcd8f0' : '#d8c28c';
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

  private drawMinimap(zone: Zone, world: World, flags: Record<string, number>, dt: number): void {
    if (this.mmBakedZone !== zone.def.id) this.bakeMinimap(zone);
    if ((this.mmTick -= dt) > 0) return;
    this.mmTick = 0.08;
    const W = 104, ctx = this.mmCtx, inv = W / zone.size;
    ctx.drawImage(this.mmBg, 0, 0);

    // 出入口（水色）
    ctx.fillStyle = '#6cf0ff';
    for (const e of zone.exits) ctx.fillRect(e.x * inv - 2.5, e.z * inv - 2.5, 5, 5);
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
  }
}
