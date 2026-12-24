/**
 * セーブ管理：3 スロット対応 ＋ レガシー 1 枠からの自動移行 ＋ JSON 書き出し／読み込み（iPad/iPhone 間データ移行用）。
 */
import type { PartyMember } from '../sim/state';

export interface SaveData {
  v: 1;
  party: PartyMember[];
  box: PartyMember[];
  items: Record<string, number>;
  money: number;
  /** できごとの しるし（勝った トレーナー、あかし、ヌシ、チャプター、レース記録、図鑑報酬 など） */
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

export const SLOT_COUNT = 3;
const LEGACY_KEY = '3dag.save.v1';
const ACTIVE_KEY = '3dag.save.slot';
const slotKey = (slot: number): string => `3dag.save.v1.slot${slot}`;

function parseSave(raw: string | null): SaveData | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as SaveData;
    if (s.v !== 1 || !Array.isArray(s.party) || s.party.length === 0) return null;
    s.box ??= []; s.items ??= {}; s.flags ??= {}; s.dex ??= {}; s.ball ??= 'capsule';
    s.money ??= 1000; s.tod ??= 0.14; s.time ??= 0; s.zone ??= 'town'; s.x ??= -1; s.z ??= -1;
    return s;
  } catch {
    return null;
  }
}

/** 既存の単一セーブがあればスロット 0 へ自動移行する */
function migrateLegacy(): void {
  try {
    if (localStorage.getItem(slotKey(0))) return;
    const old = localStorage.getItem(LEGACY_KEY);
    if (old && parseSave(old)) localStorage.setItem(slotKey(0), old);
  } catch { /* ストレージ不可環境は無視 */ }
}

export function getActiveSlot(): number {
  migrateLegacy();
  try {
    const n = Number(localStorage.getItem(ACTIVE_KEY) ?? '0');
    return Number.isInteger(n) && n >= 0 && n < SLOT_COUNT ? n : 0;
  } catch {
    return 0;
  }
}

export function setActiveSlot(slot: number): void {
  const s = Math.max(0, Math.min(SLOT_COUNT - 1, Math.floor(slot)));
  try { localStorage.setItem(ACTIVE_KEY, String(s)); } catch { /* noop */ }
}

export function loadSave(slot = getActiveSlot()): SaveData | null {
  migrateLegacy();
  try {
    return parseSave(localStorage.getItem(slotKey(slot)));
  } catch {
    return null;
  }
}

export function listSaves(): (SaveData | null)[] {
  migrateLegacy();
  return Array.from({ length: SLOT_COUNT }, (_, i) => loadSave(i));
}

export function storeSave(s: SaveData, slot = getActiveSlot()): boolean {
  try {
    const raw = JSON.stringify(s);
    localStorage.setItem(slotKey(slot), raw);
    if (slot === 0) localStorage.setItem(LEGACY_KEY, raw);
    return true;
  } catch {
    return false;
  }
}

export function clearSave(slot = getActiveSlot()): void {
  try {
    localStorage.removeItem(slotKey(slot));
    if (slot === 0) localStorage.removeItem(LEGACY_KEY);
  } catch { /* 消せなくても 困らない */ }
}

export function exportSaveJson(s: SaveData): string {
  return JSON.stringify(s, null, 2);
}

export function importSaveJson(raw: string): SaveData | null {
  return parseSave(raw.trim());
}

export function newSave(starter: string, level: number, zone: string, x: number, z: number): SaveData {
  return {
    v: 1, party: [{ species: starter, level, bond: 10 }], box: [], items: { capsule: 5, potion: 3 }, money: 1000,
    flags: {}, dex: { [starter]: 2 }, zone, x, z, tod: 0.14, time: 0, ball: 'capsule',
  };
}
