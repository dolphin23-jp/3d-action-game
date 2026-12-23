// 画面の 自動確認：ビルドした 物を 立ち上げ、ブラウザーで 開いて 操作し、画像を tmp/shots/ に 残す。
//   npm run build && npm run shot
// 調べる こと：はじめから（相棒を えらぶ）→ 町で 話す・買う → 門を 出る → つづきから、
// 野生との 戦い（技・回避・交代・捕獲）、試練の主との 勝負、エラーが 出ていない こと。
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
const watch = (page) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  return errors;
};
const frame = (page) => page.evaluate(() => window.__game.world.frame);
const press = async (page, code, frames = 6) => {
  await page.keyboard.down(code);
  const f = await frame(page);
  await page.waitForFunction((x) => window.__game.world.frame > x, f + frames);
  await page.keyboard.up(code);
};
/** 主人公を、その 役の 人の 前へ 移す */
const standBy = (page, role) => page.evaluate((r) => {
  const g = window.__game, p = g.zone.people.find((q) => q.role === r);
  const a = (p.face * Math.PI) / 180;
  g.world.trainer.x = p.x + Math.sin(a) * 1.7; g.world.trainer.z = p.z + Math.cos(a) * 1.7;
  return p.name;
}, role);
const talkOpen = (page) => page.waitForSelector('.dlg.show', { timeout: 20000 });
/** 会話を 最後まで 送る（えらぶ 場面か、閉じる まで） */
const talkThrough = async (page) => {
  for (let i = 0; i < 12; i++) {
    if (await page.evaluate(() => !window.__game.dlg.open || !!document.querySelector('.dlg .opts button'))) return;
    await page.waitForTimeout(260);
    await page.keyboard.press('Enter');
  }
};

