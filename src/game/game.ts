/**
 * ゲームの 進行（P0 パイロット）。入力 → 固定ステップの 計算 → 描画、を つなぐ。
 * 計算は 1 秒 60 ステップで 固定。描画は 端末の 速さに 合わせ、ステップの あいだを 補間する（DESIGN §5・§8）。
 */
import { Sfx } from '../audio/sfx';
import { Input } from '../engine/input';
import { ModelView } from '../render/actors';
import { loadManifest, loadModel, loadPropGeometry } from '../render/models';
import type { PropGeos } from '../render/terrain';
import { SceneView } from '../render/scene';
import { SPECIES } from '../sim/defs';
import type { Actor, InputFrame } from '../sim/state';
import { World } from '../sim/world';
import { Hud } from '../ui/hud';
import { buildZone, type Zone } from '../world/zone';
import { PLAYER_PARTY, ZONE_PILOT } from '../world/zonePilot';

const STEP = 1 / 60;
const SAVE_KEY = '3dag.pilot.opts';

interface Saved { quality: 'auto' | 'high' | 'mid' | 'low'; grass: number; camAssist: boolean; perf: boolean; swapHint: boolean; sound: boolean }

export class Game {
  zone: Zone;
  world: World;
  scene: SceneView;
  hud: Hud;
  input = new Input();
  sfx = new Sfx();
  targetId = -1;
  paused = true;

