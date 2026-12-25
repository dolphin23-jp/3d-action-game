/**
 * ストーリーチャプター演出・ヌシ/伝説ボス登場カットシーン・本格 3D 進化カットシーン。
 * 3D カメラ（SceneView.cinematicCam）と シネマティックオーバーレイ DOM を連動させて演出する。
 */
import { SPECIES, calcStats } from '../sim/defs';
import type { Actor } from '../sim/state';
import { TYPE_NAMES } from '../sim/types';
import { portraitUrl } from '../ui/hud';
import type { Game } from './game';

export interface ChapterDef {
  id: string;
  num: string;
  title: string;
  sub: string;
  zones: string[];
}

export const CHAPTERS: ChapterDef[] = [
  { id: 'ch1', num: '第 1 章', title: '旅立ちの 草原', sub: 'コモレビの里を出て、相棒とともに冒険の第一歩を踏み出す', zones: ['field'] },
  { id: 'ch2', num: '第 2 章', title: '潮風と 海底晶洞の 秘宝', sub: '港町と蒼く輝く海底洞窟。水上ライドで海流の奥へ', zones: ['harbor', 'sea_cave'] },
  { id: 'ch3', num: '第 3 章', title: '白銀と 黒煙の 試練', sub: '雪山の道場と火山鍛冶場。強敵クロガネとの激突', zones: ['snow', 'volcano'] },
  { id: 'ch4', num: '第 4 章', title: 'ミハテの 霧と 星晶遺跡', sub: '未知の渓谷と幽玄の古都、太古の四伝説が眠る遺跡へ', zones: ['canyon', 'mist', 'ruins'] },
  { id: 'ch5', num: '第 5 章', title: '天空の 頂・星龍の 聖域', sub: '上昇気流を越えて辿り着く天穹聖堂と天空螺旋塔', zones: ['sanctum', 'sky_spire'] },
];

const RIDE_TEXT = { land: '陸ライド', water: '水ライド', glide: '滑空ライド', fly: '飛行ライド' } as const;

