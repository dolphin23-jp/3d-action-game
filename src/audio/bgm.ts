/**
 * 曲（DESIGN §10）。前作（Samplegame）の 曲を 引き継いで 使う。
 * 前奏の あと、決まった 区間（loopStart〜loopEnd）を つぎ目なく くり返す。切りかえは 短く 重ねて つなぐ。
 * 探索曲は再生位置を記憶し、戦闘から戻ったときにシームレスに続きから再開する。
 */
interface Track { buffer: AudioBuffer; loopStart: number; loopEnd: number }

const BASE = import.meta.env.BASE_URL;
const BATTLE_PREFIX = /(battle|boss|ending|title)$/;

export class Bgm {
  enabled = true;
  volume = 0.42;
  private ctx: AudioContext | null = null;
  private cache = new Map<string, Promise<Track | null>>();
  private resumeOffsets = new Map<string, number>();
  private cur: { id: string; src: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode; startedAt: number; offset: number; track: Track } | null = null;
  private want = '';
  private ducked = false;
  private intensity = 0;

  attach(ctx: AudioContext | null): void {
    this.ctx = ctx;
    if (this.want) {
      const w = this.want;
      this.want = '';
      this.play(w);
    }
  }

  private load(id: string): Promise<Track | null> {
    let p = this.cache.get(id);
    if (!p) {
      const ctx = this.ctx!;
      p = (async () => {
        try {
          const [meta, data] = await Promise.all([
            fetch(`${BASE}audio/bgm/${id}.json`).then((r) => r.json() as Promise<{ loopStart: number; loopEnd: number }>),
            fetch(`${BASE}audio/bgm/${id}.m4a`).then((r) => r.arrayBuffer()),
          ]);
          const buffer = await ctx.decodeAudioData(data);
          return { buffer, loopStart: meta.loopStart, loopEnd: Math.min(meta.loopEnd, buffer.duration) };
        } catch (e) {
          console.warn(`曲を 読めなかった: ${id}`, e);
          return null;
        }
      })();
      this.cache.set(id, p);
    }
    return p;
  }

  private saveOffset(cur: NonNullable<Bgm['cur']>, now: number): void {
    if (BATTLE_PREFIX.test(cur.id)) return;
    const tr = cur.track;
    let pos = cur.offset + Math.max(0, now - cur.startedAt);
    const loopLen = Math.max(0.1, tr.loopEnd - tr.loopStart);
    if (pos >= tr.loopEnd) {
      pos = tr.loopStart + ((pos - tr.loopStart) % loopLen);
    }
    this.resumeOffsets.set(cur.id, pos);
  }

  /** 曲を 切りかえる（同じ 曲なら そのまま）。'' で 止める */
  play(id: string): void {
    if (this.want === id) return;
    this.want = id;
    const ctx = this.ctx;
    if (!ctx) return;
    const old = this.cur;
    if (old) {
      const t = ctx.currentTime;
      this.saveOffset(old, t);
      old.gain.gain.cancelScheduledValues(t);
      old.gain.gain.setValueAtTime(old.gain.gain.value, t);
      old.gain.gain.linearRampToValueAtTime(0, t + 0.7);
      old.src.stop(t + 0.75);
      this.cur = null;
    }
    if (!id || !this.enabled) return;
    void this.load(id).then((tr) => {
      if (!tr || this.want !== id || !this.enabled || this.cur) return;
      const src = ctx.createBufferSource(), gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = this.ducked ? 900 : 18000;
      filter.Q.value = 0.7;
      src.buffer = tr.buffer; src.loop = true; src.loopStart = tr.loopStart; src.loopEnd = tr.loopEnd;
      src.playbackRate.value = BATTLE_PREFIX.test(id) ? 1 + this.intensity * 0.045 : 1;
      const t = ctx.currentTime;
      const saved = !BATTLE_PREFIX.test(id) ? (this.resumeOffsets.get(id) ?? 0) : 0;
      const offset = Math.max(0, Math.min(Math.max(0, tr.loopEnd - 0.1), saved));
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(this.ducked ? this.volume * 0.48 : this.volume, t + 0.6);
      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start(t, offset);
      this.cur = { id, src, filter, gain, startedAt: t, offset, track: tr };
    });
  }

  /** メニュー・会話・ファンファーレ中の滑らかなローパスダッキング */
  setDucked(on: boolean): void {
    if (this.ducked === on) return;
    this.ducked = on;
    if (!this.cur || !this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const fParam = this.cur.filter.frequency;
    const gParam = this.cur.gain.gain;
    fParam.cancelScheduledValues(t);
    fParam.setValueAtTime(fParam.value, t);
    fParam.linearRampToValueAtTime(on ? 900 : 18000, t + 0.18);
    gParam.cancelScheduledValues(t);
    gParam.setValueAtTime(gParam.value, t);
    gParam.linearRampToValueAtTime(on ? this.volume * 0.48 : this.volume, t + 0.18);
  }

  /** 戦闘の緊張度（0〜1）に応じた再生テンポ変化（1.0 → 1.045） */
  setIntensity(level: number): void {
    const next = Math.max(0, Math.min(1, level));
    if (Math.abs(next - this.intensity) < 0.02) return;
    this.intensity = next;
    if (!this.cur || !this.ctx) return;
    const rate = BATTLE_PREFIX.test(this.cur.id) ? 1 + next * 0.045 : 1;
    this.cur.src.playbackRate.setTargetAtTime(rate, this.ctx.currentTime, 0.25);
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v)) * 0.45;
    if (this.cur && this.ctx && this.enabled) {
      const t = this.ctx.currentTime;
      this.cur.gain.gain.cancelScheduledValues(t);
      this.cur.gain.gain.setValueAtTime(this.cur.gain.gain.value, t);
      this.cur.gain.gain.linearRampToValueAtTime(this.ducked ? this.volume * 0.48 : this.volume, t + 0.12);
    }
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    const w = this.want;
    this.want = '';
    if (on) this.play(w);
    else { this.play(''); this.want = w; }
  }
}
