// 画面の 自動確認：ビルドした 物を 立ち上げ、ブラウザーで 開いて 操作し、画像を tmp/shots/ に 残す。
//   npm run build && npm run shot
// 調べる こと：エラーなく 起動する／歩ける／野生と 戦いが 始まる／技・回避・交代が 計算に 届く。
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

// Playwright は 計測用の 道具で、この リポジトリの 依存には 入れていない（環境に 入っている 物を 使う）
const { chromium } = createRequire(import.meta.url)('playwright');

const PORT = 4173;
const BASE = `http://localhost:${PORT}/3d-action-game/`;
const OUT = 'tmp/shots';
mkdirSync(OUT, { recursive: true });

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const stop = () => { try { server.kill(); } catch { /* すでに 止まっている */ } };
process.on('exit', stop);
process.on('uncaughtException', (e) => { console.error(e); stop(); process.exit(1); });
process.on('unhandledRejection', (e) => { console.error(e); stop(); process.exit(1); });

async function waitServer() {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(BASE); if (r.ok) return; } catch { /* まだ */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('サーバーが 立ち上がらない');
}

const problems = [];
const check = (ok, what) => { console.log(`${ok ? '○' : '×'} ${what}`); if (!ok) problems.push(what); };

await waitServer();
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  for (const [name, viewport] of [['ipad', { width: 1180, height: 820 }], ['iphone', { width: 844, height: 390 }]]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1, hasTouch: true });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`${BASE}?auto=1&seed=7`);
    await page.waitForFunction(() => window.__game && window.__game.world.frame > 30, null, { timeout: 60000 });
    await page.screenshot({ path: `${OUT}/${name}-1-start.png` });

    // 歩く
    const p0 = await page.evaluate(() => ({ x: window.__game.world.trainer.x, z: window.__game.world.trainer.z }));
    await page.keyboard.down('KeyW');
    await page.waitForFunction((f) => window.__game.world.frame > f + 90, await page.evaluate(() => window.__game.world.frame));
    await page.keyboard.up('KeyW');
    const p1 = await page.evaluate(() => ({ x: window.__game.world.trainer.x, z: window.__game.world.trainer.z }));
    check(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 3, `${name}: 主人公が 歩ける（${Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(1)}m）`);

    // 野生の 群れの そばへ 移して、戦いを 始める
    await page.evaluate(() => {
      const w = window.__game.world;
      const e = w.actors.find((a) => a.side !== 0 && a.onField && a.behavior === 'territorial' && !a.boss);
      w.trainer.x = e.x - 6; w.trainer.z = e.z - 6;
      const act = w.playerActive(); act.x = e.x - 5; act.z = e.z - 5;
    });
    await page.waitForFunction(() => window.__game.world.mode === 'battle', null, { timeout: 20000 });
    check(true, `${name}: 野生に 近づくと 切れ目なく 戦いに なる`);
    await page.waitForFunction(() => window.__game.targetId >= 0, null, { timeout: 10000 });

    // 技・通常攻撃・回避
    const frame = () => page.evaluate(() => window.__game.world.frame);
    const press = async (code, frames = 6) => { await page.keyboard.down(code); const f = await frame(); await page.waitForFunction((x) => window.__game.world.frame > x, f + frames); await page.keyboard.up(code); };
    await press('KeyU');
    const s1 = await page.evaluate(() => { const a = window.__game.world.playerActive(); return { state: a.state, cd: a.cd[0] }; });
    check(s1.cd > 0, `${name}: 技 1 が 出て、クールダウンに 入る`);
    await page.waitForFunction(() => window.__game.world.playerActive().state === 'idle', null, { timeout: 10000 });
    await press('KeyJ', 20);
    await page.screenshot({ path: `${OUT}/${name}-2-battle.png` });
    await page.waitForFunction(() => window.__game.world.playerActive().state === 'idle', null, { timeout: 10000 }).catch(() => {});
    const d0 = await page.evaluate(() => window.__game.world.playerActive().dodges);
    await press('KeyK');
    const d1 = await page.evaluate(() => window.__game.world.playerActive().dodges);
    check(d1 < d0, `${name}: 回避が 出る`);

    // 交代
    const a0 = await page.evaluate(() => window.__game.world.playerActive().species.id);
    await page.waitForFunction(() => { const a = window.__game.world.playerActive(); return a.state === 'idle' && window.__game.world.playerSide().swapCd <= 0; }, null, { timeout: 15000 });
    await press('KeyQ');
    const a1 = await page.evaluate(() => window.__game.world.playerActive().species.id);
    check(a0 !== a1, `${name}: 交代できる（${a0} → ${a1}）`);

    // タッチの ボタン（こうげき）
    await page.waitForFunction(() => window.__game.world.playerActive().state === 'idle', null, { timeout: 10000 });
    const box = await page.locator('.btn').first().boundingBox();
    const f0 = await frame();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForFunction((x) => window.__game.world.frame > x + 4, f0);
    await page.waitForFunction((x) => window.__game.world.frame > x + 240, f0);
    await page.screenshot({ path: `${OUT}/${name}-3-later.png` });

    // メニュー
    await page.keyboard.press('Escape');
    await page.waitForSelector('.menu.show');
    await page.screenshot({ path: `${OUT}/${name}-4-menu.png` });
    await page.keyboard.press('Escape');

    const info = await page.evaluate(() => { const g = window.__game; return { ...g.scene.stats(), frame: g.world.frame, mode: g.world.mode }; });
    console.log(`  ${name}: 描画 ${info.calls} 回、${(info.tris / 1000).toFixed(0)}k 三角形（ここの 速さは ソフトウェア描画なので 参考に ならない）`);
    check(errors.length === 0, `${name}: エラーが 出ていない${errors.length ? ' → ' + errors.slice(0, 3).join(' / ') : ''}`);
    await page.close();
  }
} finally {
  await browser.close();
  stop();
}
if (problems.length) { console.error(`\n不合格 ${problems.length} 件`); process.exit(1); }
console.log('\nすべて 合格');
