/**
 * セーブ管理：3 スロット対応 ＋ IndexedDB 永続化ミラー ＋ レガシー 1 枠からの自動移行 ＋ JSON 書き出し／読み込み。
 * 同期 API（loadSave / storeSave / listSaves / clearSave）を保ちつつ、iOS Safari でのデータ消失を防ぐ。
 */
import type { PartyMember } from '../sim/state';

export interface ReplayRecord {
  id: string;
  label: string;
  date: string;
  seed: number;
  weather?: string;
  player: PartyMember[];
  foe: PartyMember[];
  aiLevels: [number, number];
  winner: number;
  durationSec: number;
  hash: number;
}

export interface SaveStats {
  partBreaks?: number;
  linkBursts?: number;
  justGuards?: number;
  ranchCollects?: number;
  photosTaken?: number;
  outbreakWins?: number;
  arenaWins?: number;
  gimmicksSolved?: number;
}

export interface PartyPreset {
  name: string;
  species: string[];
}

export interface RogueRunSave {
  active: boolean;
  floor: number;
  seed: number;
  relics: string[];
  pendingChoices: string[];
  nodeKind?: string;
}

export interface WaypointSave {
  zone: string;
  x: number;
  z: number;
  label?: string;
}

export const SAVE_SCHEMA = 2;

export interface SaveData {
  v: 1;
  schema?: number;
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
  /** 星晶牧場に放牧中のモンスター種族 ID（最大 8 体） */
  ranch?: string[];
  /** 牧場の最終自動採取時点（save.time 秒） */
  ranchLastCollect?: number;
  /** 図鑑カスタム表紙の写真キー（種族 ID → IndexedDB 写真 ID） */
  photos?: Record<string, string>;
  /** AI アリーナのレートと連勝 */
  arenaRating?: number;
  arenaStreak?: number;
  /** AI アリーナ直近リプレイ（最大 5 件） */
  replays?: ReplayRecord[];
  /** 星晶ローグライク遺跡の最高到達階層 */
  rogueBestFloor?: number;
  /** 進行中の星晶ローグライク遺跡ラン状態 */
  rogueRun?: RogueRunSave;
  /** 手持ちパーティープリセット（最大 3 枠） */
  partyPresets?: (PartyPreset | null)[];
  /** ワールドマップのウェイポイントピン */
  waypoint?: WaypointSave | null;
  /** 達成済みチュートリアル里程標 */
  tutorials?: Record<string, boolean>;
  /** やりこみ統計カウンター */
  stats?: SaveStats;
  /** 現在の星晶異変イベント（JSON シリアライズ可能な状態） */
  outbreak?: {
    id: string;
    kind: string;
    zone: string;
    species: string[];
    expiresAt: number;
  };
}

export const SLOT_COUNT = 3;
const LEGACY_KEY = '3dag.save.v1';
const ACTIVE_KEY = '3dag.save.slot';
const slotKey = (slot: number): string => `3dag.save.v1.slot${slot}`;
export const backupSlotKey = (slot: number): string => `3dag.save.v1.slot${slot}.bak`;

const IDB_NAME = '3dag_saves_db';
const IDB_STORE = 'slots';

const memCache = new Map<number, SaveData | null>();
let idbPromise: Promise<IDBDatabase | null> | null = null;

function openSaveDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (idbPromise) return idbPromise;
  idbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return idbPromise;
}

export async function requestPersistentStorage(): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      await navigator.storage.persist();
    }
  } catch { /* noop */ }
}

function mirrorToIdb(slot: number, raw: string | null): void {
  void openSaveDb().then((db) => {
    if (!db) return;
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const st = tx.objectStore(IDB_STORE);
      if (raw === null) st.delete(slotKey(slot));
      else st.put(raw, slotKey(slot));
    } catch { /* noop */ }
  });
}

/** 起動時に IndexedDB から localStorage 欠損スロットを復元する */
export async function hydrateSavesFromIdb(): Promise<number> {
  const db = await openSaveDb();
  if (!db) return 0;
  let restored = 0;
  for (let i = 0; i < SLOT_COUNT; i++) {
    const raw = await new Promise<string | null>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(slotKey(i));
        req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (!raw) continue;
    const parsed = parseSave(raw);
    if (!parsed) continue;
    const existingRaw = (() => {
      try { return typeof localStorage !== 'undefined' ? localStorage.getItem(slotKey(i)) : null; } catch { return null; }
    })();
    const existing = parseSave(existingRaw);
    if (!existing || (parsed.time ?? 0) > (existing.time ?? 0)) {
      memCache.set(i, parsed);
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(slotKey(i), raw);
          if (i === 0) localStorage.setItem(LEGACY_KEY, raw);
        }
      } catch { /* noop */ }
      restored++;
    }
  }
  return restored;
}

