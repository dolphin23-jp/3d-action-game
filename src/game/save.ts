/**
 * セーブ。1 つの 枠に 自動で 残す（ゾーンを 移った・休んだ・捕まえた・勝った・メニューを 閉じた とき）。
 * 設計では IndexedDB の 3 枠（DESIGN §15）だが、P1 の 縦切りでは localStorage の 1 枠で 始める。
 */
import type { PartyMember } from '../sim/state';

export interface SaveData {
  v: 1;
  party: PartyMember[];
  box: PartyMember[];
  items: Record<string, number>;
  money: number;
  /** できごとの しるし（勝った トレーナー、あかし、ヌシ など） */
  flags: Record<string, number>;
  /** ずかん：1 = 見た、2 = 捕まえた */
  dex: Record<string, number>;
  zone: string;
  x: number;
  z: number;
  /** 時間帯（0〜1）と、遊んだ 秒数 */
  tod: number;
  time: number;
  /** 使う カプセル */
  ball: string;
}

const KEY = '3dag.save.v1';

export function loadSave(): SaveData | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as SaveData;
    if (s.v !== 1 || !Array.isArray(s.party) || s.party.length === 0) return null;
    s.box ??= []; s.items ??= {}; s.flags ??= {}; s.dex ??= {}; s.ball ??= 'capsule';
    return s;
  } catch {
    return null;
  }
}

export function storeSave(s: SaveData): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; }
}

export function clearSave(): void {
  try { localStorage.removeItem(KEY); } catch { /* 消せなくても 困らない */ }
}

export function newSave(starter: string, level: number, zone: string, x: number, z: number): SaveData {
  return {
    v: 1, party: [{ species: starter, level }], box: [], items: { capsule: 5, potion: 3 }, money: 1000,
    flags: {}, dex: { [starter]: 2 }, zone, x, z, tod: 0.14, time: 0, ball: 'capsule',
  };
}
