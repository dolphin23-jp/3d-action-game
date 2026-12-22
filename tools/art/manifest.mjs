// public/models/ に ある .glb の 一覧を public/models/manifest.json に 書き出す。
// ゲームと 一覧ページは、これを 読んで「納品ずみの モデル」を 知る（無い 物を 取りに 行かない）。
// npm run dev / npm run build の 前に 自動で 走る。
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = 'public/models';
const models = [];
if (existsSync(ROOT)) {
  for (const dir of readdirSync(ROOT).sort()) {
    const d = join(ROOT, dir);
    if (!statSync(d).isDirectory()) continue;
    for (const f of readdirSync(d).sort()) {
      if (!f.endsWith('.glb')) continue;
      models.push({ kind: dir, id: f.slice(0, -4), path: `models/${dir}/${f}`, bytes: statSync(join(d, f)).size });
    }
  }
}
mkdirSync(ROOT, { recursive: true });
writeFileSync(join(ROOT, 'manifest.json'), `${JSON.stringify({ models }, null, 2)}\n`);
console.log(`モデルの 一覧: ${models.length} 個`);
