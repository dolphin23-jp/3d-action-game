// make_fixture.mjs の型（tests/art_check.test.ts が TypeScript から読むため）。中身は make_fixture.mjs。

import type { JobSpec } from './check.mjs';

export interface FixtureOptions {
  bodySubdiv?: number;
  rootTranslation?: number[];
  rootRotation?: number[];
  rootScale?: number[];
  geomScale?: number;
  hover?: number;
  omit?: string[];
  rename?: Record<string, string>;
  textureSize?: number;
  normalMap?: boolean;
  metallicRoughnessMap?: boolean;
  mouthZ?: number;
}

export interface Fixture {
  /** ファイル名（拡張子なし） */
  name: string;
  /** 何の例か */
  about: string;
  /** 当てる発注書 */
  job: 'biped' | 'floater';
  opts: FixtureOptions;
  /** 不合格になるはずの検査の符号 */
  fail: string[];
  /** 注意になるはずの検査の符号 */
  warn: string[];
}

export class GlbBuilder {
  json: any;
  addView(bytes: Uint8Array, target?: number): number;
  addAccessor(array: Float32Array | Uint16Array | Uint32Array, type: 'SCALAR' | 'VEC2' | 'VEC3', componentType: number, target?: number, minMax?: boolean): number;
  addBoxMesh(name: string, center: number[], size: number[], subdiv?: number, material?: number): number;
  addTexture(png: Uint8Array, name: string): number;
  addNode(node: Record<string, unknown>, parent?: number): number;
  build(): Uint8Array;
}

export const FIXTURE_JOB: Readonly<JobSpec>;
export const FIXTURE_JOB_FLOATER: Readonly<JobSpec>;
export const FIXTURES: Fixture[];

export function makePng(width: number, height: number, rgb?: number[]): Uint8Array;
export function buildFixtureGlb(opts?: FixtureOptions): Uint8Array;
export function jobFor(fixture: Fixture): Readonly<JobSpec>;
/** リポジトリの tmp/ の下に作業フォルダを作る */
export function makeWorkDir(prefix?: string): string;
/** files（root からのパス → 中身）を書き出して root を返す */
export function writeTree(root: string, files: Record<string, string | Uint8Array>): string;
/** 作業フォルダを消す（tmp/ の下だけ） */
export function removeWorkDir(dir: string): void;
export function writeFixtures(dir: string): (Omit<Fixture, 'opts'> & { opts: FixtureOptions | null; path: string; jobPath: string })[];
