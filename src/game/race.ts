/**
 * ライドミニゲーム（3D リングくぐり・タイムアタック 全 3 コース）。
 * 陸上スプリント・海上オーシャンリング・天空フライトレースの 3 コースをいつでも遊べる！
 */
import type { Game } from './game';

export interface RaceRingDef {
  x: number;
  z: number;
  /** 地面または海面からの相対高度（m） */
  alt: number;
  r: number;
}

export interface RaceCourse {
  id: string;
  name: string;
  zone: string;
  rideKind: 'land' | 'water' | 'fly';
  desc: string;
  startX: number;
  startZ: number;
  goldSec: number;
  silverSec: number;
  rewardItem: string;
  rewardCount: number;
  rewardMoney: number;
  rewardLabel: string;
  rings: RaceRingDef[];
}

export const RACE_COURSES: RaceCourse[] = [
  {
    id: 'race_meadow',
    name: 'ワカクサ草原 スプリント走',
    zone: 'field',
    rideKind: 'land',
    desc: '陸上ライドで草原の 8 つの黄金リングを駆け抜ける高速タイムアタック！',
    startX: 256,
    startZ: 270,
    goldSec: 22,
    silverSec: 34,
    rewardItem: 'swift_feather',
    rewardCount: 1,
    rewardMoney: 2500,
    rewardLabel: 'はやてのはね ＋ 2500円',
    rings: [
      { x: 274, z: 252, alt: 1.5, r: 3.8 },
      { x: 296, z: 236, alt: 1.5, r: 3.8 },
      { x: 326, z: 226, alt: 1.5, r: 3.8 },
      { x: 354, z: 220, alt: 1.5, r: 3.8 },
      { x: 368, z: 250, alt: 1.5, r: 3.8 },
      { x: 344, z: 282, alt: 1.5, r: 3.8 },
      { x: 306, z: 292, alt: 1.5, r: 3.8 },
      { x: 268, z: 276, alt: 1.5, r: 4.0 },
    ],
  },
  {
    id: 'race_ocean',
    name: 'シオカゼ海上 オーシャンリング',
    zone: 'harbor',
    rideKind: 'water',
    desc: '水上ライドで港の入江と砂浜のリングをくぐり抜ける爽快クルーズ！',
    startX: 192,
    startZ: 192,
    goldSec: 25,
    silverSec: 38,
    rewardItem: 'stealth_capsule',
    rewardCount: 5,
    rewardMoney: 3500,
    rewardLabel: 'しのびカプセル 5こ ＋ 3500円',
    rings: [
      { x: 170, z: 172, alt: 1.6, r: 4.0 },
      { x: 146, z: 152, alt: 1.6, r: 4.0 },
      { x: 122, z: 168, alt: 1.6, r: 4.0 },
      { x: 118, z: 204, alt: 1.6, r: 4.0 },
      { x: 144, z: 234, alt: 1.6, r: 4.0 },
      { x: 178, z: 244, alt: 1.6, r: 4.0 },
      { x: 206, z: 226, alt: 1.6, r: 4.0 },
      { x: 192, z: 196, alt: 1.6, r: 4.2 },
    ],
  },
  {
    id: 'race_sky',
    name: '天空塔 スカイ・フライトレース',
    zone: 'sky_spire',
    rideKind: 'fly',
    desc: '飛行・滑空ライドと上昇気流を駆使し、大空の 8 リングを制覇せよ！',
    startX: 192,
    startZ: 266,
    goldSec: 28,
    silverSec: 44,
    rewardItem: 'mint_timid',
    rewardCount: 2,
    rewardMoney: 6000,
    rewardLabel: 'おくびょうミント 2こ ＋ 6000円',
    rings: [
      { x: 174, z: 242, alt: 4.5, r: 4.4 },
      { x: 156, z: 216, alt: 8.5, r: 4.6 },
      { x: 136, z: 188, alt: 11.0, r: 4.8 },
      { x: 164, z: 154, alt: 12.0, r: 4.8 },
      { x: 192, z: 128, alt: 13.0, r: 4.8 },
      { x: 228, z: 152, alt: 11.0, r: 4.8 },
      { x: 248, z: 192, alt: 8.0, r: 4.6 },
      { x: 212, z: 238, alt: 4.5, r: 4.6 },
    ],
  },
];