export function migrateSave(raw: SaveData): SaveData {
  const s = raw;
  s.schema = SAVE_SCHEMA;
  s.box ??= [];
  s.items ??= {};
  s.flags ??= {};
  s.dex ??= {};
  s.ball ??= 'capsule';
  s.money ??= 1000;
  s.tod ??= 0.14;
  s.time ??= 0;
  s.zone ??= 'town';
  s.x ??= -1;
  s.z ??= -1;
  s.partyPresets ??= [null, null, null];
  s.tutorials ??= {};
  s.stats ??= {};
  if (s.waypoint === undefined) s.waypoint = null;
  return s;
}

function parseSave(raw: string | null): SaveData | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as SaveData;
    if (s.v !== 1 || !Array.isArray(s.party) || s.party.length === 0) return null;
    return migrateSave(s);
  } catch {
    return null;
  }
}

/** 既存の単一セーブがあればスロット 0 へ自動移行する */
function migrateLegacy(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (localStorage.getItem(slotKey(0))) return;
    const old = localStorage.getItem(LEGACY_KEY);
    if (old && parseSave(old)) localStorage.setItem(slotKey(0), old);
  } catch { /* ストレージ不可環境は無視 */ }
}

export function getActiveSlot(): number {
  migrateLegacy();
  try {
    if (typeof localStorage === 'undefined') return 0;
    const n = Number(localStorage.getItem(ACTIVE_KEY) ?? '0');
    return Number.isInteger(n) && n >= 0 && n < SLOT_COUNT ? n : 0;
  } catch {
    return 0;
  }
}

export function setActiveSlot(slot: number): void {
  const s = Math.max(0, Math.min(SLOT_COUNT - 1, Math.floor(slot)));
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(ACTIVE_KEY, String(s)); } catch { /* noop */ }
}

export function loadSave(slot = getActiveSlot()): SaveData | null {
  migrateLegacy();
  if (memCache.has(slot)) {
    const cached = memCache.get(slot);
    if (cached) return JSON.parse(JSON.stringify(cached)) as SaveData;
  }
  try {
    if (typeof localStorage === 'undefined') return null;
    const primary = parseSave(localStorage.getItem(slotKey(slot)));
    if (primary) return primary;
    // 主スロットが破損していたら .bak から自動復旧
    const backup = parseSave(localStorage.getItem(backupSlotKey(slot)));
    if (backup) {
      const recovered = JSON.stringify(backup);
      memCache.set(slot, backup);
      localStorage.setItem(slotKey(slot), recovered);
      if (slot === 0) localStorage.setItem(LEGACY_KEY, recovered);
      return JSON.parse(recovered) as SaveData;
    }
    return null;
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
    s.schema = SAVE_SCHEMA;
    const raw = JSON.stringify(s);
    memCache.set(slot, parseSave(raw));
    if (typeof localStorage !== 'undefined') {
      const prev = localStorage.getItem(slotKey(slot));
      if (prev && parseSave(prev)) {
        try { localStorage.setItem(backupSlotKey(slot), prev); } catch { /* quota noop */ }
      }
      localStorage.setItem(slotKey(slot), raw);
      if (slot === 0) localStorage.setItem(LEGACY_KEY, raw);
    }
    mirrorToIdb(slot, raw);
    return true;
  } catch {
    mirrorToIdb(slot, JSON.stringify(s));
    return false;
  }
}

export function clearSave(slot = getActiveSlot()): void {
  memCache.delete(slot);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(slotKey(slot));
      localStorage.removeItem(backupSlotKey(slot));
      if (slot === 0) localStorage.removeItem(LEGACY_KEY);
    }
  } catch { /* 消せなくても 困らない */ }
  mirrorToIdb(slot, null);
}

export function exportSaveJson(s: SaveData): string {
  return JSON.stringify(s, null, 2);
}

export function importSaveJson(raw: string): SaveData | null {
  return parseSave(raw.trim());
}

export function newSave(starter: string, level: number, zone: string, x: number, z: number): SaveData {
  return {
    v: 1, schema: SAVE_SCHEMA, party: [{ species: starter, level, bond: 10 }], box: [], items: { capsule: 5, potion: 3 }, money: 1000,
    flags: {}, dex: { [starter]: 2 }, zone, x, z, tod: 0.14, time: 0, ball: 'capsule',
    ranch: [], ranchLastCollect: 0, arenaRating: 1000, arenaStreak: 0, replays: [], rogueBestFloor: 0,
    partyPresets: [null, null, null], waypoint: null, tutorials: {}, stats: {},
  };
}