let styleInjected = false;
function ensureCutsceneCss(): void {
  if (styleInjected) return;
  styleInjected = true;
  const st = document.createElement('style');
  st.textContent = `
.cs-chapter{position:fixed;inset:0;pointer-events:none;z-index:75;display:flex;flex-direction:column;justify-content:center;align-items:center;opacity:0;transition:opacity .45s ease}
.cs-chapter.show{opacity:1}
.cs-chapter .box{background:linear-gradient(90deg,rgba(8,14,26,0),rgba(10,18,34,.88) 18%,rgba(10,18,34,.88) 82%,rgba(8,14,26,0));padding:22px 64px;text-align:center;border-top:1px solid rgba(140,220,255,.35);border-bottom:1px solid rgba(140,220,255,.35);color:#eef6ff;text-shadow:0 2px 10px rgba(0,0,0,.7)}
.cs-chapter .num{font-size:13px;letter-spacing:.25em;color:#7de6ff;font-weight:700}
.cs-chapter .ttl{font-size:28px;font-weight:800;margin:4px 0;letter-spacing:.08em}
.cs-chapter .sub{font-size:13px;color:#cde0f4}

.cs-boss{position:fixed;inset:0;pointer-events:none;z-index:78;display:flex;flex-direction:column;justify-content:space-between;opacity:0;transition:opacity .25s ease}
.cs-boss.show{opacity:1}
.cs-boss .bar{height:48px;background:rgba(5,8,16,.88)}
.cs-boss .card{align-self:center;display:flex;align-items:center;gap:16px;background:linear-gradient(135deg,rgba(24,10,18,.92),rgba(48,14,24,.88));border:2px solid rgba(255,190,90,.75);border-radius:16px;padding:12px 24px;box-shadow:0 8px 36px rgba(0,0,0,.65);color:#fff;margin-bottom:24px}
.cs-boss .card img{width:76px;height:76px;object-fit:contain;filter:drop-shadow(0 0 10px rgba(255,210,110,.6))}
.cs-boss .tag{display:inline-block;background:#e84038;color:#fff;font-size:11px;font-weight:800;padding:2px 8px;border-radius:99px;letter-spacing:.12em}
.cs-boss .nm{font-size:24px;font-weight:800;margin:2px 0}
.cs-boss .meta{font-size:12px;color:#ffdca8}

.cs-evo{position:fixed;inset:0;z-index:82;display:flex;align-items:flex-end;justify-content:center;padding:20px;pointer-events:auto;background:radial-gradient(circle at 50% 42%,rgba(255,244,180,.26),rgba(8,14,28,.45) 68%)}
.cs-evo .flash{position:fixed;inset:0;background:#fff8d6;opacity:0;pointer-events:none;transition:opacity .35s ease}
.cs-evo .flash.on{opacity:.92}
.cs-evo .panel{position:relative;max-width:560px;width:94%;background:rgba(12,18,32,.92);border:2px solid rgba(255,222,110,.7);border-radius:18px;padding:18px 22px;color:#f4f8ff;box-shadow:0 12px 44px rgba(0,0,0,.7);text-align:center;backdrop-filter:blur(8px)}
.cs-evo .row{display:flex;align-items:center;justify-content:center;gap:18px;margin:10px 0}
.cs-evo .mon{display:flex;flex-direction:column;align-items:center;gap:4px}
.cs-evo .mon img{width:84px;height:84px;object-fit:contain;background:rgba(255,255,255,.06);border-radius:14px;padding:4px}
.cs-evo .arrow{font-size:26px;font-weight:800;color:#ffe27a}
.cs-evo .stats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:10px 0;font-size:12px}
.cs-evo .stats span{background:rgba(255,255,255,.07);border-radius:8px;padding:4px 6px}
.cs-evo .stats b{color:#7effa0;margin-left:4px}
.cs-evo .ride{background:rgba(70,190,255,.18);border:1px solid rgba(110,220,255,.45);border-radius:10px;padding:6px 10px;font-size:12px;color:#b8f0ff;margin:8px 0}
.cs-evo button{margin-top:8px;background:linear-gradient(180deg,#ffda66,#e6a828);color:#1a1204;border:none;border-radius:99px;padding:10px 32px;font-size:15px;font-weight:800;cursor:pointer}

.cs-vs{position:fixed;inset:0;pointer-events:none;z-index:79;display:flex;align-items:center;justify-content:center;background:rgba(4,8,16,.38);opacity:0;transition:opacity .22s ease}
.cs-vs.show{opacity:1}
.cs-vs .stripe{width:100%;background:linear-gradient(90deg,rgba(12,18,36,.96),rgba(130,30,42,.92) 48%,rgba(12,18,36,.96));border-top:2px solid #ffd46a;border-bottom:2px solid #ffd46a;padding:18px 28px;display:flex;align-items:center;justify-content:center;gap:22px;box-shadow:0 10px 38px rgba(0,0,0,.72);transform:skewY(-2.5deg) translateX(-18px);transition:transform .28s cubic-bezier(.18,.88,.24,1.15)}
.cs-vs.show .stripe{transform:skewY(-2.5deg) translateX(0)}
.cs-vs img{width:96px;height:96px;border-radius:16px;object-fit:contain;background:rgba(255,255,255,.08);border:2px solid rgba(255,220,120,.75);box-shadow:0 0 24px rgba(255,190,80,.45)}
.cs-vs .vs-mark{font-size:38px;font-weight:900;letter-spacing:.08em;color:#ffd46a;text-shadow:0 0 18px rgba(255,130,40,.8),0 3px 0 #26080a;font-style:italic}
.cs-vs .vs-info{color:#fff;text-shadow:0 2px 6px rgba(0,0,0,.8)}
.cs-vs .vs-role{font-size:11px;font-weight:800;letter-spacing:.18em;color:#8cf0ff}
.cs-vs .vs-name{font-size:24px;font-weight:900;margin:2px 0}
.cs-vs .vs-orbs{display:flex;gap:6px;margin-top:4px}
.cs-vs .vs-orbs i{display:block;width:11px;height:11px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#fff,#ff6048 55%,#7c1218);box-shadow:0 0 6px rgba(255,120,80,.7)}

.cs-badge{position:fixed;inset:0;pointer-events:none;z-index:81;display:flex;align-items:center;justify-content:center;opacity:0;transition:opacity .35s ease}
.cs-badge.show{opacity:1}
.cs-badge .bcard{background:radial-gradient(circle at 50% 35%,rgba(255,224,120,.28),rgba(10,16,30,.94) 68%);border:2px solid rgba(255,224,110,.88);border-radius:20px;padding:22px 42px;text-align:center;color:#fff;box-shadow:0 12px 48px rgba(0,0,0,.78),0 0 42px rgba(255,210,80,.35);transform:scale(.85);transition:transform .38s cubic-bezier(.16,.88,.24,1.2)}
.cs-badge.show .bcard{transform:scale(1)}
.cs-badge img{width:84px;height:84px;object-fit:contain;filter:drop-shadow(0 0 18px rgba(255,220,90,.85));margin-bottom:8px}
.cs-badge .bsub{font-size:12px;letter-spacing:.22em;color:#ffe27a;font-weight:800}
.cs-badge .bttl{font-size:24px;font-weight:900;margin-top:4px;text-shadow:0 2px 10px #000}
`;
  document.head.appendChild(st);
}

