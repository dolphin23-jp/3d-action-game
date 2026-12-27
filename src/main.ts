import './style.css';
import { checkForAppUpdate, showUpdateBanner } from './engine/update';
import { Game } from './game/game';
import { getActiveSlot, hydrateSavesFromIdb, listSaves, requestPersistentStorage, setActiveSlot } from './game/save';
import { SPECIES } from './sim/defs';
import { ZONES } from './world/zones';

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
  ui.classList.add('title-screen');
  (window as unknown as { __game: Game }).__game = game;
  const begin = (fresh: boolean): void => {
    title.style.display = 'none';
    ui.classList.remove('title-screen');
    game.start(fresh);
  };
  const renderTitle = (): void => {
    msg.textContent = '';
    btns.innerHTML = '';
    const slot = getActiveSlot();
    const saves = listSaves();

    // 3 スロット選択バー（URL テスト指定時を除く）
    if (!game.ephemeral) {
      const strip = document.createElement('div');
      strip.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-bottom:10px;width:100%';
      saves.forEach((sv, idx) => {
        const b = document.createElement('button');
        const active = idx === slot;
        b.style.cssText = `font-size:12px;padding:7px 11px;border-radius:10px;text-align:left;min-width:142px;border:1.5px solid ${active ? '#74e8ff' : 'rgba(255,255,255,.22)'};background:${active ? 'rgba(40,120,175,.55)' : 'rgba(12,20,34,.68)'};color:#eef6ff;cursor:pointer`;
        if (sv) {
          const lead = sv.party[0];
          const sp = SPECIES[lead?.species]?.name ?? '相棒';
          const zn = ZONES[sv.zone]?.name ?? sv.zone;
          const got = Object.values(sv.dex).filter((v) => v >= 2).length;
          const badges = ['badge_wakaba', 'badge_hyousetsu', 'badge_kokuen'].filter((k) => !!sv.flags[k]).length;
          const mins = Math.floor((sv.time ?? 0) / 60);
          const hh = Math.floor(mins / 60);
          const mm = String(mins % 60).padStart(2, '0');
          const crowns = [
            sv.flags.game_cleared ? '👑' : '',
            sv.flags.npc_sky_spire_master ? '⭐' : '',
            sv.flags.colosseum_clear ? '⚔' : '',
          ].join('');
          b.innerHTML = `<b>枠 ${idx + 1}${active ? ' ★' : ''}${crowns ? ` <span class="slot-crowns">${crowns}</span>` : ''}</b> ${sp} Lv${lead?.level ?? 1}<br><small style="opacity:.82">${zn} ／ 証${badges} ／ ${got}/294 ／ ${hh}:${mm}</small>`;
        } else {
          b.innerHTML = `<b>枠 ${idx + 1}${active ? ' ★' : ''}</b><br><small style="opacity:.7">あきスロット</small>`;
        }
        b.onclick = () => {
          setActiveSlot(idx);
          game.selectSlot(idx);
          renderTitle();
        };
        strip.appendChild(b);
      });
      btns.appendChild(strip);
    }

    const add = (text: string, on: boolean, fn: () => void): HTMLButtonElement => {
      const b = document.createElement('button');
      b.textContent = text;
      if (on) b.className = 'on';
      b.onclick = fn;
      btns.appendChild(b);
      return b;
    };
    const hasCur = !!saves[slot];
    if (hasCur && !game.ephemeral) {
      add(`枠 ${slot + 1} の つづきから`, true, () => begin(false));
      let armed = false;
      const fresh = add(`枠 ${slot + 1} を さいしょから`, false, () => {
        if (!armed) { armed = true; fresh.textContent = 'この枠を 消して はじめる（もう 1 度 押す）'; return; }
        begin(true);
      });
    } else {
      add('はじめる', true, () => begin(true));
    }
  };
  // タイトル BGM を 初回操作で 解放・再生する
  const unlockTitleBgm = (): void => {
    game.playTitleBgm();
  };
  title.addEventListener('pointerdown', unlockTitleBgm, { once: true });
  void requestPersistentStorage();
  const pollUpdate = (): void => {
    void checkForAppUpdate(__BUILD__).then((next) => {
      if (next) showUpdateBanner(next);
    });
  };
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) pollUpdate();
  });
  // 自動テスト・計測用：?auto=1 で タップなしに 始める
  const auto = new URLSearchParams(location.search).has('auto');
  void hydrateSavesFromIdb().then(() => { game.reloadActiveSave(); return game.boot(); }).then(() => {
    pollUpdate();
    if (auto) begin(false);
    else renderTitle();
  }, fail);
} catch (e) {
  fail(e);
}
