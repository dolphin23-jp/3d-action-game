// TypeScript の 道具を 1 つに まとめて Node で 動かす（例: node tools/dev/run.mjs tools/dev/bench.mts）
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { basename } from 'node:path';

const [entry, ...rest] = process.argv.slice(2);
if (!entry) { console.error('使い方: node tools/dev/run.mjs <file.mts> [引数…]'); process.exit(2); }
mkdirSync('tmp', { recursive: true });
const out = `tmp/${basename(entry).replace(/\.m?ts$/, '')}.mjs`;
const b = spawnSync('npx', ['rolldown', entry, '--platform=node', '--format=esm', '-o', out, '--log-level=warn'], { stdio: 'inherit' });
if (b.status !== 0) process.exit(b.status ?? 1);
const r = spawnSync('node', [out, ...rest], { stdio: 'inherit' });
process.exit(r.status ?? 1);
