/**
 * 画面なしで 戦闘を 回す（DESIGN §5）。勝率の 計測・調整・テストに 使う。
 */
import type { PartyMember, WeatherId } from './state';
import { HZ } from './tuning';
import { World, arenaGround } from './world';

export interface BattleResult {
  /** 0 = A の 勝ち、1 = B の 勝ち、-1 = 時間切れ */
  winner: number;
  frames: number;
  seconds: number;
  /** のこりの HP の 割合（側ごと） */
  hpLeft: [number, number];
  justSwaps: [number, number];
  hash: number;
}

export function simulateBattle(
  teamA: PartyMember[], teamB: PartyMember[], levelA: number, levelB: number, seed: number, maxSeconds = 300, weather?: WeatherId,
): BattleResult {
  const w = new World({ seed, ground: arenaGround(22), player: teamA, playerCtrl: levelA, foe: { party: teamB, aiLevel: levelB }, weather });
  const just: [number, number] = [0, 0];
  const max = maxSeconds * HZ;
  while (!w.over && w.frame < max) {
    w.step();
    for (const e of w.events) if (e.t === 'swap' && e.just) just[e.side]++;
  }
  const left = (s: number): number => {
    let hp = 0, max2 = 0;
    for (const id of w.sides[s].party) { hp += w.actors[id].hp; max2 += w.actors[id].maxHp; }
    return hp / max2;
  };
  return { winner: w.winner, frames: w.frame, seconds: w.frame / HZ, hpLeft: [left(0), left(1)], justSwaps: just, hash: w.hash() };
}
