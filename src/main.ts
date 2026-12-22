import './style.css';
import { Game } from './game/game';

const canvas = document.getElementById('screen') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;
const title = document.getElementById('title') as HTMLElement;
const msg = document.getElementById('title-msg') as HTMLElement;
(document.getElementById('title-ver') as HTMLElement).textContent = `版 ${__BUILD__}`;

function fail(e: unknown): void {
  msg.textContent = `うごかせませんでした：${e instanceof Error ? e.message : String(e)}`;
  console.error(e);
}

try {
  const game = new Game(canvas, ui);
  (window as unknown as { __game: Game }).__game = game;
  msg.textContent = 'タップして はじめる';
  const begin = (): void => {
    title.style.display = 'none';
    title.removeEventListener('pointerdown', begin);
    window.removeEventListener('keydown', begin);
    game.start();
  };
  title.addEventListener('pointerdown', begin);
  window.addEventListener('keydown', begin);
  // 自動テスト・計測用：?auto=1 で タップなしに 始める
  if (new URLSearchParams(location.search).has('auto')) begin();
} catch (e) {
  fail(e);
}