export interface ActiveRace {
  course: RaceCourse;
  nextIdx: number;
  elapsed: number;
  worldRings: { x: number; y: number; z: number; r: number }[];
}

let raceBannerEl: HTMLDivElement | null = null;
let raceTitleEl: HTMLSpanElement | null = null;
let raceRingEl: HTMLSpanElement | null = null;
let raceTimerEl: HTMLSpanElement | null = null;
let raceGuideArrowEl: HTMLSpanElement | null = null;
let raceGuideDistEl: HTMLSpanElement | null = null;
let raceCancelHandler: (() => void) | null = null;

function ensureRaceHud(onCancel: () => void): HTMLDivElement {
  raceCancelHandler = onCancel;
  if (!raceBannerEl) {
    raceBannerEl = document.createElement('div');
    raceBannerEl.style.cssText = 'position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:60;background:rgba(12,20,38,.88);border:2px solid #ffdf48;border-radius:14px;padding:8px 18px;color:#fff;font-weight:800;font-size:14px;display:flex;align-items:center;gap:14px;box-shadow:0 6px 24px rgba(0,0,0,.55);backdrop-filter:blur(6px)';

    raceTitleEl = document.createElement('span');
    raceRingEl = document.createElement('span');
    raceRingEl.style.color = '#ffdf48';
    raceTimerEl = document.createElement('span');

    const guideWrap = document.createElement('span');
    guideWrap.style.cssText = 'display:inline-flex;align-items:center;gap:4px;color:#7ef2ff;font-size:13px';
    raceGuideArrowEl = document.createElement('span');
    raceGuideArrowEl.textContent = '⬆';
    raceGuideArrowEl.style.cssText = 'display:inline-block;font-size:15px;transform-origin:center center';
    raceGuideDistEl = document.createElement('span');
    guideWrap.append(raceGuideArrowEl, raceGuideDistEl);

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.textContent = '中止';
    cancelBtn.style.cssText = 'background:rgba(255,255,255,.16);color:#fff;border:1px solid rgba(255,255,255,.35);border-radius:8px;padding:3px 10px;font-size:12px;cursor:pointer';
    cancelBtn.onclick = (ev) => {
      ev.stopPropagation();
      raceCancelHandler?.();
    };

    raceBannerEl.append(raceTitleEl, raceRingEl, raceTimerEl, guideWrap, cancelBtn);
    document.body.appendChild(raceBannerEl);
  }
  raceBannerEl.style.display = 'flex';
  return raceBannerEl;
}

export function hideRaceHud(): void {
  if (raceBannerEl) raceBannerEl.style.display = 'none';
}

export function startRaceCourse(g: Game, course: RaceCourse): ActiveRace {
  const worldRings = course.rings.map((rg) => ({
    x: rg.x,
    y: Math.max(g.zone.sea, g.zone.heightAt(rg.x, rg.z)) + rg.alt,
    z: rg.z,
    r: rg.r,
  }));
  // 適合するライドモンスターが手持ちにあれば自動で騎乗してスタート！
  const rideables = g.world.rideableSpecies();
  const preferred = rideables.find((s) => s.ride?.kind === course.rideKind)
    ?? (course.rideKind === 'fly' ? rideables.find((s) => s.ride?.kind === 'glide') : undefined)
    ?? rideables[0];
  if (preferred) {
    g.world.mountRide(preferred.id);
    void g.ensureSpecies(preferred.id);
  }
  if (g.world.trainer) {
    g.world.trainer.x = course.startX;
    g.world.trainer.z = course.startZ;
    g.world.trainer.alt = course.rideKind === 'fly' ? 2.5 : 0;
    g.world.trainer.vy = 0;
  }
  g.scene.setRaceRings(worldRings, 0);
  g.sfx.ring(1);
  g.hud.say(`🏁 ${course.name} スタート！ 黄金リングを くぐり抜けろ！`, 2.2, true);
  return { course, nextIdx: 0, elapsed: 0, worldRings };
}