try {
  // ── 1. はじめから：相棒を えらぶ → 町 → 門を 出る → つづきから ──
  {
    const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1, hasTouch: true });
    const errors = watch(page);
    await page.goto(`${BASE}?seed=7`);
    await page.waitForSelector('#title-btns button', { timeout: 120000 });
    await page.screenshot({ path: `${OUT}/new-1-title.png` });
    check((await page.locator('#title-btns button').count()) === 1, 'はじめて：タイトルに「はじめる」だけが 出る');
    await page.locator('#title-btns button').first().click();
    await page.waitForSelector('.menu.show .pick .card');
    await page.screenshot({ path: `${OUT}/new-2-starter.png` });
    check((await page.locator('.menu.show .pick .card').count()) === 3, 'はじめて：相棒の 候補が 3 匹 出る');
    await page.locator('.menu.show .pick .card button').nth(1).click();
    await talkOpen(page);
    await page.screenshot({ path: `${OUT}/new-3-intro.png` });
    await talkThrough(page);
    await page.waitForFunction(() => !window.__game.dlg.open && window.__game.world.frame > 20, null, { timeout: 60000 });
    const st = await page.evaluate(() => { const g = window.__game; return { zone: g.zone.def.id, lead: g.world.playerActive().species.id, lv: g.world.playerActive().level, balls: g.world.ballCount }; });
    check(st.zone === 'town' && st.lead === 'hokuchi' && st.lv === 5 && st.balls === 5, `はじめて：えらんだ 相棒（${st.lead} Lv${st.lv}）と 町から 始まる`);
    await page.screenshot({ path: `${OUT}/new-4-town.png` });

    const p0 = await page.evaluate(() => ({ x: window.__game.world.trainer.x, z: window.__game.world.trainer.z }));
    await press(page, 'KeyW', 90);
    const p1 = await page.evaluate(() => ({ x: window.__game.world.trainer.x, z: window.__game.world.trainer.z }));
    check(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 3, `町：主人公が 歩ける（${Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(1)}m）`);

    // 回復
    await page.evaluate(() => { const a = window.__game.world.playerActive(); a.hp = 1; });
    await standBy(page, 'heal');
    await page.waitForFunction(() => window.__game.ctx.talk !== null, null, { timeout: 20000 });
    await page.keyboard.press('KeyJ');
    await talkOpen(page);
    await page.screenshot({ path: `${OUT}/new-5-heal.png` });
    await talkThrough(page);
    await page.waitForFunction(() => !window.__game.dlg.open);
    check(await page.evaluate(() => { const a = window.__game.world.playerActive(); return a.hp === a.maxHp; }), '町：いやしの 家で 全回復する');

    // 店
    await standBy(page, 'shop');
    await page.waitForFunction(() => window.__game.ctx.talk !== null, null, { timeout: 20000 });
    await page.keyboard.press('Enter');
    await talkOpen(page);
    await talkThrough(page);
    await page.waitForSelector('.menu.show .card');
    await page.screenshot({ path: `${OUT}/new-6-shop.png` });
    await page.locator('.menu.show .card button').first().click();
    const shop = await page.evaluate(() => ({ money: window.__game.save.money, capsule: window.__game.save.items.capsule, balls: window.__game.world.ballCount }));
    check(shop.money === 800 && shop.capsule === 6 && shop.balls === 6, `町：店で カプセルを 買える（所持金 ${shop.money}、カプセル ${shop.capsule}）`);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !window.__game.hud.menuOpen);

    // 預かり所・ハカセ
    await standBy(page, 'box');
    await page.waitForFunction(() => window.__game.ctx.talk !== null, null, { timeout: 20000 });
    await page.keyboard.press('Enter');
    await talkOpen(page);
    await talkThrough(page);
    await page.waitForSelector('.menu.show .card');
    check(true, '町：預かり所が 開く');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !window.__game.hud.menuOpen);

    // メニュー（手持ち・ずかん）
    await page.keyboard.press('Escape');
    await page.waitForSelector('.menu.show .tabs');
    await page.screenshot({ path: `${OUT}/new-7-menu.png` });
    await page.locator('.menu.show .tabs button').nth(2).click();
    await page.waitForSelector('.menu.show .dex');
    await page.screenshot({ path: `${OUT}/new-8-dex.png` });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !window.__game.hud.menuOpen);

    // 門を 出る
    await page.evaluate(() => { const g = window.__game, e = g.zone.exits[0]; g.world.trainer.x = e.x; g.world.trainer.z = e.z; });
    await page.waitForFunction(() => window.__game.zone.def.id === 'field' && window.__game.world.frame > 30, null, { timeout: 120000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/new-9-field.png` });
    check(true, '町の 門を 出ると、フィールドへ 切りかわる');
    check(await page.evaluate(() => window.__game.world.mode === 'explore' && window.__game.world.playerActive().species.id === 'hokuchi'), 'フィールド：手持ちを 引きついで いる');

    // つづきから
    await page.reload();
    await page.waitForSelector('#title-btns button', { timeout: 120000 });
    check((await page.locator('#title-btns button').count()) === 2, 'セーブ：タイトルに「つづきから」が 出る');
    await page.locator('#title-btns button').first().click();
    await page.waitForFunction(() => window.__game.world.frame > 20, null, { timeout: 60000 });
    const cont = await page.evaluate(() => { const g = window.__game; return { zone: g.zone.def.id, lead: g.world.playerActive().species.id, money: g.save.money, capsule: g.world.ballCount }; });
    check(cont.zone === 'field' && cont.lead === 'hokuchi' && cont.money === 800 && cont.capsule === 6, `セーブ：つづきから 同じ 場所・手持ち・持ち物で 始まる（${cont.zone}）`);
    check(errors.length === 0, `はじめから：エラーが 出ていない${errors.length ? ' → ' + errors.slice(0, 3).join(' / ') : ''}`);
    await page.close();
  }

  // ── 2. 野生との 戦いと 捕獲（きまった 手持ち。セーブは 書かない） ──
  for (const [name, viewport] of [['ipad', { width: 1180, height: 820 }], ['iphone', { width: 844, height: 390 }]]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1, hasTouch: true });
    const errors = watch(page);
    await page.goto(`${BASE}?auto=1&seed=7&party=test&zone=field`);
    await page.waitForFunction(() => window.__game && window.__game.world.frame > 30, null, { timeout: 120000 });
    await page.evaluate(() => { const g = window.__game; g.scene.opts.quality = 'high'; g.scene.applyOptions(); });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${OUT}/${name}-1-start.png` });
    const info0 = await page.evaluate(() => window.__game.scene.stats());

    // 野生の 群れの そばへ 移して、戦いを 始める
    await page.evaluate(() => {
      const w = window.__game.world;
      const e = w.actors.find((a) => a.side !== 0 && a.onField && a.behavior === 'territorial' && !a.boss && a.level >= 6);
      w.trainer.x = e.x - 6; w.trainer.z = e.z - 6;
      const act = w.playerActive(); act.x = e.x - 5; act.z = e.z - 5;
    });
    await page.waitForFunction(() => window.__game.world.mode === 'battle', null, { timeout: 20000 });
    check(true, `${name}: 野生に 近づくと 切れ目なく 戦いに なる`);
    await page.waitForFunction(() => window.__game.targetId >= 0, null, { timeout: 10000 });

    await press(page, 'KeyU');
    const s1 = await page.evaluate(() => { const a = window.__game.world.playerActive(); return { state: a.state, cd: a.cd[0] }; });
    check(s1.cd > 0, `${name}: 技 1 が 出て、クールダウンに 入る`);
    await page.waitForFunction(() => window.__game.world.playerActive().state === 'idle', null, { timeout: 10000 });
    await press(page, 'KeyJ', 20);
    await page.screenshot({ path: `${OUT}/${name}-2-battle.png` });
    await page.waitForFunction(() => window.__game.world.playerActive().state === 'idle', null, { timeout: 10000 }).catch(() => {});
    const d0 = await page.evaluate(() => window.__game.world.playerActive().dodges);
    await press(page, 'KeyK');
    const d1 = await page.evaluate(() => window.__game.world.playerActive().dodges);
    check(d1 < d0, `${name}: 回避が 出る`);

    const a0 = await page.evaluate(() => window.__game.world.playerActive().species.id);
    await page.waitForFunction(() => { const a = window.__game.world.playerActive(); return a.state === 'idle' && window.__game.world.playerSide().swapCd <= 0; }, null, { timeout: 15000 });
    await press(page, 'KeyQ');
    const a1 = await page.evaluate(() => window.__game.world.playerActive().species.id);
    check(a0 !== a1, `${name}: 交代できる（${a0} → ${a1}）`);

    // タッチの ボタン（こうげき）
    await page.waitForFunction(() => window.__game.world.playerActive().state === 'idle', null, { timeout: 10000 });
    const box = await page.locator('.btn').first().boundingBox();
    const f0 = await frame(page);
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForFunction((x) => window.__game.world.frame > x + 4, f0);

    // 捕獲：弱らせて、カプセルを 投げる（入るまで 何度か）
    const n0 = await page.evaluate(() => window.__game.world.sides[0].party.length);
    let caught = false;
    for (let i = 0; i < 6 && !caught; i++) {
      const ok = await page.evaluate(() => {
        const w = window.__game.world;
        let any = false;
        for (const a of w.actors) if (a.side !== 0 && w.alive(a) && w.isEngaged(a)) { a.hp = 1; any = true; }
        return any;
      });
      if (!ok) break;
      await page.waitForFunction(() => window.__game.world.balls.length === 0, null, { timeout: 30000 });
      await press(page, 'KeyR', 3);
      if (i === 0) { await page.waitForTimeout(900); await page.screenshot({ path: `${OUT}/${name}-3-capsule.png` }); }
      await page.waitForFunction(() => window.__game.world.balls.length === 0, null, { timeout: 30000 });
      caught = await page.evaluate((n) => window.__game.world.sides[0].party.length > n, n0);
    }
    check(caught, `${name}: カプセルで 捕まえて、手持ちに 加わる`);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${OUT}/${name}-4-caught.png` });

    // メニュー
    await page.keyboard.press('Escape');
    await page.waitForSelector('.menu.show');
    await page.screenshot({ path: `${OUT}/${name}-5-menu.png` });
    await page.keyboard.press('Escape');

    console.log(`  ${name}: 描画 ${info0.calls} 回、${(info0.tris / 1000).toFixed(0)}k 三角形（はじめの 場所。ここの 速さは ソフトウェア描画なので 参考に ならない）`);
    check(errors.length === 0, `${name}: エラーが 出ていない${errors.length ? ' → ' + errors.slice(0, 3).join(' / ') : ''}`);
    await page.close();
  }

  // ── 3. 試練の主（話しかけて 始める 勝負） ──
  {
    const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1, hasTouch: true });
    const errors = watch(page);
    await page.goto(`${BASE}?auto=1&seed=7&party=test&zone=town`);
    await page.waitForFunction(() => window.__game && window.__game.world.frame > 30, null, { timeout: 120000 });
    await standBy(page, 'leader');
    await page.waitForFunction(() => window.__game.ctx.talk !== null, null, { timeout: 20000 });
    await page.keyboard.press('KeyJ');
    await talkOpen(page);
    await talkThrough(page);
    await page.waitForSelector('.dlg .opts button');
    await page.screenshot({ path: `${OUT}/trial-1-ask.png` });
    await page.locator('.dlg .opts button').first().click();
    await page.waitForFunction(() => window.__game.world.npcBattle >= 0 && window.__game.world.mode === 'battle', null, { timeout: 20000 });
    check(true, '試練：話しかけて「いどむ」を えらぶと、勝負が 始まる');
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${OUT}/trial-2-battle.png` });
    // 相手を 倒した ことに して、勝った あとの 処理を 確かめる
    for (let i = 0; i < 8; i++) {
      const done = await page.evaluate(() => {
        const w = window.__game.world;
        if (w.npcBattle < 0) return true;
        for (const id of w.sides[w.npcs[w.npcBattle].side].party) { const a = w.actors[id]; if (!a.fainted && a.onField) a.hp = 1; }
        return false;
      });
      if (done) break;
      // 勝った あとは 会話で 計算が 止まるので、フレームでは なく 時間で 待つ
      for (const code of ['KeyJ', 'KeyU']) { await page.keyboard.down(code); await page.waitForTimeout(700); await page.keyboard.up(code); }
    }
    await page.waitForFunction(() => window.__game.save.flags.badge_wakaba === 1, null, { timeout: 60000 }).catch(() => {});
    const won = await page.evaluate(() => ({ badge: window.__game.save.flags.badge_wakaba, money: window.__game.save.money }));
    check(won.badge === 1 && won.money === 2500, `試練：勝つと「わかばの あかし」と 賞金（所持金 ${won.money}）`);
    await page.waitForSelector('.dlg.show', { timeout: 20000 }).catch(() => {});
    await page.screenshot({ path: `${OUT}/trial-3-won.png` });
    check(errors.length === 0, `試練：エラーが 出ていない${errors.length ? ' → ' + errors.slice(0, 3).join(' / ') : ''}`);
    await page.close();
  }
} finally {
  await browser.close();
  stop();
}
if (problems.length) { console.error(`\n不合格 ${problems.length} 件`); process.exit(1); }
console.log('\nすべて 合格');
