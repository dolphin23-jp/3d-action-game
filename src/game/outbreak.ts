/**
 * 星晶異変（大量発生ワールドイベント）：ゲーム内約 8 分ごとに 4 種の異変が発生し、
 * 対象ゾーンに希少モンスター群と色違い出現率 3 倍のオーラ柱が出現する。
 */
import { hash2 } from '../sim/math';
import type { WildSpawn } from '../sim/state';
import type { SaveData } from './save';

export const OUTBREAK_INTERVAL_SEC = 480;
export const OUTBREAK_DURATION_SEC = 300;

export interface OutbreakTypeDef {
  kind: 'meteor_shower' | 'tempest_surge' | 'crimson_flare' | 'astral_outbreak';
  title: string;
  desc: string;
  zone: string;
  x: number;
  z: number;
  color: number;
  species: string[];
  level: number;
}

export const OUTBREAK_TYPES: OutbreakTypeDef[] = [
  {
    kind: 'meteor_shower', title: '流星群の降臨', desc: '星晶の欠片が降り注ぎ、竜・エスパー種が大量出現！',
    zone: 'ruins', x: 256, z: 256, color: 0xb682ff, species: ['hoshiryu', 'runemask', 'kintsugi'], level: 42,
  },
  {
    kind: 'tempest_surge', title: '雷嵐の涌出', desc: '激しい嵐とともに高速の雷・鳥種が群れをなす！',
    zone: 'harbor', x: 192, z: 185, color: 0x58e2ff, species: ['narukamo', 'hikarimai', 'kazamidori'], level: 26,
  },
  {
    kind: 'crimson_flare', title: '紅蓮の噴湧', desc: '熱波が吹き上がり、炎・鋼の希少種が集結！',
    zone: 'volcano', x: 192, z: 192, color: 0xff6b3d, species: ['enzan', 'hibanagiri', 'yunohana'], level: 40,
  },
  {
    kind: 'astral_outbreak', title: '星天の大発生', desc: '天空の星霧が満ち、色違い率 3 倍の神秘の群れが現れる！',
    zone: 'field', x: 260, z: 220, color: 0xffe46b, species: ['kumotatsu', 'ginsetsu', 'shiroganezuru'], level: 22,
  },
];

export function outbreakByKind(kind: string): OutbreakTypeDef | undefined {
  return OUTBREAK_TYPES.find((o) => o.kind === kind);
}

/** 8 分ごとに決定論的に異変を更新（期限切れなら消去） */
export function maybeSpawnOutbreak(save: SaveData, force = false): OutbreakTypeDef | null {
  const now = save.time;
  if (!force && save.outbreak && save.outbreak.expiresAt > now) {
    return outbreakByKind(save.outbreak.kind) ?? null;
  }
  const slot = Math.floor(now / OUTBREAK_INTERVAL_SEC);
  const phase = now % OUTBREAK_INTERVAL_SEC;
  if (!force && (slot < 1 || phase >= OUTBREAK_DURATION_SEC)) {
    save.outbreak = undefined;
    return null;
  }
  const pick = OUTBREAK_TYPES[hash2(slot, Math.max(1, save.money % 997), 421) % OUTBREAK_TYPES.length];
  save.outbreak = {
    id: `ob_${slot}_${pick.kind}`,
    kind: pick.kind,
    zone: pick.zone,
    species: [...pick.species],
    expiresAt: force ? now + OUTBREAK_DURATION_SEC : slot * OUTBREAK_INTERVAL_SEC + OUTBREAK_DURATION_SEC,
  };
  return pick;
}

/** 対象ゾーンに注入する大量発生用の追加群れデータ */
export function outbreakHerdsForZone(save: SaveData, zoneId: string): WildSpawn[] {
  const ob = save.outbreak;
  if (!ob || ob.zone !== zoneId || ob.expiresAt <= save.time) return [];
  const def = outbreakByKind(ob.kind);
  if (!def) return [];
  return ob.species.map((sid, i) => ({
    species: sid,
    level: def.level,
    x: def.x + Math.cos(i * 2.1) * 7,
    z: def.z + Math.sin(i * 2.1) * 7,
    group: 900 + i,
    behavior: 'territorial',
  }));
}

export function outbreakSummary(save: SaveData): string {
  const ob = save.outbreak;
  if (!ob || ob.expiresAt <= save.time) return '現在は静穏（約8分ごとに異変発生）';
  const def = outbreakByKind(ob.kind);
  const left = Math.max(0, Math.round(ob.expiresAt - save.time));
  return `${def?.title ?? ob.kind}（${ob.zone} / 残り ${left}秒・色違い率3倍）`;
}

const NOCTURNAL_SPAWNS: Record<string, { species: string; level: number; x: number; z: number }[]> = {
  field: [
    { species: 'kageegitsune', level: 16, x: 245, z: 240 },
    { species: 'yomiakari', level: 18, x: 262, z: 228 },
  ],
  harbor: [
    { species: 'kagegatana', level: 26, x: 180, z: 192 },
    { species: 'bonbori', level: 24, x: 204, z: 184 },
  ],
  mist: [
    { species: 'tekage', level: 36, x: 190, z: 190 },
    { species: 'yomiakari', level: 38, x: 206, z: 202 },
  ],
  ruins: [
    { species: 'oboromusha', level: 44, x: 244, z: 248 },
    { species: 'runemask', level: 46, x: 268, z: 256 },
  ],
  snow: [
    { species: 'ginsetsu', level: 34, x: 188, z: 192 },
  ],
  volcano: [
    { species: 'kagegatana', level: 40, x: 186, z: 198 },
  ],
};

/** 夜間（nightFrac > 0.55）にだけ現れる希少夜行性モンスター群 */
export function nocturnalHerdsForZone(zoneId: string, nightFrac: number): WildSpawn[] {
  if (nightFrac <= 0.55) return [];
  const defs = NOCTURNAL_SPAWNS[zoneId];
  if (!defs) return [];
  return defs.map((d, i) => ({
    species: d.species,
    level: d.level,
    x: d.x,
    z: d.z,
    group: 950 + i,
    behavior: 'territorial',
  }));
}

