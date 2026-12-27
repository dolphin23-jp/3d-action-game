/**
 * 効果音（3D 空間パンニング・294 種固有鳴き声合成・属性別サウンド・新ギミック音対応）。
 * Web Audio API で即座に合成。iOS では最初のタップのあと unlock() を呼ぶ。
 */
import type { TypeId } from '../sim/types';

export interface SpatialHint {
  /** 左右パン（-1 左 〜 0 中央 〜 +1 右） */
  pan: number;
  /** カメラからの距離（m） */
  dist: number;
}

/** 種族 ID から決定論的 32bit ハッシュを作る（294 種固有鳴き声用） */
export function speciesCrySignature(speciesId: string): {
  baseHz: number;
  endHz: number;
  midHz: number;
  dur: number;
  wave: OscillatorType;
  vibHz: number;
  vibDepth: number;
  gap: number;
} {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < speciesId.length; i++) {
    h ^= speciesId.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const u1 = (h & 0xff) / 255;
  const u2 = ((h >>> 8) & 0xff) / 255;
  const u3 = ((h >>> 16) & 0xff) / 255;
  const u4 = ((h >>> 24) & 0xff) / 255;
  const waves: OscillatorType[] = ['triangle', 'sine', 'sawtooth', 'square'];
  const baseHz = 180 + u1 * 620;
  const midHz = baseHz * (0.7 + u2 * 0.9);
  const endHz = baseHz * (0.55 + u3 * 1.15);
  return {
    baseHz,
    midHz,
    endHz,
    dur: 0.14 + u4 * 0.18,
    wave: waves[(h >>> 4) % (u1 < 0.15 ? 4 : 3)],
    vibHz: 5 + u2 * 18,
    vibDepth: 8 + u3 * 28,
    gap: 0.04 + u4 * 0.06,
  };
}

