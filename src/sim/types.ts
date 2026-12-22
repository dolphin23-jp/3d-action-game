/**
 * タイプと相性表（18 タイプ）。前作（Samplegame/src/data/types.ts）と 同じ。
 */
export const TYPES = [
  'normal', 'fire', 'water', 'grass', 'electric', 'ice', 'fighting', 'poison', 'ground',
  'flying', 'psychic', 'bug', 'rock', 'ghost', 'dragon', 'dark', 'steel', 'fairy',
] as const;
export type TypeId = (typeof TYPES)[number];

export const TYPE_NAMES: Record<TypeId, string> = {
  normal: 'ノーマル', fire: 'ほのお', water: 'みず', grass: 'くさ', electric: 'でんき', ice: 'こおり',
  fighting: 'かくとう', poison: 'どく', ground: 'じめん', flying: 'ひこう', psychic: 'エスパー', bug: 'むし',
  rock: 'いわ', ghost: 'ゴースト', dragon: 'ドラゴン', dark: 'あく', steel: 'はがね', fairy: 'フェアリー',
};

export const TYPE_COLORS: Record<TypeId, string> = {
  normal: '#a8a090', fire: '#f07838', water: '#4890e8', grass: '#58b858', electric: '#f0c828', ice: '#78d0e0',
  fighting: '#c04830', poison: '#a050b8', ground: '#d0a858', flying: '#90a8f0', psychic: '#f05888', bug: '#a0b828',
  rock: '#b8a058', ghost: '#6858a0', dragon: '#7058d8', dark: '#685848', steel: '#a8b0c0', fairy: '#f0a0d0',
};

const SE: Partial<Record<TypeId, TypeId[]>> = {
  fire: ['grass', 'ice', 'bug', 'steel'], water: ['fire', 'ground', 'rock'], grass: ['water', 'ground', 'rock'],
  electric: ['water', 'flying'], ice: ['grass', 'ground', 'flying', 'dragon'],
  fighting: ['normal', 'ice', 'rock', 'dark', 'steel'], poison: ['grass', 'fairy'],
  ground: ['fire', 'electric', 'poison', 'rock', 'steel'], flying: ['grass', 'fighting', 'bug'],
  psychic: ['fighting', 'poison'], bug: ['grass', 'psychic', 'dark'], rock: ['fire', 'ice', 'flying', 'bug'],
  ghost: ['psychic', 'ghost'], dragon: ['dragon'], dark: ['psychic', 'ghost'], steel: ['ice', 'rock', 'fairy'],
  fairy: ['fighting', 'dragon', 'dark'],
};
const NVE: Partial<Record<TypeId, TypeId[]>> = {
  normal: ['rock', 'steel'], fire: ['fire', 'water', 'rock', 'dragon'], water: ['water', 'grass', 'dragon'],
  grass: ['fire', 'grass', 'poison', 'flying', 'bug', 'dragon', 'steel'], electric: ['electric', 'grass', 'dragon'],
  ice: ['fire', 'water', 'ice', 'steel'], fighting: ['poison', 'flying', 'psychic', 'bug', 'fairy'],
  poison: ['poison', 'ground', 'rock', 'ghost'], ground: ['grass', 'bug'], flying: ['electric', 'rock', 'steel'],
  psychic: ['psychic', 'steel'], bug: ['fire', 'fighting', 'poison', 'flying', 'ghost', 'steel', 'fairy'],
  rock: ['fighting', 'ground', 'steel'], ghost: ['dark'], dragon: ['steel'], dark: ['fighting', 'dark', 'fairy'],
  steel: ['fire', 'water', 'electric', 'steel'], fairy: ['fire', 'poison', 'steel'],
};
const IMMUNE: Partial<Record<TypeId, TypeId[]>> = {
  normal: ['ghost'], electric: ['ground'], fighting: ['ghost'], poison: ['steel'], ground: ['flying'],
  psychic: ['dark'], ghost: ['normal'], dragon: ['fairy'],
};

export function typeMultiplier(atk: TypeId, def: TypeId): number {
  if (IMMUNE[atk]?.includes(def)) return 0;
  if (SE[atk]?.includes(def)) return 2;
  if (NVE[atk]?.includes(def)) return 0.5;
  return 1;
}

/** 技のタイプ → 防御側のタイプ（1〜2 個）の相性倍率 */
export function effectiveness(atk: TypeId, defTypes: readonly TypeId[]): number {
  let m = 1;
  for (const d of defTypes) m *= typeMultiplier(atk, d);
  return m;
}
