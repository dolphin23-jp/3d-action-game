/**
 * 会話の 窓。せりふを 1 つずつ 送り、えらぶ 場面では ボタンを 出す。
 * 開いている あいだ、計算は 止める（止めるのは game）。
 */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement, text = ''): HTMLElementTagNameMap[K] {
  const d = document.createElement(tag);
  d.className = cls;
  if (text) d.textContent = text;
  parent.appendChild(d);
  return d;
}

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

  private show(name: string, portrait: string | undefined): void {
    this.open = true;
    this.box.classList.add('show');
    this.who.textContent = name;
    this.who.style.display = name ? 'block' : 'none';
    if (portrait) { this.pic.style.display = 'block'; if (this.pic.getAttribute('src') !== portrait) this.pic.src = portrait; } else this.pic.style.display = 'none';
    this.shownAt = performance.now();
  }

  private close(v: number): void {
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
    this.lines = lines.slice(1);
    this.txt.textContent = lines[0];
    this.next.style.display = 'block';
    return new Promise((res) => { this.resolve = () => res(); });
  }

  /** えらばせる。えらんだ 番号を 返す */
  choose(name: string, text: string, options: string[], portrait?: string): Promise<number> {
    this.show(name, portrait);
    this.choosing = true;
    this.txt.textContent = text;
    this.next.style.display = 'none';
    this.opts.innerHTML = '';
    options.forEach((o, i) => {
      const b = el('button', i === 0 ? 'on' : '', this.opts, o);
      b.onclick = () => { this.onStep(); this.close(i); };
    });
    return new Promise((res) => { this.resolve = res; });
  }

  /** つぎの せりふへ（キー・ボタン・タップ）。えらぶ 場面では、キーで 1 つめを えらぶ ことは しない */
  advance(): void {
    if (!this.open || this.choosing) return;
    // 開いた 直後の 押しっぱなしで、読む 前に 送って しまわない
    if (performance.now() - this.shownAt < 180) return;
    this.onStep();
    const l = this.lines.shift();
    if (l === undefined) { this.close(0); return; }
    this.txt.textContent = l;
    this.shownAt = performance.now();
  }
}