export class Sfx {
  enabled = true;
  volume = 1;
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  private ambNoise: AudioBuffer | null = null;
  private ambSrc: AudioBufferSourceNode | null = null;
  private ambFilter: BiquadFilterNode | null = null;
  private ambGain: GainNode | null = null;
  private ambBiome = 'meadow';
  private lastStepT = -1;

  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume();
      this.syncAmbience();
      return;
    }
    const AC = typeof window !== 'undefined'
      ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
      : undefined;
    if (!AC) return;
    this.ctx = new AC();
    const n = Math.floor(this.ctx.sampleRate * 0.4);
    this.noise = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;

    // 環境音ループ用バッファ（2 秒の滑らかなノイズ）
    const an = Math.floor(this.ctx.sampleRate * 2.0);
    this.ambNoise = this.ctx.createBuffer(1, an, this.ctx.sampleRate);
    const ad = this.ambNoise.getChannelData(0);
    let last = 0;
    for (let i = 0; i < an; i++) {
      last = (last + (Math.random() * 2 - 1) * 0.14) * 0.94;
      ad[i] = Math.max(-1, Math.min(1, last * 2.4));
    }
    this.setAmbience(this.ambBiome);
  }

  /** 曲と 同じ 出口を 使う */
  context(): AudioContext | null { return this.ctx; }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    this.syncAmbience();
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.syncAmbience();
  }

  /** バイオーム別の微かな環境音ベッド（風・波・火山鳴動など） */
  setAmbience(biome: string): void {
    this.ambBiome = biome || 'meadow';
    const c = this.ctx;
    if (!c || !this.ambNoise) return;
    if (!this.ambSrc || !this.ambFilter || !this.ambGain) {
      const src = c.createBufferSource();
      src.buffer = this.ambNoise;
      src.loop = true;
      const filt = c.createBiquadFilter();
      const gain = c.createGain();
      gain.gain.setValueAtTime(0, c.currentTime);
      src.connect(filt).connect(gain).connect(c.destination);
      src.start(c.currentTime);
      this.ambSrc = src;
      this.ambFilter = filt;
      this.ambGain = gain;
    }
    const f = this.ambFilter;
    const t = c.currentTime;
    if (this.ambBiome === 'volcano') {
      f.type = 'lowpass'; f.frequency.setTargetAtTime(130, t, 0.25); f.Q.setTargetAtTime(1.1, t, 0.25);
    } else if (this.ambBiome === 'harbor' || this.ambBiome === 'sea_cave') {
      f.type = 'lowpass'; f.frequency.setTargetAtTime(380, t, 0.25); f.Q.setTargetAtTime(0.7, t, 0.25);
    } else if (this.ambBiome === 'snow' || this.ambBiome === 'canyon') {
      f.type = 'bandpass'; f.frequency.setTargetAtTime(860, t, 0.25); f.Q.setTargetAtTime(1.0, t, 0.25);
    } else if (this.ambBiome === 'sanctum' || this.ambBiome === 'ruins' || this.ambBiome === 'mist') {
      f.type = 'bandpass'; f.frequency.setTargetAtTime(680, t, 0.25); f.Q.setTargetAtTime(1.2, t, 0.25);
    } else {
      f.type = 'bandpass'; f.frequency.setTargetAtTime(520, t, 0.25); f.Q.setTargetAtTime(0.8, t, 0.25);
    }
    this.syncAmbience();
  }

  private syncAmbience(): void {
    const c = this.ctx, g = this.ambGain;
    if (!c || !g) return;
    const want = this.enabled && this.volume > 0.001 ? 0.026 * this.volume : 0;
    g.gain.cancelScheduledValues(c.currentTime);
    g.gain.setTargetAtTime(want, c.currentTime, 0.2);
  }

  private connectDest(node: AudioNode, spatial?: SpatialHint): number {
    const c = this.ctx!;
    if (!spatial) {
      node.connect(c.destination);
      return 1;
    }
    const distAtt = Math.max(0.15, Math.min(1, 1 - Math.max(0, spatial.dist - 4) / 38));
    if (typeof c.createStereoPanner === 'function') {
      const p = c.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, spatial.pan));
      node.connect(p).connect(c.destination);
    } else {
      node.connect(c.destination);
    }
    return distAtt;
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0, spatial?: SpatialHint): void {
    const c = this.ctx;
    const baseGain = vol * this.volume;
    if (!c || !this.enabled || baseGain <= 0.001 || c.state !== 'running') return;
    const t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    const att = this.connectDest(g, spatial);
    const gain = baseGain * att;
    o.type = type;
    o.frequency.setValueAtTime(Math.max(20, f0), t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    o.start(t); o.stop(t + dur + 0.02);
  }

  private burst(dur: number, vol: number, freq: number, delay = 0, spatial?: SpatialHint): void {
    const c = this.ctx;
    const baseGain = vol * this.volume;
    if (!c || !this.enabled || baseGain <= 0.001 || !this.noise || c.state !== 'running') return;
    const t = c.currentTime + delay;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    const att = this.connectDest(g, spatial);
    const gain = baseGain * att;
    s.buffer = this.noise;
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g);
    s.start(t); s.stop(t + dur + 0.02);
  }

  /** 重量感のある接地足音（>= 0.16s のクールダウン付き） */
  step(heavy: number, spatial?: SpatialHint, surface?: 'grass' | 'stone' | 'sand' | 'snow' | 'water' | 'rock'): void {
    const c = this.ctx;
    if (!c || !this.enabled || c.state !== 'running') return;
    const now = c.currentTime;
    if (this.lastStepT >= 0 && now - this.lastStepT < 0.16) return;
    this.lastStepT = now;
    const h = Math.max(0.2, Math.min(1, heavy));
    if (surface === 'water') {
      this.tone('sine', 180, 90, 0.12, 0.08 * h, 0, spatial);
      this.burst(0.11, 0.09 * h, 980, 0, spatial);
    } else if (surface === 'snow') {
      this.burst(0.12, 0.085 * h, 1800, 0, spatial);
    } else if (surface === 'sand') {
      this.burst(0.11, 0.075 * h, 680, 0, spatial);
    } else if (surface === 'stone' || surface === 'rock') {
      this.tone('triangle', 145 - h * 25, 58, 0.06, 0.11 * h, 0, spatial);
      this.burst(0.05, 0.06 * h, 1400, 0, spatial);
    } else {
      this.tone('sine', 88 - h * 18, 34, 0.11 + h * 0.05, 0.11 * h, 0, spatial);
      this.burst(0.08 + h * 0.04, 0.07 * h, 420, 0, spatial);
    }
  }

  /** 溜め・大技の属性チャージ音 */
  charge(type?: TypeId, spatial?: SpatialHint): void {
    const base = type === 'ice' || type === 'electric' || type === 'fairy' ? 420
      : type === 'ground' || type === 'rock' || type === 'dark' ? 160
      : type === 'dragon' || type === 'fire' ? 220 : 280;
    this.tone('sine', base, base * 2.1, 0.24, 0.09, 0, spatial);
    this.burst(0.2, 0.07, base * 3.2, 0, spatial);
  }

  /** 体格・属性・種族 ID（294 種固有波形）に応じた鳴き声・咆哮 */
  cry(size: 'S' | 'M' | 'L' | 'XL', type?: TypeId, boss = false, speciesId?: string, spatial?: SpatialHint): void {
    const shift = type === 'ghost' || type === 'dark' ? 0.84 : type === 'fairy' || type === 'electric' ? 1.18 : type === 'ice' ? 1.08 : 1;
    if (speciesId) {
      const sig = speciesCrySignature(speciesId);
      const sizeScale = boss ? 0.56 : size === 'XL' ? 0.62 : size === 'L' ? 0.8 : size === 'S' ? 1.32 : 1.0;
      const f0 = sig.baseHz * sizeScale * shift;
      const fm = sig.midHz * sizeScale * shift;
      const f1 = sig.endHz * sizeScale * shift;
      const c = this.ctx;
      if (c && this.enabled && this.volume > 0.001 && c.state === 'running') {
        const playVib = (typeOsc: OscillatorType, fa: number, fb: number, dur: number, vol: number, delay: number): void => {
          const t = c.currentTime + delay;
          const o = c.createOscillator(), g = c.createGain();
          const lfo = c.createOscillator(), lg = c.createGain();
          const att = this.connectDest(g, spatial);
          o.type = typeOsc;
          o.frequency.setValueAtTime(Math.max(20, fa), t);
          o.frequency.exponentialRampToValueAtTime(Math.max(20, fb), t + dur);
          lfo.frequency.setValueAtTime(sig.vibHz, t);
          lg.gain.setValueAtTime(sig.vibDepth * sizeScale, t);
          lfo.connect(lg).connect(o.frequency);
          g.gain.setValueAtTime(vol * this.volume * att, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + dur);
          o.connect(g);
          lfo.start(t); o.start(t);
          lfo.stop(t + dur + 0.02); o.stop(t + dur + 0.02);
        };
        playVib(sig.wave, f0, fm, sig.dur * 0.6, boss ? 0.18 : 0.11, 0);
        playVib('triangle', fm, f1, sig.dur * 0.8, boss ? 0.14 : 0.09, sig.gap);
      }
      if (boss) this.burst(0.32, 0.2, 220, 0.02, spatial);
      return;
    }
    if (boss || size === 'XL') {
      this.tone('sawtooth', 135 * shift, 58 * shift, 0.42, boss ? 0.2 : 0.16, 0, spatial);
      this.tone('triangle', 202 * shift, 86 * shift, 0.36, 0.11, 0.04, spatial);
      if (boss) this.burst(0.32, 0.22, 240, 0.02, spatial);
    } else if (size === 'L') {
      this.tone('sawtooth', 210 * shift, 130 * shift, 0.28, 0.13, 0, spatial);
      this.tone('triangle', 310 * shift, 180 * shift, 0.22, 0.08, 0.03, spatial);
    } else if (size === 'S') {
      this.tone('triangle', 620 * shift, 920 * shift, 0.14, 0.1, 0, spatial);
      this.tone('sine', 840 * shift, 1080 * shift, 0.12, 0.07, 0.06, spatial);
    } else {
      this.tone('triangle', 360 * shift, 540 * shift, 0.18, 0.11, 0, spatial);
      this.tone('sine', 480 * shift, 410 * shift, 0.14, 0.07, 0.07, spatial);
    }
  }

  /** キャンプふれあい（なでる・おやつ）の温かな音 */
  pet(): void {
    this.tone('sine', 523, 659, 0.14, 0.13);
    this.tone('triangle', 659, 880, 0.16, 0.12, 0.08);
    this.tone('sine', 880, 1046, 0.18, 0.11, 0.16);
  }

  /** ライドリング通過の爽快なチャイム */
  ring(combo = 1): void {
    const base = 523 * Math.pow(1.06, Math.min(combo, 10));
    this.tone('triangle', base, base * 1.5, 0.16, 0.16);
    this.tone('sine', base * 1.5, base * 2, 0.18, 0.13, 0.06);
  }

  /** ジャストガード / 防御音 */
  guard(just = false): void {
    if (just) {
      this.tone('triangle', 988, 1760, 0.18, 0.2);
      this.tone('sine', 1319, 2093, 0.22, 0.16, 0.04);
      this.burst(0.14, 0.24, 2800);
    } else {
      this.tone('triangle', 420, 260, 0.12, 0.14);
      this.burst(0.08, 0.16, 1200);
    }
  }

  /** 星晶リンク（3体連携クロスバースト）発動音 */
  linkBurst(): void {
    [523, 659, 784, 1046, 1319, 1568].forEach((f, i) => {
      this.tone('triangle', f * 0.85, f * 1.15, 0.28, 0.16, i * 0.05);
    });
    this.burst(0.45, 0.42, 480, 0.14);
    this.tone('sawtooth', 160, 48, 0.5, 0.2, 0.16);
  }

  /** ヌシ部位破壊音 */
  partBreak(): void {
    this.burst(0.32, 0.44, 650);
    this.tone('sawtooth', 260, 52, 0.36, 0.22);
    this.tone('triangle', 880, 1760, 0.24, 0.16, 0.06);
  }

  /** フィールドギミック解除音 */
  gimmickOpen(): void {
    [440, 554, 659, 880, 1108].forEach((f, i) => this.tone('sine', f, f * 1.05, 0.22, 0.14, i * 0.07));
  }

  /** フォトモードのシャッター音 */
  shutter(): void {
    this.burst(0.05, 0.32, 3200, 0);
    this.burst(0.06, 0.24, 2000, 0.06);
  }

  swing(type?: TypeId, spatial?: SpatialHint): void {
    if (!type || type === 'normal' || type === 'fighting') { this.burst(0.09, 0.12, 1800, 0, spatial); return; }
    switch (type) {
      case 'fire': this.burst(0.14, 0.16, 700, 0, spatial); this.tone('sawtooth', 260, 120, 0.12, 0.07, 0, spatial); break;
      case 'water': this.burst(0.12, 0.13, 1400, 0, spatial); this.tone('sine', 420, 780, 0.1, 0.07, 0, spatial); break;
      case 'electric': this.tone('square', 1350, 480, 0.08, 0.08, 0, spatial); this.burst(0.07, 0.1, 3200, 0, spatial); break;
      case 'ice': this.tone('triangle', 1760, 2400, 0.1, 0.08, 0, spatial); this.burst(0.08, 0.1, 3600, 0, spatial); break;
      case 'steel': this.tone('triangle', 1100, 1900, 0.1, 0.09, 0, spatial); this.burst(0.06, 0.11, 2800, 0, spatial); break;
      case 'psychic': case 'fairy': this.tone('sine', 660, 1320, 0.14, 0.08, 0, spatial); break;
      case 'ghost': case 'dark': this.tone('sawtooth', 320, 150, 0.15, 0.08, 0, spatial); break;
      case 'dragon': this.tone('sawtooth', 190, 420, 0.16, 0.09, 0, spatial); this.burst(0.12, 0.12, 950, 0, spatial); break;
      default: this.burst(0.1, 0.12, 1600, 0, spatial); break;
    }
  }

  hit(eff: number, crit: boolean, type?: TypeId, spatial?: SpatialHint): void {
    const freq = type === 'ice' || type === 'steel' ? 2200
      : type === 'electric' ? 2600
      : type === 'ground' || type === 'rock' ? 320
      : eff > 1 ? 900 : eff < 1 ? 380 : 620;
    this.tone('sine', eff > 1 || crit ? 125 : 95, 36, 0.14, eff > 1 || crit ? 0.24 : 0.15, 0, spatial);
    this.burst(0.12, eff > 1 ? 0.42 : 0.28, freq, 0, spatial);
    this.tone('square', eff > 1 ? 330 : 190, 70, 0.11, 0.16, 0, spatial);
    if (type === 'ice' || type === 'fairy') this.tone('triangle', 1600, 2200, 0.09, 0.09, 0.01, spatial);
    else if (type === 'electric') this.tone('sawtooth', 1100, 380, 0.08, 0.1, 0.01, spatial);
    else if (type === 'fire') this.burst(0.16, 0.2, 520, 0.02, spatial);
    if (eff > 1) this.tone('triangle', 880, 1320, 0.12, 0.13, 0.03, spatial);
    if (crit) {
      this.tone('square', 1500, 2100, 0.09, 0.11, 0.02, spatial);
      this.tone('triangle', 2000, 2600, 0.09, 0.09, 0.04, spatial);
    }
  }

  enrage(): void {
    this.burst(0.4, 0.45, 220);
    this.tone('sawtooth', 180, 62, 0.48, 0.24);
    this.tone('square', 310, 140, 0.36, 0.14, 0.08);
  }

  jump(): void {
    this.tone('sine', 280, 880, 0.22, 0.14);
    this.burst(0.14, 0.12, 2200);
  }

  rideMount(mounted: boolean): void {
    if (mounted) {
      this.tone('triangle', 330, 523, 0.12, 0.12);
      this.tone('triangle', 523, 784, 0.14, 0.12, 0.07);
    } else {
      this.tone('triangle', 523, 330, 0.12, 0.1);
    }
  }

  rideGlide(): void {
    this.burst(0.22, 0.11, 1900);
    this.tone('sine', 420, 640, 0.18, 0.07);
  }

  rideSplash(): void {
    this.burst(0.18, 0.14, 1200);
    this.tone('sine', 340, 560, 0.12, 0.07);
  }

  switchOpen(): void {
    [523, 784, 1046, 1568].forEach((f, i) => this.tone('triangle', f, f, 0.18, 0.14, i * 0.08));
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
  questReady(): void {
    this.tone('triangle', 587, 587, 0.1, 0.14, 0);
    this.tone('triangle', 784, 784, 0.1, 0.14, 0.09);
    this.tone('triangle', 1046, 1175, 0.24, 0.16, 0.18);
  }
  vsIntro(): void {
    this.burst(0.28, 0.36, 300);
    this.tone('sawtooth', 160, 72, 0.32, 0.22);
    this.tone('triangle', 294, 440, 0.26, 0.15, 0.08);
    this.tone('triangle', 440, 587, 0.22, 0.13, 0.22);
  }
  badgeFanfare(): void {
    [523, 659, 784, 1046, 1319].forEach((f, i) => {
      this.tone('triangle', f, f, i === 4 ? 0.55 : 0.16, 0.16, i * 0.11);
      if (i >= 2) this.tone('sine', f * 0.5, f * 0.5, 0.22, 0.1, i * 0.11);
    });
  }
}
