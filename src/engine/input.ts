/**
 * 入力。タッチ（画面の スティックと ボタン）・キーボード・ゲームパッドを 1 つの 状態に まとめる（DESIGN §4.2）。
 * ここで できるのは「スティックの 向き」「押されている ボタン」「カメラを 回す 量」まで。
 * 世界の 向きへの 変換と、計算への 受け渡しは game 側が する。
 */
import { BTN } from '../sim/state';

const KEY_BTN: Record<string, number> = {
  KeyJ: BTN.ATTACK, KeyK: BTN.DODGE, Space: BTN.DODGE | BTN.JUMP,
  KeyU: BTN.M1, KeyI: BTN.M2, KeyO: BTN.M3, KeyP: BTN.M4,
  Digit1: BTN.M1, Digit2: BTN.M2, Digit3: BTN.M3, Digit4: BTN.M4,
  KeyC: BTN.DESCEND,
  KeyQ: BTN.SWAP1, KeyE: BTN.SWAP2, KeyF: BTN.STANCE, KeyR: BTN.BALL, KeyB: BTN.BALL,
  KeyL: BTN.LINK, KeyN: BTN.ASSIST,
};
const PAD_BTN: [number, number][] = [
  [2, BTN.ATTACK], [0, BTN.DODGE | BTN.JUMP], [3, BTN.M1], [1, BTN.M2], [5, BTN.M3], [7, BTN.M4],
  [4, BTN.SWAP1], [6, BTN.SWAP2], [8, BTN.STANCE], [10, BTN.BALL],
];

export class Input {
  /** スティック（-1〜1。y は 上が 正） */
  stickX = 0;
  stickY = 0;
  /** 押されている ボタン（sim の BTN） */
  buttons = 0;
  /** 前に 読んでからの カメラの 回し（ピクセル） */
  camDX = 0;
  camDY = 0;
  /** 1 度だけ 立つ しるし（読んだら 消す） */
  lockPressed = false;
  pausePressed = false;
  /** 話しかける・会話を 送る（Enter・T） */
  talkPressed = false;
  /** モンスターライド騎乗／下車（Shift） */
  ridePressed = false;
  /** ライドモンスター切替（V） */
  rideCyclePressed = false;
  /** クイック回復（H） */
  quickHealPressed = false;
  /** カプセル切替（X） */
  ballCyclePressed = false;
  /** しゃがみ・しのび足切替（Z / Ctrl） */
  crouchPressed = false;
  /** 戦闘中の作戦切替（G） */
  tacticPressed = false;
  /** フォトモード切替（Y） */
  photoPressed = false;
  /** さいごに 触った 手段（ボタンの 表示を 変える） */
  usingTouch = false;

  private keys = new Set<string>();
  private touchButtons = 0;
  private tStickX = 0;
  private tStickY = 0;
  private stickId = -1;
  private stickOX = 0;
  private stickOY = 0;
  private camId = -1;
  private camLX = 0;
  private camLY = 0;
  private padPrev = 0;
  private base!: HTMLElement;
  private knob!: HTMLElement;

