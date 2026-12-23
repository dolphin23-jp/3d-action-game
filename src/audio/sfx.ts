/**
 * 効果音（P0 用の 仮）。音の ファイルは まだ 使わず、その場で 波形を つくって 鳴らす。
 * iOS では、さいしょの タップの あとで しか 鳴らせない（unlock を 呼ぶ）。
 */
export class Sfx {
  enabled = true;
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;

  unlock(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const n = this.ctx.sampleRate * 0.4;
    this.noise = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  }

  /** 曲と 同じ 出口を 使う */
  context(): AudioContext | null { return this.ctx; }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0): void {
    const c = this.ctx;
    if (!c || !this.enabled || c.state !== 'running') return;
    const t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(c.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }

  private burst(dur: number, vol: number, freq: number, delay = 0): void {
    const c = this.ctx;
    if (!c || !this.enabled || !this.noise || c.state !== 'running') return;
    const t = c.currentTime + delay;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise;
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(c.destination);
    s.start(t); s.stop(t + dur + 0.02);
  }

  swing(): void { this.burst(0.09, 0.12, 1800); }
  hit(eff: number, crit: boolean): void {
    this.burst(0.12, eff > 1 ? 0.4 : 0.28, eff > 1 ? 900 : eff < 1 ? 380 : 620);
    this.tone('square', eff > 1 ? 330 : 190, 70, 0.11, 0.16);
    if (eff > 1) this.tone('triangle', 880, 1320, 0.12, 0.12, 0.03);
    if (crit) this.tone('square', 1500, 1900, 0.07, 0.09, 0.02);
  }
  hurt(): void { this.tone('sawtooth', 240, 90, 0.16, 0.16); this.burst(0.1, 0.22, 420); }
  dodge(just: boolean): void {
    this.burst(0.12, 0.14, 2600);
    if (just) { this.tone('triangle', 1200, 2000, 0.14, 0.14); }
  }
  swap(): void { this.tone('triangle', 520, 900, 0.1, 0.14); }
  justSwap(): void { for (let i = 0; i < 3; i++) this.tone('triangle', 780 * (1 + i * 0.26), 780 * (1.1 + i * 0.26), 0.16, 0.16, i * 0.06); }
  misread(): void { this.tone('square', 220, 150, 0.2, 0.1); }
  breakPoise(): void { this.burst(0.35, 0.45, 260); this.tone('sawtooth', 160, 40, 0.4, 0.22); this.tone('triangle', 1040, 1560, 0.2, 0.12, 0.05); }
  faint(): void { this.tone('triangle', 620, 110, 0.5, 0.18); }
  ready(): void { this.tone('sine', 1320, 1320, 0.05, 0.05); }
  engage(): void { this.tone('square', 392, 392, 0.07, 0.1); this.tone('square', 523, 523, 0.1, 0.1, 0.08); }
  win(): void { [523, 659, 784, 1046].forEach((f, i) => this.tone('triangle', f, f, 0.16, 0.15, i * 0.1)); }
  rest(): void { [659, 784, 988].forEach((f, i) => this.tone('sine', f, f, 0.22, 0.12, i * 0.12)); }
  levelUp(): void { this.tone('triangle', 523, 523, 0.1, 0.16); this.tone('triangle', 659, 659, 0.1, 0.16, 0.1); this.tone('triangle', 784, 784, 0.1, 0.16, 0.2); this.tone('triangle', 1047, 1047, 0.22, 0.18, 0.3); }
  ballThrow(): void { this.burst(0.16, 0.1, 2600); this.tone('sine', 700, 1200, 0.14, 0.06); }
  ballIn(): void { this.tone('sine', 1300, 400, 0.18, 0.14); this.burst(0.08, 0.1, 900, 0.05); }
  ballShake(): void { this.tone('square', 220, 180, 0.07, 0.07); this.tone('square', 260, 200, 0.07, 0.06, 0.12); }
  ballBreak(): void { this.burst(0.22, 0.18, 1400); this.tone('sawtooth', 500, 160, 0.2, 0.09); }
  caught(): void { this.tone('triangle', 659, 659, 0.12, 0.16); this.tone('triangle', 784, 784, 0.12, 0.16, 0.13); this.tone('triangle', 1047, 1047, 0.12, 0.16, 0.26); this.tone('triangle', 1319, 1319, 0.4, 0.18, 0.39); }
  evolve(): void { for (let i = 0; i < 6; i++) this.tone('sine', 440 * (1 + i * 0.25), 440 * (1.25 + i * 0.25), 0.16, 0.12, i * 0.11); this.tone('triangle', 1319, 1319, 0.6, 0.18, 0.7); }
  talk(): void { this.tone('square', 880, 880, 0.035, 0.035); }
  select(): void { this.tone('sine', 880, 1100, 0.06, 0.08); }
  buy(): void { this.tone('triangle', 988, 988, 0.07, 0.12); this.tone('triangle', 1319, 1319, 0.14, 0.12, 0.07); }
  deny(): void { this.tone('square', 200, 150, 0.12, 0.07); }
}
