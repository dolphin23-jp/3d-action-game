/**
 * 曲（DESIGN §10）。前作（Samplegame）の 曲を 引き継いで 使う。
 * 前奏の あと、決まった 区間（loopStart〜loopEnd）を つぎ目なく くり返す。切りかえは 短く 重ねて つなぐ。
 * 曲は 使う ときに 読みこむ（1 曲 約 1MB）。読めなくても、音なしで 遊べる。
 */
interface Track { buffer: AudioBuffer; loopStart: number; loopEnd: number }

const BASE = import.meta.env.BASE_URL;

export class Bgm {
  enabled = true;
  volume = 0.42;
  private ctx: AudioContext | null = null;
  private cache = new Map<string, Promise<Track | null>>();
  private cur: { id: string; src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private want = '';

  attach(ctx: AudioContext | null): void { this.ctx = ctx; if (this.want) { const w = this.want; this.want = ''; this.play(w); } }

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

  /** 曲を 切りかえる（同じ 曲なら そのまま）。'' で 止める */
  play(id: string): void {
    if (this.want === id) return;
    this.want = id;
    const ctx = this.ctx;
    if (!ctx) return;
    const old = this.cur;
    if (old) {
      const t = ctx.currentTime;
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
      src.buffer = tr.buffer; src.loop = true; src.loopStart = tr.loopStart; src.loopEnd = tr.loopEnd;
      const t = ctx.currentTime;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(this.volume, t + 0.6);
      src.connect(gain).connect(ctx.destination);
      src.start(t);
      this.cur = { id, src, gain };
    });
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v)) * 0.45;
    if (this.cur && this.ctx && this.enabled) {
      const t = this.ctx.currentTime;
      this.cur.gain.gain.cancelScheduledValues(t);
      this.cur.gain.gain.setValueAtTime(this.cur.gain.gain.value, t);
      this.cur.gain.gain.linearRampToValueAtTime(this.volume, t + 0.12);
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