  attach(root: HTMLElement): void {
    this.base = document.createElement('div'); this.base.className = 'stick-base';
    this.knob = document.createElement('div'); this.knob.className = 'stick-knob';
    root.append(this.base, this.knob);

    root.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('.btn, .menu, .tag-e, .dlg, .fade')) return;
      if (e.pointerType === 'touch') this.usingTouch = true;
      const left = e.clientX < window.innerWidth * 0.42;
      if (left && this.stickId < 0 && e.pointerType !== 'mouse') {
        this.stickId = e.pointerId; this.stickOX = e.clientX; this.stickOY = e.clientY;
        this.base.style.display = this.knob.style.display = 'block';
        this.base.style.left = this.knob.style.left = `${e.clientX}px`;
        this.base.style.top = this.knob.style.top = `${e.clientY}px`;
      } else if (this.camId < 0) {
        this.camId = e.pointerId; this.camLX = e.clientX; this.camLY = e.clientY;
      }
      root.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    root.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.stickId) {
        const R = 60;
        let dx = e.clientX - this.stickOX, dy = e.clientY - this.stickOY;
        const l = Math.hypot(dx, dy);
        if (l > R) { dx = (dx / l) * R; dy = (dy / l) * R; }
        this.tStickX = dx / R; this.tStickY = -dy / R;
        this.knob.style.left = `${this.stickOX + dx}px`; this.knob.style.top = `${this.stickOY + dy}px`;
      } else if (e.pointerId === this.camId) {
        this.camDX += e.clientX - this.camLX; this.camDY += e.clientY - this.camLY;
        this.camLX = e.clientX; this.camLY = e.clientY;
      }
    });
    const up = (e: PointerEvent): void => {
      if (e.pointerId === this.stickId) {
        this.stickId = -1; this.tStickX = 0; this.tStickY = 0;
        this.base.style.display = this.knob.style.display = 'none';
      } else if (e.pointerId === this.camId) this.camId = -1;
    };
    root.addEventListener('pointerup', up);
    root.addEventListener('pointercancel', up);
    // 長押しの メニューや 拡大を 止める（入力欄内の文字選択は許可する）
    for (const ev of ['contextmenu', 'gesturestart', 'gesturechange', 'dblclick', 'selectstart']) {
      document.addEventListener(ev, (e) => {
        if (ev === 'selectstart' || ev === 'contextmenu') {
          const tag = (e.target as HTMLElement | null)?.tagName;
          if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        }
        e.preventDefault();
      }, { passive: false });
    }
    document.addEventListener('touchmove', (e) => { if (!(e.target as HTMLElement).closest?.('.menu, #title')) e.preventDefault(); }, { passive: false });

    const isTextField = (el: EventTarget | null): boolean => {
      const tag = (el as HTMLElement | null)?.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    };

    window.addEventListener('keydown', (e) => {
      if (isTextField(e.target) || isTextField(document.activeElement)) {
        if (e.code === 'Escape') {
          (document.activeElement as HTMLElement | null)?.blur?.();
        }
        return;
      }
      if (e.repeat) return;
      this.keys.add(e.code);
      this.usingTouch = false;
      if (e.code === 'Tab') { this.lockPressed = true; e.preventDefault(); }
      if (e.code === 'Escape') this.pausePressed = true;
      if (e.code === 'Enter' || e.code === 'KeyT') this.talkPressed = true;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.key === 'Shift') this.ridePressed = true;
      if (e.code === 'KeyV') this.rideCyclePressed = true;
      if (e.code === 'KeyH') this.quickHealPressed = true;
      if (e.code === 'KeyX') this.ballCyclePressed = true;
      if (e.code === 'KeyZ' || e.code === 'ControlLeft' || e.code === 'ControlRight') this.crouchPressed = true;
      if (e.code === 'KeyG') this.tacticPressed = true;
      if (e.code === 'KeyY') this.photoPressed = true;
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.touchButtons = 0; });
  }

  /** 画面の ボタンを 入力に つなぐ。bit が 0 なら onTap だけ 呼ぶ */
  bindButton(el: HTMLElement, bit: number, onTap?: () => void): void {
    let id = -1;
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') this.usingTouch = true;
      id = e.pointerId;
      el.setPointerCapture(e.pointerId);
      el.classList.add('down');
      this.touchButtons |= bit;
      onTap?.();
      e.preventDefault(); e.stopPropagation();
    });
    const up = (e: PointerEvent): void => {
      if (e.pointerId !== id) return;
      id = -1;
      el.classList.remove('down');
      this.touchButtons &= ~bit;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  /** 1 フレームに 1 度 呼ぶ */
  poll(): void {
    let x = this.tStickX, y = this.tStickY, b = this.touchButtons;
    const k = this.keys;
    const kx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const ky = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    if (kx || ky) { const l = Math.hypot(kx, ky); x = kx / l; y = ky / l; }
    for (const code of k) b |= KEY_BTN[code] ?? 0;

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p || !p.connected) continue;
      const ax = p.axes[0] ?? 0, ay = p.axes[1] ?? 0;
      if (Math.hypot(ax, ay) > 0.18) { x = ax; y = -ay; }
      const rx = p.axes[2] ?? 0, ry = p.axes[3] ?? 0;
      if (Math.abs(rx) > 0.15) this.camDX += rx * 9;
      if (Math.abs(ry) > 0.15) this.camDY += ry * 6;
      let bits = 0;
      for (const [i, bit] of PAD_BTN) if (p.buttons[i]?.pressed) { b |= bit; bits |= 1 << i; }
      if (p.buttons[11]?.pressed) bits |= 1 << 11;
      if (p.buttons[9]?.pressed) bits |= 1 << 9;
      const pressed = bits & ~this.padPrev;
      if (pressed & (1 << 11)) this.lockPressed = true;
      if (pressed & (1 << 9)) this.pausePressed = true;
      this.padPrev = bits;
      break;
    }
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    this.stickX = x; this.stickY = y; this.buttons = b;
  }
}