/** ヌシ・伝説ボスごとの固有の二つ名（汎用フォールバック付き） */
export const BOSS_EPITHETS: Record<string, string> = {
  moushishi: '草原の暴君',
  oboromusha: '朧月の剣豪',
  ginsetsu: '白銀の吹雪主',
  enzan: '灼熱の火山王',
  unryu: '雲海を渡る神竜',
  amakakeru: '天を翔ける翼龍',
  kagamimori: '鏡森の古き主',
  tsuchinomiya: '大地を揺らす古代獣',
  kurageno: '幽霧の浮遊霊',
  noroshigami: '狼煙を纏う古神',
  kakehashi: '星晶の架け橋',
  wadatsumi: '深海の守護竜',
  amanoseki: '天石を背負う巨神',
  hoshiyomi: '星辰を読む神秘獣',
  ikariika: '怒涛の深海将',
  shidenka: '紫電の雷鳥',
  hoshiryu: '星穹を統べる龍',
};

let chapterTimer = 0;
let chapterEl: HTMLElement | null = null;

/** ストーリーチャプター演出（非ブロッキング・フェードイン/アウト） */
export function showChapterBanner(ch: ChapterDef): void {
  ensureCutsceneCss();
  if (chapterEl) chapterEl.remove();
  window.clearTimeout(chapterTimer);
  const el = document.createElement('div');
  el.className = 'cs-chapter';
  el.innerHTML = `<div class="box"><div class="num">${ch.num}</div><div class="ttl">${ch.title}</div><div class="sub">${ch.sub}</div></div>`;
  document.body.appendChild(el);
  chapterEl = el;
  requestAnimationFrame(() => el.classList.add('show'));
  chapterTimer = window.setTimeout(() => {
    el.classList.remove('show');
    window.setTimeout(() => { if (chapterEl === el) { el.remove(); chapterEl = null; } }, 500);
  }, 3400);
}

/** あかし（バッジ）獲得時の祝福バナー演出 */
export function showBadgeBanner(badgeName: string, iconUrlStr: string): void {
  ensureCutsceneCss();
  const el = document.createElement('div');
  el.className = 'cs-badge';
  el.innerHTML = `<div class="bcard"><img src="${iconUrlStr}" alt=""><div class="bsub">PROOF ACQUIRED</div><div class="bttl">「${badgeName}」獲得！</div></div>`;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  window.setTimeout(() => {
    el.classList.remove('show');
    window.setTimeout(() => el.remove(), 420);
  }, 2400);
}