export function stepActiveRace(g: Game, race: ActiveRace, dt: number, onCancel: () => void): boolean {
  const tr = g.world.trainer;
  if (!tr || g.world.mode !== 'explore') return false;
  race.elapsed += dt;
  ensureRaceHud(onCancel);

  const target = race.worldRings[race.nextIdx];
  if (raceTitleEl) raceTitleEl.textContent = `🏁 ${race.course.name}`;
  if (raceRingEl) raceRingEl.textContent = `リング ${race.nextIdx}/${race.worldRings.length}`;
  if (raceTimerEl) raceTimerEl.textContent = `⏱ ${race.elapsed.toFixed(1)}s`;
  if (!target) return true;

  const ty = Math.max(g.zone.sea, g.zone.heightAt(tr.x, tr.z)) + tr.alt + 1.0;
  const dx = tr.x - target.x, dy = ty - target.y, dz = tr.z - target.z;
  const distM = Math.hypot(dx, dz);
  if (raceGuideDistEl) raceGuideDistEl.textContent = `${Math.round(distM)}m`;
  if (raceGuideArrowEl) {
    const toTargetYaw = Math.atan2(target.x - tr.x, target.z - tr.z);
    const relDeg = ((g.scene.yaw - toTargetYaw) * 180) / Math.PI;
    raceGuideArrowEl.style.transform = `rotate(${relDeg.toFixed(1)}deg)`;
  }
  const hitR = target.r + 1.4;
  if (dx * dx + dz * dz <= hitR * hitR && Math.abs(dy) <= hitR + 2.2) {
    race.nextIdx++;
    g.sfx.ring(race.nextIdx);
    g.scene.vfx.onRideJump(target.x, target.y, target.z, 'fly');
    if (race.nextIdx >= race.worldRings.length) {
      g.scene.clearRaceRings();
      hideRaceHud();
      const t10 = Math.round(race.elapsed * 10);
      const bestKey = `race_best_${race.course.id}`;
      const prevBest = g.save.flags[bestKey];
      const isNewRecord = !prevBest || t10 < prevBest;
      if (isNewRecord) g.save.flags[bestKey] = t10;
      const medal = race.elapsed <= race.course.goldSec ? '🥇ゴールド' : race.elapsed <= race.course.silverSec ? '🥈シルバー' : '🥉ブロンズ';
      const firstClearKey = `race_clear_${race.course.id}`;
      let bonusText = '';
      if (!g.save.flags[firstClearKey]) {
        g.save.flags[firstClearKey] = 1;
        g.save.items[race.course.rewardItem] = (g.save.items[race.course.rewardItem] ?? 0) + race.course.rewardCount;
        g.save.money += race.course.rewardMoney;
        bonusText = `\n初回クリア報酬「${race.course.rewardLabel}」を 獲得！`;
      } else {
        g.save.money += 400;
        bonusText = '\n参加賞 400円を 獲得！';
      }
      g.sfx.caught();
      g.syncBalls();
      g.persist();
      void g.script(async () => {
        await g.dlg.say('🏁 レースフィニッシュ！', [
          `${race.course.name} クリア！\nタイム：${race.elapsed.toFixed(1)} 秒 【${medal}】${isNewRecord ? ' ★新記録！' : ''}${bonusText}`,
        ]);
      });
      return true;
    }
    g.scene.setRaceRings(race.worldRings, race.nextIdx);
  }
  return false;
}
