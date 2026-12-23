import './style.css';
import { Game } from './game/game';

const canvas = document.getElementById('screen') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;
const title = document.getElementById('title') as HTMLElement;
const msg = document.getElementById('title-msg') as HTMLElement;
const btns = document.getElementById('title-btns') as HTMLElement;
(document.getElementById('title-ver') as HTMLElement).textContent = `版 ${__BUILD__}`;

function fail(e: unknown): void {
  msg.textContent = `うごかせませんでした：${e instanceof Error ? e.message : String(e)}`;
  console.error(e);
}

try {
  const game = new Game(canvas, ui);
  (window as unknown as { __game: Game }).__game = game;
  const begin = (fresh: boolean): void => {
    title.style.display = 'none';
    game.start(fresh);
  };
  const ready = (): void => {
    msg.textContent = '';
    const add = (text: string, on: boolean, fn: () => void): HTMLButtonElement => {
      const b = document.createElement('button');
      b.textContent = text;
      if (on) b.className = 'on';
      b.onclick = fn;
      btns.appendChild(b);
      return b;
    };
    if (Game.hasSave()) {
      add('つづきから', true, () => begin(false));
      let armed = false;
      const fresh = add('はじめから', false, () => {
        if (!armed) { armed = true; fresh.textContent = 'セーブを 消して はじめる（もう 1 度 押す）'; return; }
        begin(true);
      });
    } else add('はじめる', true, () => begin(true));
  };
  // 自動テスト・計測用：?auto=1 で タップなしに 始める
  const auto = new URLSearchParams(location.search).has('auto');
  game.boot().then(() => { if (auto) begin(false); else ready(); }, fail);
} catch (e) {
  fail(e);
}
