/**
 * 会話の 窓。タイプライター表示（1 回目のタップで全文表示、2 回目で次のせりふへ）。
 * 開いている あいだ、計算は 止める（止めるのは game）。
 */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement, text = ''): HTMLElementTagNameMap[K] {
  const d = document.createElement(tag);
  d.className = cls;
  if (text) d.textContent = text;
  parent.appendChild(d);
  return d;
}

const CHARS_PER_SEC = 48;

export class Dialog {
  open = false;
  /** 送る たびに 呼ぶ（音を 鳴らす） */
  onStep: () => void = () => {};

  private box: HTMLDivElement;
  private pic: HTMLImageElement;
  private who: HTMLDivElement;
  private txt: HTMLDivElement;
  private opts: HTMLDivElement;
  private next: HTMLDivElement;
  private resolve: ((v: number) => void) | null = null;
  private lines: string[] = [];
  private choosing = false;
  private shownAt = 0;
  private fullText = '';
  private shownChars = 0;
  private typing = false;
  private lastCharSound = 0;
  private rafId = 0;
  private lastFrameT = 0;

  constructor(root: HTMLElement) {
    this.box = el('div', 'dlg', root);
    this.pic = el('img', '', this.box);
    this.pic.alt = '';
    const col = el('div', 'col', this.box);
    this.who = el('div', 'who', col);
    this.txt = el('div', 'txt', col);
    this.opts = el('div', 'opts', col);
    this.next = el('div', 'next', this.box, '▼');
    this.box.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (!(e.target as HTMLElement).closest('button')) this.advance();
    });
  }

  private stopTyping(): void {
    this.typing = false;
    if (this.rafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  private startLine(line: string, allowNextArrow: boolean): void {
    this.stopTyping();
    this.fullText = line;
    this.shownAt = performance.now();
    this.lastCharSound = 0;
    if (typeof requestAnimationFrame !== 'function' || line.length <= 1) {
      this.shownChars = line.length;
      this.txt.textContent = line;
      this.next.style.display = allowNextArrow ? 'block' : 'none';
      return;
    }
    this.shownChars = 0;
    this.typing = true;
    this.txt.textContent = '';
    this.next.style.display = 'none';
    this.lastFrameT = performance.now();
    const tick = (): void => {
      if (!this.typing || !this.open) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - this.lastFrameT) / 1000);
      this.lastFrameT = now;
      const prevInt = Math.floor(this.shownChars);
      this.shownChars = Math.min(this.fullText.length, this.shownChars + dt * CHARS_PER_SEC);
      const curInt = Math.floor(this.shownChars);
      if (curInt > prevInt) {
        this.txt.textContent = this.fullText.slice(0, curInt);
        const ch = this.fullText[curInt - 1];
        if (ch && ch.trim() && curInt - this.lastCharSound >= 3) {
          this.lastCharSound = curInt;
          this.onStep();
        }
      }
      if (curInt >= this.fullText.length) {
        this.typing = false;
        this.rafId = 0;
        if (allowNextArrow) this.next.style.display = 'block';
        return;
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private finishLine(): void {
    this.stopTyping();
    this.shownChars = this.fullText.length;
    this.txt.textContent = this.fullText;
    if (!this.choosing) this.next.style.display = 'block';
  }

  private show(name: string, portrait: string | undefined): void {
    const wasOpen = this.open;
    const prevSrc = this.pic.getAttribute('src');
    this.open = true;
    this.box.classList.add('show');
    this.who.textContent = name;
    this.who.style.display = name ? 'block' : 'none';
    if (portrait) {
      this.pic.style.display = 'block';
      if (prevSrc !== portrait || !wasOpen) {
        this.pic.src = portrait;
        this.pic.classList.remove('pop');
        void this.pic.offsetWidth;
        this.pic.classList.add('pop');
      }
    } else {
      this.pic.style.display = 'none';
    }
    this.shownAt = performance.now();
  }

  private close(v: number): void {
    this.stopTyping();
    const r = this.resolve;
    this.resolve = null;
    this.open = false;
    this.box.classList.remove('show');
    this.opts.innerHTML = '';
    r?.(v);
  }

  /** せりふを 順に 出す。最後まで 送ったら 終わる */
  say(name: string, lines: string[], portrait?: string): Promise<void> {
    if (lines.length === 0) return Promise.resolve();
    this.show(name, portrait);
    this.choosing = false;
    this.opts.innerHTML = '';
    this.lines = lines.slice(1);
    this.startLine(lines[0], true);
    return new Promise((res) => { this.resolve = () => res(); });
  }

  /** えらばせる。えらんだ 番号を 返す */
  choose(name: string, text: string, options: string[], portrait?: string): Promise<number> {
    this.show(name, portrait);
    this.choosing = true;
    this.startLine(text, false);
    this.opts.innerHTML = '';
    options.forEach((o, i) => {
      const b = el('button', i === 0 ? 'on' : '', this.opts, o);
      b.onclick = () => { this.onStep(); this.close(i); };
    });
    return new Promise((res) => { this.resolve = res; });
  }

  /** つぎの せりふへ（文字送り中は全文表示、完了後は次行へ）。えらぶ 場面では、キーで 1 つめを えらぶ ことは しない */
  advance(): void {
    if (!this.open || this.choosing) return;
    if (performance.now() - this.shownAt < 120) return;
    if (this.typing) {
      this.finishLine();
      return;
    }
    this.onStep();
    const l = this.lines.shift();
    if (l === undefined) { this.close(0); return; }
    this.startLine(l, true);
  }
}