/** 試練リーダー・ライバル・クロガネ・覇者戦の直前に差し込む VS 登場カットシーン */
export async function playLeaderIntroCutscene(
  g: Game,
  info: { name: string; roleLabel: string; partyCount: number; x?: number; z?: number },
  pic?: string,
): Promise<void> {
  ensureCutsceneCss();
  g.sfx.vsIntro();
  const el = document.createElement('div');
  el.className = 'cs-vs';
  const orbs = Array.from({ length: Math.max(1, Math.min(6, info.partyCount)) }, () => '<i></i>').join('');
  el.innerHTML = `<div class="stripe">
    ${pic ? `<img src="${pic}" alt="">` : ''}
    <div class="vs-mark">VS</div>
    <div class="vs-info">
      <div class="vs-role">${info.roleLabel}</div>
      <div class="vs-name">${info.name}</div>
      <div class="vs-orbs">${orbs}</div>
    </div>
  </div>`;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  g.scene.addShake(0.22);

  const fx = info.x ?? g.world.trainer?.x ?? 0;
  const fz = info.z ?? g.world.trainer?.z ?? 0;
  const fy = g.zone.heightAt(fx, fz);
  const startYaw = g.scene.yaw;
  await new Promise<void>((resolve) => {
    const dur = 1280;
    const t0 = performance.now();
    const tick = (): void => {
      const p = Math.min(1, (performance.now() - t0) / dur);
      const ease = p * p * (3 - 2 * p);
      g.scene.cinematicCam = {
        x: fx, y: fy + 1.4, z: fz,
        yaw: startYaw + (ease - 0.5) * 0.55,
        pitch: 0.22,
        dist: 7.8 - ease * 1.9,
      };
      if (p < 1) requestAnimationFrame(tick);
      else resolve();
    };
    requestAnimationFrame(tick);
  });

  g.scene.cinematicCam = null;
  el.classList.remove('show');
  window.setTimeout(() => el.remove(), 260);
}

/** ヌシ・伝説ボス初遭遇時の 3D カメラパン＋咆哮リング＋ドラマチック登場演出 */
export async function playBossIntroCutscene(g: Game, boss: Actor): Promise<void> {
  ensureCutsceneCss();
  const by = g.zone.heightAt(boss.x, boss.z);
  const startYaw = Math.atan2(boss.fx, boss.fz);
  const epithet = BOSS_EPITHETS[boss.species.id] ?? '大地を統べるヌシ';
  const overlay = document.createElement('div');
  overlay.className = 'cs-boss';
  const types = boss.species.types.map((t) => TYPE_NAMES[t]).join('・');
  overlay.innerHTML = `
    <div class="bar"></div>
    <div class="card">
      <img src="${portraitUrl(boss.species.id)}" alt="">
      <div>
        <div class="tag">${epithet}</div>
        <div class="nm">${boss.shiny ? '★ ' : ''}${boss.species.name} <small>Lv${boss.level}</small></div>
        <div class="meta">タイプ：${types} ／ 強大な気配が 周囲を 圧倒している！</div>
      </div>
    </div>
    <div class="bar"></div>`;
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('show'));
  g.scene.addShake(0.36);
  g.scene.vfx.onRideJump(boss.x, by, boss.z, 'fly');

  await new Promise<void>((resolve) => {
    const dur = 1650;
    const t0 = performance.now();
    const tick = (): void => {
      const p = Math.min(1, (performance.now() - t0) / dur);
      const ease = p * p * (3 - 2 * p);
      g.scene.cinematicCam = {
        x: boss.x, y: by + 0.5, z: boss.z,
        yaw: startYaw + (ease - 0.5) * 0.9,
        pitch: 0.24 + (1 - ease) * 0.14,
        dist: 9.2 - ease * 2.2,
      };
      if (p < 1) requestAnimationFrame(tick);
      else resolve();
    };
    requestAnimationFrame(tick);
  });

  g.scene.cinematicCam = null;
  overlay.classList.remove('show');
  window.setTimeout(() => overlay.remove(), 300);
}