  private acc = 0;
  private last = 0;
  private prev: Float32Array;
  private frame: InputFrame = { mx: 0, mz: 0, buttons: 0, target: -1 };
  private fps = 60;
  private worst = 0;
  private worstT = 0;
  private simMs = 0;
  private dropped = 0;
  private seed: number;

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    const q = new URLSearchParams(location.search);
    this.seed = Number(q.get('seed') ?? 12345) || 12345;
    this.zone = buildZone(ZONE_PILOT);
    this.world = this.makeWorld();
    this.prev = new Float32Array((this.world.actors.length + 1) * 2);
    this.scene = new SceneView(canvas, this.zone, this.world);
    this.input.attach(ui);
    this.hud = new Hud(ui, this.input);
    this.hud.onMenu = (open) => { this.paused = open; if (open) this.buildMenu(); };
    this.load();
    this.capture();
    void this.loadDelivered();
    window.addEventListener('resize', () => this.scene.resize());
    document.addEventListener('visibilitychange', () => { this.last = 0; });
  }

  /** 納品ずみの モデルが あれば、仮モデルと 差しかえる（P0-3。無ければ 何も しない） */
  private async loadDelivered(): Promise<void> {
    const all = await loadManifest();
    // 小物（木・岩・草・たき火・看板）。そろってから 1 度で 置きかえる
    const geos: PropGeos = {};
    await Promise.all(all.filter((m) => m.kind === 'prop').map(async (m) => {
      try {
        geos[m.id] = await loadPropGeometry(m.path);
      } catch (e) {
        console.warn(`小物を 読めなかった: ${m.path}`, e);
      }
    }));
    if (Object.keys(geos).length) this.scene.setProps(geos);
    let humans = false;
    for (const m of all) {
      const monster = m.kind === 'monster' && !!SPECIES[m.id];
      if (!monster && m.kind !== 'character') continue;
      try {
        const mdl = await loadModel(m.path);
        ModelView.registerModel(m.id, mdl.root, mdl.height, mdl.hover);
        if (monster) this.scene.dropViews(m.id);
        else humans = true;
      } catch (e) {
        console.warn(`モデルを 読めなかった: ${m.path}`, e);
      }
    }
    if (humans) this.scene.refreshHumans();
  }

  private makeWorld(): World {
    return new World({ seed: this.seed, ground: this.zone.ground, player: PLAYER_PARTY, playerCtrl: 'player', field: this.zone.field });
  }

  start(): void {
    this.paused = false;
    this.sfx.unlock();
    requestAnimationFrame((t) => this.loop(t));
  }

  private load(): void {
    let s: Partial<Saved> = {};
    try { s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? '{}') as Partial<Saved>; } catch { /* こわれていたら 既定に もどす */ }
    this.scene.opts.quality = s.quality ?? 'auto';
    this.scene.opts.grass = s.grass ?? 46;
    this.scene.opts.camAssist = s.camAssist ?? true;
    this.hud.opts.perf = s.perf ?? true;
    this.hud.opts.swapHint = s.swapHint ?? true;
    this.sfx.enabled = s.sound ?? true;
    this.scene.resize();
  }

  private save(): void {
    const s: Saved = {
      quality: this.scene.opts.quality, grass: this.scene.opts.grass, camAssist: this.scene.opts.camAssist,
      perf: this.hud.opts.perf, swapHint: this.hud.opts.swapHint, sound: this.sfx.enabled,
    };
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch { /* 保存できなくても 遊べる */ }
  }

  private buildMenu(): void {
    this.hud.setMenu((p) => {
      const h = document.createElement('h2'); h.textContent = 'メニュー（パイロット）'; p.appendChild(h);
      const row = <T>(label: string, items: [string, T][], get: () => T, set: (v: T) => void): void => {
        const r = document.createElement('div'); r.className = 'row';
        const s = document.createElement('span'); s.textContent = label; r.appendChild(s);
        const btns: HTMLButtonElement[] = [];
        items.forEach(([name, v]) => {
          const b = document.createElement('button'); b.textContent = name;
          b.classList.toggle('on', get() === v);
          b.onclick = () => { set(v); btns.forEach((o, i) => o.classList.toggle('on', items[i][1] === v)); this.save(); this.sfx.ready(); };
          btns.push(b); r.appendChild(b);
        });
        p.appendChild(r);
      };
      row('解像度', [['自動', 'auto'], ['高', 'high'], ['中', 'mid'], ['低', 'low']] as const as [string, Saved['quality']][], () => this.scene.opts.quality, (v) => { this.scene.opts.quality = v; this.scene.scale = 1; this.scene.resize(); });
      row('草の 見える 距離', [['なし', 0], ['近く', 30], ['ふつう', 46], ['遠く', 80]], () => this.scene.opts.grass, (v) => { this.scene.opts.grass = v; });
      row('カメラの 補助', [['あり', true], ['なし', false]], () => this.scene.opts.camAssist, (v) => { this.scene.opts.camAssist = v; });
      row('交代の ヒント', [['あり', true], ['なし', false]], () => this.hud.opts.swapHint, (v) => { this.hud.opts.swapHint = v; });
      row('性能の 表示', [['あり', true], ['なし', false]], () => this.hud.opts.perf, (v) => { this.hud.opts.perf = v; });
      row('音', [['あり', true], ['なし', false]], () => this.sfx.enabled, (v) => { this.sfx.enabled = v; });
      const r = document.createElement('div'); r.className = 'row';
      const back = document.createElement('button'); back.textContent = 'つづける'; back.classList.add('on'); back.onclick = () => this.hud.toggleMenu(false);
      const reset = document.createElement('button'); reset.textContent = 'はじめから'; reset.onclick = () => { this.restart(); this.hud.toggleMenu(false); };
      const gal = document.createElement('button'); gal.textContent = 'モデルの 一覧'; gal.onclick = () => { location.href = 'gallery.html'; };
      r.append(back, reset, gal); p.appendChild(r);
      const note = document.createElement('div'); note.className = 'note';
      note.textContent = [
        'そうさ（タッチ）：左で 移動、右を なぞると カメラ。▼ で 狙いを 切りかえ（相手の 名前を タップでも 選べる）。',
        'そうさ（キー）：WASD 移動 ／ J こうげき ／ K かいひ ／ U I O P わざ ／ Q E 交代 ／ F いけ・もどれ ／ Tab 狙い ／ Esc メニュー。',
        'ゲームパッド：左スティック 移動、右スティック カメラ、□ こうげき、× かいひ、△ ○ R1 R2 わざ、L1 L2 交代。',
        `シード ${this.seed} ／ 版 ${__BUILD__}`,
      ].join('\n');
      p.appendChild(note);
    });
  }

  restart(): void {
    this.world = this.makeWorld();
    this.targetId = -1;
    this.capture();
  }

  private capture(): void {
    const w = this.world, p = this.prev;
    for (const a of w.actors) { p[a.id * 2] = a.x; p[a.id * 2 + 1] = a.z; }
    if (w.trainer) { const i = w.actors.length * 2; p[i] = w.trainer.x; p[i + 1] = w.trainer.z; }
  }

  private candidates(act: Actor): Actor[] {
    const w = this.world;
    const out: Actor[] = [];
    for (const a of w.actors) {
      if (!w.alive(a) || !w.hostile(act, a)) continue;
      const d = Math.hypot(a.x - act.x, a.z - act.z);
      if (w.isEngaged(a) ? d < 38 : w.manual && d < 16) out.push(a);
    }
    return out.sort((p, q) => Math.hypot(p.x - act.x, p.z - act.z) - Math.hypot(q.x - act.x, q.z - act.z));
  }

  private updateTarget(cycle: boolean): void {
    const w = this.world, act = w.playerActive();
    if (!act || w.mode !== 'battle') { this.targetId = -1; return; }
    const c = this.candidates(act);
    if (this.hud.pickedTarget >= 0) {
      const a = w.actors[this.hud.pickedTarget];
      this.hud.pickedTarget = -1;
      if (a && w.alive(a) && w.hostile(act, a)) { this.targetId = a.id; return; }
    }
    const i = c.findIndex((a) => a.id === this.targetId);
    if (cycle && c.length > 0) { this.targetId = c[(i + 1) % c.length].id; return; }
    if (i < 0) this.targetId = c.length > 0 ? c[0].id : -1;
  }

  private stepOnce(): void {
    const w = this.world, inp = this.input, f = this.frame;
    const b = this.scene.basis();
    f.mx = b.rx * inp.stickX + b.fx * inp.stickY;
    f.mz = b.rz * inp.stickX + b.fz * inp.stickY;
    f.buttons = inp.buttons;
    f.target = this.targetId;
    this.capture();
    w.step(f);
    const ev = w.events;
    if (ev.length === 0) return;
    this.scene.onEvents(w, ev);
    this.hud.onEvents(w, this.scene, ev);
    for (const e of ev) {
      switch (e.t) {
        case 'attack': if (Math.abs(w.actors[e.id].x - this.scene.camera.position.x) < 40) this.sfx.swing(); break;
        case 'hit': if (w.actors[e.to].side === 0) this.sfx.hurt(); else this.sfx.hit(e.eff, e.crit); break;
        case 'dodge': if (w.actors[e.id].side === 0) this.sfx.dodge(e.just); break;
        case 'swap': if (e.side === 0) { if (e.just) this.sfx.justSwap(); else if (e.misread) this.sfx.misread(); else this.sfx.swap(); } break;
        case 'break': this.sfx.breakPoise(); break;
        case 'faint': this.sfx.faint(); break;
        case 'engage': case 'npcBattle': this.sfx.engage(); break;
        case 'npcWin': this.sfx.win(); break;
        case 'rest': this.sfx.rest(); break;
        default: break;
      }
    }
  }

  private loop(ts: number): void {
    requestAnimationFrame((t) => this.loop(t));
    const rawMs = this.last ? ts - this.last : 16.7;
    this.last = ts;
    const dt = Math.min(rawMs / 1000, 0.1);
    this.fps += (1000 / Math.max(rawMs, 1) - this.fps) * 0.08;
    if (rawMs > this.worst) this.worst = rawMs;
    if ((this.worstT += dt) > 3) { this.worstT = 0; this.worst = rawMs; }

    const inp = this.input;
    inp.poll();
    if (inp.pausePressed) { inp.pausePressed = false; this.hud.toggleMenu(); }
    this.scene.rotate(inp.camDX, inp.camDY);
    inp.camDX = 0; inp.camDY = 0;
    const cycle = inp.lockPressed;
    inp.lockPressed = false;

    if (!this.paused) {
      this.updateTarget(cycle);
      this.acc += dt;
      const t0 = performance.now();
      let n = 0;
      while (this.acc >= STEP) {
        if (n++ >= 4) { this.dropped += Math.floor(this.acc / STEP); this.acc = 0; break; }
        this.stepOnce();
        this.acc -= STEP;
      }
      this.simMs += (performance.now() - t0 - this.simMs) * 0.1;
      this.scene.adapt(rawMs, dt);
    }
    const alpha = this.paused ? 1 : this.acc / STEP;
    this.scene.render(this.world, this.prev, alpha, this.paused ? 0 : dt, this.targetId);
    this.hud.update(this.world, this.scene, this.targetId, dt, () => {
      const s = this.scene.stats();
      return `${this.fps.toFixed(0)} fps  ${s.ms.toFixed(1)} ms  最大 ${this.worst.toFixed(0)} ms\n描画 ${s.calls} 回  ${(s.tris / 1000).toFixed(0)}k 三角形\n解像度 ×${s.scale.toFixed(2)}  計算 ${this.simMs.toFixed(2)} ms  落ち ${this.dropped}`;
    });
  }
}
