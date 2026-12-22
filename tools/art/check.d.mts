// check.mjs の型（tests/art_check.test.ts が TypeScript から読むため）。中身は check.mjs。

export type Level = 'ok' | 'warn' | 'fail';
export type Verdict = 'pass' | 'warn' | 'fail' | 'pending';

/** 検査 1 件の結果。code は検査の符号（triangles・foot・parts など） */
export interface CheckItem {
  level: Level;
  code: string;
  message: string;
}

/** 発注書（YAML を読んだもの）。項目は art/jobs/README.md */
export interface JobSpec {
  id?: string;
  kind?: string;
  status?: string;
  size_class?: string;
  height_m?: number;
  hover_m?: number;
  archetype?: string;
  parts?: readonly string[];
  sockets?: readonly string[];
  route?: string;
  boss?: boolean;
  tri_max?: number;
  texture_max?: number;
  [key: string]: unknown;
}

export interface ModelStats {
  bytes: number;
  triangles: number;
  textures: { name: string; format: string | null; width: number; height: number }[];
  materials: number;
  bounds: { min: number[]; max: number[] } | null;
  height: number | null;
  nodes: string[];
  animations: string[];
  skinned: boolean;
}

export interface ModelResult {
  verdict: Exclude<Verdict, 'pending'>;
  items: CheckItem[];
  stats: ModelStats | null;
}

export interface AssetResult {
  id: string;
  job?: string;
  kind: string | null;
  status: string | null;
  file: string;
  verdict: Verdict;
  items: CheckItem[];
  stats?: ModelStats | null;
}

export interface Report {
  results: AssetResult[];
  summary: { total: number; pass: number; warn: number; fail: number; pending: number };
}

export const STATUSES: string[];
export const KINDS: string[];
export const MODEL_DIR: Record<string, string>;
export const SIZE_CLASSES: string[];
export const ARCHETYPES: string[];
export const ROUTES: string[];
export const TYPE_IDS: string[];
export const SOCKET_NAMES: string[];
export const ANIMATION_NAMES: string[];
export const LIMITS: {
  fileBytes: number;
  fileBytesBoss: number;
  maxTextures: number;
  monster: Record<string, { tris: number; tex: number }>;
  bossTris: number;
  character: { tris: number; tex: number };
  prop: { tris: number; tex: number };
  building: { tris: number; tex: number };
  fallback: { tris: number; tex: number };
};
export const TOLERANCE: { height: number; foot: number; hover: number; centerX: number; centerZ: number; trs: number };
export const REPO_ROOT: string;

export function isValidName(name: unknown): boolean;
export function parseGlb(bytes: Uint8Array): { json: any; bin: Uint8Array | null; length: number };
export function imageSize(bytes: Uint8Array): { format: string; width: number; height: number } | null;
export function inspectGlb(bytes: Uint8Array): any;
export function limitsFor(spec: JobSpec | null): { tris: number; tex: number; fileBytes: number; label: string };
export function checkModel(bytes: Uint8Array, spec?: JobSpec | null, opts?: { fileName?: string }): ModelResult;
export function validateJob(job: unknown, fileName?: string): CheckItem[];
export function checkLedgerEntry(job: JobSpec, entry: unknown): CheckItem[];
export function readJob(path: string): JobSpec;
export function modelsOf(job: JobSpec): { id: string; path: string; spec: JobSpec }[];
export function checkAll(root?: string): Report;
export function checkFile(glbPath: string, jobPath?: string): Report;
export function formatReport(report: Report): string;
export function main(argv: string[], out?: (text: string) => void): number;