/** 本格 3D 進化カットシーン（360°オービットカメラ＋光柱＋フラッシュ＋ビフォー/アフター能力上昇カード） */
export async function playEvolutionCutscene(g: Game, actor: Actor, fromId: string, toId: string): Promise<void> {
  ensureCutsceneCss();
  const fromSp = SPECIES[fromId];
  const toSp = SPECIES[toId];
  if (!fromSp || !toSp) return;

  const oldStats = calcStats(fromSp, actor.level, actor.nature);
  const newStats = calcStats(toSp, actor.level, actor.nature);
  const ay = g.zone.heightAt(actor.x, actor.z);

  const root = document.createElement('div');
  root.className = 'cs-evo';
  const flash = document.createElement('div');
  flash.className = 'flash';
  root.appendChild(flash);
  document.body.appendChild(root);

  // 第 1 幕：3D オービットカメラズーム＋光の柱＆画面揺れ（1.6 秒）
  g.scene.vfx.onEvolve(actor.x, ay, actor.z);
  g.scene.vfx.onRideJump(actor.x, ay, actor.z, 'fly');
  g.scene.addShake(0.28);
  await new Promise<void>((resolve) => {
    const dur = 1550;
    const t0 = performance.now();
    const baseYaw = g.scene.yaw;
    let flashed = false;
    const tick = (): void => {
      const p = Math.min(1, (performance.now() - t0) / dur);
      g.scene.cinematicCam = {
        x: actor.x, y: ay + 0.4, z: actor.z,
        yaw: baseYaw + p * Math.PI * 1.65,
        pitch: 0.28 + Math.sin(p * Math.PI) * 0.12,
        dist: 6.2 - p * 1.6,
      };
      if (p > 0.62 && !flashed) {
        flashed = true;
        flash.classList.add('on');
        g.scene.addShake(0.4);
        g.scene.vfx.onCaught(actor.x, ay, actor.z);
      }
      if (p < 1) requestAnimationFrame(tick);
      else resolve();
    };
    requestAnimationFrame(tick);
  });

  // 第 2 幕：フラッシュ晴れ ＋ ビフォー/アフター進化リザルトカード表示
  flash.classList.remove('on');
  const dHp = Math.max(0, newStats.hp - oldStats.hp);
  const dAtk = Math.max(0, newStats.atk - oldStats.atk);
  const dDef = Math.max(0, newStats.def - oldStats.def);
  const dSpa = Math.max(0, newStats.spa - oldStats.spa);
  const dSpd = Math.max(0, newStats.spd - oldStats.spd);
  const dSpe = Math.max(0, newStats.spe - oldStats.spe);
  const rideNote = toSp.ride && !fromSp.ride
    ? `<div class="ride">✨ 新しく【${RIDE_TEXT[toSp.ride.kind]}】が 解放された！ — ${toSp.ride.feel}</div>`
    : toSp.ride ? `<div class="ride">【${RIDE_TEXT[toSp.ride.kind]}】${toSp.ride.feel}</div>` : '';

  const panel = document.createElement('div');
  panel.className = 'panel';
  panel.innerHTML = `
    <div style="color:#ffe47a;font-size:13px;font-weight:800;letter-spacing:.15em">✨ EVOLUTION ✨</div>
    <div style="font-size:21px;font-weight:800;margin-top:2px">${fromSp.name} は ${toSp.name} に 進化した！</div>
    <div class="row">
      <div class="mon"><img src="${portraitUrl(fromSp.id)}" alt=""><small>${fromSp.name}</small></div>
      <div class="arrow">➜</div>
      <div class="mon"><img src="${portraitUrl(toSp.id)}" alt=""><b>${toSp.name}</b></div>
    </div>
    <div class="stats">
      <span>HP <b>+${dHp}</b></span>
      <span>こうげき <b>+${dAtk}</b></span>
      <span>ぼうぎょ <b>+${dDef}</b></span>
      <span>とくこう <b>+${dSpa}</b></span>
      <span>とくぼう <b>+${dSpd}</b></span>
      <span>すばやさ <b>+${dSpe}</b></span>
    </div>
    ${rideNote}
    <button type="button">冒険を つづける</button>`;
  root.appendChild(panel);

  await new Promise<void>((resolve) => {
    const done = (): void => {
      window.removeEventListener('keydown', onKey);
      resolve();
    };
    const onKey = (ev: KeyboardEvent): void => {
      if (ev.code === 'Enter' || ev.code === 'Space' || ev.code === 'Escape') { ev.preventDefault(); done(); }
    };
    window.addEventListener('keydown', onKey);
    panel.querySelector('button')!.addEventListener('click', done);
  });

  g.scene.cinematicCam = null;
  root.remove();
}
