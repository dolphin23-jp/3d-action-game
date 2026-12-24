import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MOVES, SPECIES, expForLevel, expGain, knownMoves, movesAtLevel, shakeChance, catchValue } from '../src/sim/defs';
import { simulateBattle } from '../src/sim/headless';
import { BTN, type InputFrame, type PartyMember, type SimEvent } from '../src/sim/state';
import { TUNE } from '../src/sim/tuning';
import { effectiveness, typeMultiplier } from '../src/sim/types';
import { World, arenaGround } from '../src/sim/world';
import { buildZone } from '../src/world/zone';
import { TEST_PARTY, ZONE_FIELD } from '../src/world/zones';

const team = (...ids: string[]): PartyMember[] => ids.map((species) => ({ species, level: 20 }));

describe('データ', () => {
  it('種族の 技は すべて 定義されている', () => {
    const glbs = readdirSync('public/models/monster').filter((f) => f.endsWith('.glb')).map((f) => f.replace(/\.glb$/, '')).sort();
    expect(Object.keys(SPECIES).length).toBe(294);
    expect(Object.keys(SPECIES).sort()).toEqual(glbs);
    const ports = new Set(readdirSync('public/textures/portrait').filter((f) => f.endsWith('.png')).map((f) => f.replace(/\.png$/, '')));
    for (const sp of Object.values(SPECIES)) {
      expect(ports.has(sp.id), `${sp.id} のポートレート`).toBe(true);
      for (const [, m] of sp.learn) expect(MOVES[m], `${sp.id} の ${m}`).toBeDefined();
      expect(movesAtLevel(sp, 1).length, `${sp.id} は レベル 1 で 技を 持つ`).toBeGreaterThan(0);
      expect(movesAtLevel(sp, 50).length).toBeLessThanOrEqual(4);
      if (sp.evo) expect(SPECIES[sp.evo.to], `${sp.id} の 進化先`).toBeDefined();
    }
    expect(knownMoves(SPECIES.ponha, 13)).toEqual(['happa_tobashi', 'tsuru_nagi', 'komorebi']);
  });
  it('成長と 捕獲の 式', () => {
    expect(expForLevel('medium_fast', 10)).toBe(1000);
    expect(expForLevel('medium_slow', 5)).toBe(135);
    for (const g of ['fast', 'medium_fast', 'medium_slow', 'slow', 'erratic'] as const) {
      for (let n = 2; n <= 100; n++) expect(expForLevel(g, n), `${g} ${n}`).toBeGreaterThan(expForLevel(g, n - 1));
    }
    // 格上を 倒すと 多く、格下だと 少ない
    expect(expGain(56, 10, 5, 1)).toBeGreaterThan(expGain(56, 10, 10, 1));
    expect(expGain(56, 10, 20, 1)).toBeLessThan(expGain(56, 10, 10, 1));
    expect(expGain(56, 10, 10, 0.5)).toBe(Math.floor(expGain(56, 10, 10, 1) / 2));
    // 弱らせる・体勢を くずすと 捕まえやすい
    const full = shakeChance(catchValue(190, 100, 100, 1, false, false, false));
    const weak = shakeChance(catchValue(190, 10, 100, 1, false, false, false));
    const broken = shakeChance(catchValue(190, 10, 100, 1, false, true, false));
    expect(weak).toBeGreaterThan(full);
    expect(broken).toBeGreaterThan(weak);
    expect(shakeChance(255)).toBe(1);
    expect(shakeChance(catchValue(45, 100, 100, 1, false, false, false))).toBeCloseTo((15 / 255) ** 0.1875, 6);
  });
  it('タイプの 相性（前作と 同じ 表）', () => {
    expect(typeMultiplier('water', 'fire')).toBe(2);
    expect(typeMultiplier('fire', 'water')).toBe(0.5);
    expect(typeMultiplier('electric', 'ground')).toBe(0);
    expect(effectiveness('grass', ['water', 'ground'])).toBe(4);
  });
});

describe('決まった 結果に なる（DESIGN §5）', () => {
  it('同じ シードなら、同じ 経過と 同じ 結果', () => {
    const a = simulateBattle(team('bakedanu', 'hiitachi', 'namihashi'), team('tsumujidori', 'dontsuku', 'kamakko'), 2, 2, 4242);
    const b = simulateBattle(team('bakedanu', 'hiitachi', 'namihashi'), team('tsumujidori', 'dontsuku', 'kamakko'), 2, 2, 4242);
    expect(b).toEqual(a);
    expect(a.winner).toBeGreaterThanOrEqual(0);
  });
  it('シードが ちがえば、経過も ちがう', () => {
    const a = simulateBattle(team('bakedanu', 'hiitachi', 'namihashi'), team('bakedanu', 'hiitachi', 'namihashi'), 2, 2, 1);
    const b = simulateBattle(team('bakedanu', 'hiitachi', 'namihashi'), team('bakedanu', 'hiitachi', 'namihashi'), 2, 2, 2);
    expect(b.hash).not.toBe(a.hash);
  });
  it('計算の 中で、端末で 結果が 変わりうる 関数を 使っていない', () => {
    const banned = /Math\.(sin|cos|tan|asin|acos|atan2?|pow|exp|log\w*|random|hypot|cbrt|sinh|cosh|tanh)\b|Date\.now|performance\.now/;
    for (const f of readdirSync('src/sim')) {
      const src = readFileSync(`src/sim/${f}`, 'utf8');
      src.split('\n').forEach((line, i) => {
        const t = line.trim();
        if (t.startsWith('*') || t.startsWith('//') || t.startsWith('/*')) return; // 注釈は 調べない
        expect(banned.test(line), `src/sim/${f}:${i + 1} ${t}`).toBe(false);
      });
      expect(/from '(three|\.\.\/(render|ui|engine|game|audio))/.test(src), `${f} が 描画や 画面に 依存している`).toBe(false);
    }
  });
});

describe('画面なしの 対戦', () => {
  it('どの 組み合わせでも 時間内に 決着し、数値が こわれない', () => {
    const ids = Object.keys(SPECIES);
    for (let i = 0; i < ids.length; i++) {
      const r = simulateBattle(team(ids[i]), team(ids[(i + 3) % ids.length]), 2, 2, 900 + i, 400);
      expect(Number.isFinite(r.hpLeft[0]) && Number.isFinite(r.hpLeft[1]), ids[i]).toBe(true);
      expect(r.winner, `${ids[i]} 対 ${ids[(i + 3) % ids.length]}`).toBeGreaterThanOrEqual(0);
    }
  });
  it('強い AI は 弱い AI に 勝ちこす（強さの 段階が 効いている）', () => {
    let win = 0;
    const t = team('bakedanu', 'hiitachi', 'namihashi');
    for (let i = 0; i < 24; i++) if (simulateBattle(t, t, 3, 1, 3000 + i * 31).winner === 0) win++;
    expect(win).toBeGreaterThanOrEqual(18);
  });
  it('相性の よい 側が 勝ちこす（タイプ相性が 効いている）', () => {
    let win = 0;
    for (let i = 0; i < 20; i++) if (simulateBattle(team('namihashi'), team('hiitachi'), 2, 2, 5000 + i * 17).winner === 0) win++;
    expect(win).toBeGreaterThanOrEqual(15);
  });
  it('体勢を 削りきると ブレイクが 起きる', () => {
    let breaks = 0;
    for (let i = 0; i < 6; i++) {
      const w = new World({ seed: 70 + i, ground: arenaGround(22), player: team('bakedanu', 'hiitachi', 'namihashi'), playerCtrl: 2, foe: { party: team('tsumujidori', 'dontsuku', 'kamakko'), aiLevel: 2 } });
      while (!w.over && w.frame < 60 * 200) { w.step(); for (const e of w.events) if (e.t === 'break') breaks++; }
    }
    expect(breaks).toBeGreaterThan(0);
  });
});

describe('ジャスト交代（DESIGN §4.10）', () => {
  /** 自分は 立ったまま。相手（ほのお）の 攻撃が 当たる 直前に 交代ボタンを 押す */
  function run(party: PartyMember[], btn: number, seed: number): { ev: Extract<SimEvent, { t: 'swap' }> | null; w: World } {
    const w = new World({ seed, ground: arenaGround(22), player: party, playerCtrl: 'player', foe: { party: team('hiitachi'), aiLevel: 1 } });
    const inp: InputFrame = { mx: 0, mz: 0, buttons: 0, target: -1 };
    for (let f = 0; f < 60 * 60; f++) {
      const act = w.playerActive()!;
      const soon = w.threatsAgainst(act, TUNE.justSwapWindow).some((t) => t.type === 'fire');
      inp.buttons = soon ? btn : 0;
      w.step(inp);
      const ev = w.events.find((e): e is Extract<SimEvent, { t: 'swap' }> => e.t === 'swap' && e.side === 0);
      if (ev) return { ev, w };
    }
    return { ev: null, w };
  }

  it('半減で 受けられる 仲間に 替えると 成功：無敵・交代わざ・クールダウンなし', () => {
    const { ev, w } = run(team('bakedanu', 'namihashi', 'kororin'), BTN.SWAP1, 11);
    expect(ev).not.toBeNull();
    expect(ev!.just).toBe(true);
    const inc = w.playerActive()!;
    expect(inc.species.id).toBe('namihashi');
    expect(inc.invul).toBeGreaterThan(0);
    expect(w.playerSide().swapCd).toBe(0);
    expect(inc.attack?.slot).toBe(-2);
    // 直後の 攻撃では 傷つかない
    const hp = inc.hp;
    for (let i = 0; i < 20; i++) w.step();
    expect(w.playerActive()!.hp).toBe(hp);
  });

  it('受けられない 仲間に 替えると 読みちがい：無敵なし・クールダウンあり', () => {
    const { ev, w } = run(team('bakedanu', 'namihashi', 'kororin'), BTN.SWAP2, 11);
    expect(ev).not.toBeNull();
    expect(ev!.just).toBe(false);
    expect(ev!.misread).toBe(true);
    expect(w.playerActive()!.species.id).toBe('kororin');
    expect(w.playerActive()!.invul).toBe(0);
    expect(w.playerSide().swapCd).toBeGreaterThan(TUNE.swapCd - 5);
  });

  it('攻撃が 来ていない ときの 交代は、ふつうの 交代（無敵なし）', () => {
    const w = new World({ seed: 3, ground: arenaGround(22), player: team('bakedanu', 'namihashi', 'kororin'), playerCtrl: 'player', foe: { party: team('hiitachi'), aiLevel: 1 } });
    w.step({ mx: 0, mz: 0, buttons: BTN.SWAP1, target: -1 });
    const ev = w.events.find((e) => e.t === 'swap');
    expect(ev && ev.t === 'swap' && !ev.just && !ev.misread).toBe(true);
    expect(w.playerActive()!.invul).toBe(0);
  });
});

describe('フィールド（探索と 戦闘が 切れ目なく つながる）', () => {
  const zone = buildZone(ZONE_FIELD);
  function play(seed: number): { hash: number; sawBattle: boolean; sawEngage: boolean; bad: boolean } {
    const w = new World({ seed, ground: zone.ground, player: TEST_PARTY, playerCtrl: 'player', field: zone.field });
    const herd = zone.field.wild.find((s) => s.behavior === 'territorial')!;
    const inp: InputFrame = { mx: 0, mz: 0, buttons: 0, target: -1 };
    let sawBattle = false, sawEngage = false, bad = false;
    for (let f = 0; f < 60 * 50; f++) {
      const tr = w.trainer!;
      if (w.mode === 'explore') {
        const dx = herd.x - tr.x, dz = herd.z - tr.z, d = Math.sqrt(dx * dx + dz * dz) || 1;
        inp.mx = dx / d; inp.mz = dz / d; inp.buttons = 0; inp.target = -1;
      } else {
        sawBattle = true;
        const act = w.playerActive()!;
        const foe = w.nearestFoe(act, 40);
        inp.target = foe ? foe.id : -1;
        if (foe) { const dx = foe.x - act.x, dz = foe.z - act.z, d = Math.sqrt(dx * dx + dz * dz) || 1; inp.mx = d > 2.5 ? dx / d : 0; inp.mz = d > 2.5 ? dz / d : 0; }
        inp.buttons = f % 40 < 20 ? BTN.ATTACK : f % 160 < 4 ? BTN.M1 : 0;
      }
      w.step(inp);
      for (const e of w.events) if (e.t === 'engage') sawEngage = true;
      for (const a of w.actors) if (!Number.isFinite(a.x) || !Number.isFinite(a.z) || !Number.isFinite(a.hp)) bad = true;
    }
    return { hash: w.hash(), sawBattle, sawEngage, bad };
  }
  it('歩いて 群れに 近づくと 戦闘に なり、同じ 入力なら 同じ 結果', () => {
    const a = play(99), b = play(99);
    expect(a.sawEngage).toBe(true);
    expect(a.sawBattle).toBe(true);
    expect(a.bad).toBe(false);
    expect(b.hash).toBe(a.hash);
  });
});

describe('育成と 捕獲（DESIGN §4.21・§4.22）', () => {
  const zone = buildZone(ZONE_FIELD);
  const mk = (party: PartyMember[], seed = 5, balls = 0): World => new World({ seed, ground: zone.ground, player: party, playerCtrl: 'player', field: zone.field, balls });
  const idle: InputFrame = { mx: 0, mz: 0, buttons: 0, target: -1 };

  it('経験値で レベルが 上がり、能力が 増え、技を 覚える', () => {
    const w = mk([{ species: 'ponha', level: 6 }]);
    const a = w.playerActive()!;
    const hp0 = a.maxHp, atk0 = a.stats.atk;
    expect(a.moves.map((m) => m.id)).toEqual(['happa_tobashi']);
    w.addExp(a, expForLevel('medium_slow', 7) - a.exp);
    expect(a.level).toBe(7);
    expect(a.maxHp).toBeGreaterThan(hp0);
    expect(a.stats.atk).toBeGreaterThanOrEqual(atk0);
    expect(a.hp).toBe(a.maxHp);
    expect(a.moves.map((m) => m.id)).toEqual(['happa_tobashi', 'tsuru_nagi']);
    expect(w.events.some((e) => e.t === 'levelup')).toBe(true);
    expect(w.events.some((e) => e.t === 'learn' && e.move === 'tsuru_nagi' && e.equipped)).toBe(true);
  });

  it('決まった レベルに なると、戦いの あとで 進化する', () => {
    const w = mk([{ species: 'ponha', level: 15 }]);
    const a = w.playerActive()!;
    w.addExp(a, expForLevel('medium_slow', 16) - a.exp);
    expect(a.species.id).toBe('ponha');
    let evolved = false;
    for (let f = 0; f < 120 && !evolved; f++) { w.step(idle); evolved = w.events.some((e) => e.t === 'evolve'); }
    expect(evolved).toBe(true);
    expect(a.species.id).toBe('bakedanu');
    expect(a.hp).toBe(a.maxHp);
  });

  it('カプセルで 野生を 捕まえると 手持ちに 入り、経験値も もらえる', () => {
    let caught = 0, broke = 0, used = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const w = mk([{ species: 'bakedanu', level: 20 }], seed, 10);
      const foe = w.actors.find((e) => e.side !== 0 && e.species.id === 'kororin')!;
      const tr = w.trainer!;
      tr.x = foe.x + 6; tr.z = foe.z;
      foe.hp = 1;
      const exp0 = w.playerActive()!.exp;
      let done = false;
      for (let f = 0; f < 600 && !done; f++) {
        w.step({ mx: 0, mz: 0, buttons: f % 30 < 2 ? BTN.BALL : 0, target: foe.id });
        for (const e of w.events) {
          if (e.t === 'ballBreak') broke++;
          if (e.t === 'caught') {
            caught++; done = true;
            expect(e.species).toBe('kororin');
            expect(w.sides[0].party.length).toBe(2);
            expect(w.actors[e.id].side).toBe(0);
            expect(w.playerActive()!.exp).toBeGreaterThan(exp0);
            expect(foe.onField).toBe(false);
          }
        }
      }
      used += 10 - w.ballCount;
    }
    // 弱った コロリン（捕まえやすさ 255）は、ほぼ 1 個で 入る
    expect(caught).toBe(12);
    expect(used).toBeLessThanOrEqual(14);
    expect(broke).toBeLessThanOrEqual(2);
  });

  it('カプセルが ない・ヌシが 元気・トレーナーの 手持ち には 投げられない', () => {
    const w = mk([{ species: 'bakedanu', level: 20 }], 3, 0);
    const foe = w.actors.find((e) => e.side !== 0 && e.species.id === 'kororin')!;
    w.trainer!.x = foe.x + 5; w.trainer!.z = foe.z;
    w.step({ mx: 0, mz: 0, buttons: BTN.BALL, target: foe.id });
    expect(w.events).toContainEqual({ t: 'ballRefuse', reason: 'none' });
    const w2 = mk([{ species: 'bakedanu', level: 20 }], 3, 5);
    const boss = w2.actors.find((e) => e.boss)!;
    expect(boss.species.id).toBe('moushishi');
    w2.trainer!.x = boss.x + 8; w2.trainer!.z = boss.z;
    w2.step({ mx: 0, mz: 0, buttons: BTN.BALL, target: boss.id });
    expect(w2.events).toContainEqual({ t: 'ballRefuse', reason: 'boss' });
    expect(w2.ballCount).toBe(5);
  });

  it('手持ちが いっぱい なら 預かり所へ。並べかえ・出し入れ・技の 入れかえ', () => {
    const six = ['ponha', 'hokuchi', 'pachahashi', 'kororin', 'watabo', 'urinbo'].map((species) => ({ species, level: 10 }));
    const w = mk(six, 9, 5);
    const foe = w.actors.find((e) => e.side !== 0 && e.species.id === 'kororin')!;
    w.trainer!.x = foe.x + 5; w.trainer!.z = foe.z; foe.hp = 1;
    let boxed = false;
    for (let f = 0; f < 900 && !boxed; f++) {
      w.step({ mx: 0, mz: 0, buttons: f % 30 < 2 ? BTN.BALL : 0, target: foe.id });
      boxed = w.events.some((e) => e.t === 'caught' && e.boxed);
    }
    expect(boxed).toBe(true);
    expect(w.sides[0].party.length).toBe(6);
    expect(w.boxed.length).toBe(1);

    const w2 = mk(six.slice(0, 4), 9);
    w2.reorderParty([3, 0, 1, 2]);
    expect(w2.exportParty().map((m) => m.species)).toEqual(['kororin', 'ponha', 'hokuchi', 'pachahashi']);
    expect(w2.playerActive()!.species.id).toBe('kororin');
    expect(w2.playerActive()!.onField).toBe(true);
    expect(w2.actors.filter((a) => a.side === 0 && a.onField).length).toBe(1);
    const out = w2.removeFromParty(0)!;
    expect(out.species).toBe('kororin');
    expect(w2.exportParty().map((m) => m.species)).toEqual(['ponha', 'hokuchi', 'pachahashi']);
    expect(w2.playerActive()!.species.id).toBe('ponha');
    expect(w2.actors.filter((a) => a.side === 0 && a.onField).length).toBe(1);
    expect(w2.addToParty(out)).toBe(true);
    expect(w2.exportParty().length).toBe(4);
    for (let f = 0; f < 120; f++) w2.step(idle);
    expect(w2.setMoves(0, ['tsuru_nagi'])).toBe(true);
    expect(w2.setMoves(0, ['yami_uchi'])).toBe(false); // まだ 覚えていない
    expect(w2.playerActive()!.moves.map((m) => m.id)).toEqual(['tsuru_nagi']);
  });

  it('レベル 5 の 1 匹で、門の 近くの 野生と 戦って 勝てる', () => {
    let wins = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const w = mk([{ species: ['ponha', 'hokuchi', 'pachahashi'][seed % 3], level: 5 }], seed);
      const foe = w.actors.find((e) => e.side !== 0 && e.species.id === 'kororin')!;
      w.trainer!.x = foe.x + 4; w.trainer!.z = foe.z;
      const inp: InputFrame = { mx: 0, mz: 0, buttons: 0, target: foe.id };
      for (let f = 0; f < 60 * 60; f++) {
        const act = w.playerActive()!;
        if (w.mode === 'battle') {
          const dx = foe.x - act.x, dz = foe.z - act.z, d = Math.sqrt(dx * dx + dz * dz) || 1;
          // 届く 距離まで 寄ってから 攻める（遠くから 撃つ 種族は、撃っている あいだ 動けない）
          const reach = act.species.attackStyle === 'ranged' ? 7 : 2;
          inp.mx = d > reach ? dx / d : 0; inp.mz = d > reach ? dz / d : 0;
          inp.buttons = d > reach + 1 ? 0 : f % 40 < 20 ? BTN.ATTACK : f % 120 < 4 ? BTN.M1 : 0;
        } else { inp.mx = 0; inp.mz = 0; inp.buttons = f < 5 ? BTN.STANCE : 0; }
        w.step(inp);
        if (foe.fainted) { wins++; break; }
      }
    }
    expect(wins).toBeGreaterThanOrEqual(5);
  });
});

describe('モンスターライド・天候補正・ボス怒りフェーズ・コロシアム', () => {
  const zone = buildZone(ZONE_FIELD);
  const idle: InputFrame = { mx: 0, mz: 0, buttons: 0, target: -1 };

  it('陸上・水上・滑空・飛行ライドで種族ごとの乗り心地と移動モードが機能する', () => {
    const w = new World({
      seed: 42,
      ground: zone.ground,
      player: [
        { species: 'hiitachi', level: 30 },
        { species: 'moushishi', level: 36 },
        { species: 'narukamo', level: 34 },
        { species: 'kazamidori', level: 34 },
        { species: 'amakakeru', level: 52 },
      ],
      playerCtrl: 'player',
      field: { ...zone.field, wild: [], npcs: [] },
    });
    const tr = w.trainer!;
    expect(w.rideableSpecies().length).toBe(5);

    // 1. 陸上ライド（ヒイタチ vs モウシシのハンドリング差）
    expect(w.mountRide('hiitachi')).toBe(true);
    const x0 = tr.x;
    for (let f = 0; f < 30; f++) w.step({ mx: 1, mz: 0, buttons: 0, target: -1 });
    const fastDelta = tr.x - x0;
    expect(fastDelta).toBeGreaterThan(4);

    // 2. 水上ライド（池の上を走行できる）
    expect(w.mountRide('narukamo')).toBe(true);
    tr.x = 168; tr.z = 248; // ワカクサの池中心
    for (let f = 0; f < 20; f++) w.step({ mx: 1, mz: 0, buttons: 0, target: -1 });
    expect(tr.onWater).toBe(true);
    expect(tr.x).toBeGreaterThan(169);

    // 3. 滑空ライド（ジャンプ→Space長押しで滑空状態）
    tr.x = zone.field.camp!.x; tr.z = zone.field.camp!.z;
    expect(w.mountRide('kazamidori')).toBe(true);
    w.step({ mx: 0, mz: 1, buttons: BTN.JUMP, target: -1 });
    let sawGlide = false;
    for (let f = 0; f < 90; f++) {
      w.step({ mx: 0, mz: 1, buttons: BTN.JUMP, target: -1 });
      if (tr.gliding) sawGlide = true;
    }
    expect(sawGlide).toBe(true);

    // 4. 飛行ライド（離陸・上昇→ホバリング→下降）
    expect(w.mountRide('amakakeru')).toBe(true);
    for (let f = 0; f < 60; f++) w.step({ mx: 0, mz: 1, buttons: BTN.JUMP, target: -1 });
    expect(tr.flying).toBe(true);
    expect(tr.alt).toBeGreaterThan(3.5);
    const highAlt = tr.alt;
    for (let f = 0; f < 45; f++) w.step({ mx: 0, mz: 0, buttons: BTN.DESCEND, target: -1 });
    expect(tr.alt).toBeLessThan(highAlt - 1.5);

    // 5. 戦闘（コロシアム challengeCustom）突入で自動下車＆着地
    const npcId = w.challengeCustom('テスト覇者', [{ species: 'kororin', level: 10 }], 1);
    expect(npcId).toBeGreaterThanOrEqual(0);
    expect(w.mode).toBe('battle');
    expect(w.rideSpecies).toBeNull();
    expect(tr.alt).toBe(0);
  });

  it('天候補正（snow で こおり技 1.2倍）と ボス第2形態の怒りフェーズが発動する', () => {
    const runHit = (weather?: 'snow'): { dmg: number; enraged: boolean } => {
      const w = new World({
        seed: 77,
        ground: arenaGround(20),
        player: [{ species: 'tsuraragi', level: 40, moves: ['kouri_tsubute'] }],
        playerCtrl: 'player',
        foe: { party: [{ species: 'moushishi', level: 30, boss: true }], aiLevel: 0 },
        weather,
      });
      const me = w.playerActive()!;
      const boss = w.actors[1];
      me.x = 0; me.z = 0; boss.x = 2.5; boss.z = 0;
      boss.hp = Math.floor(boss.maxHp * 0.51);
      let dmg = 0, enraged = false;
      for (let f = 0; f < 60; f++) {
        w.step({ mx: 0, mz: 0, buttons: f === 1 ? BTN.M1 : 0, target: boss.id });
        for (const e of w.events) {
          if (e.t === 'hit' && e.to === boss.id) dmg += e.dmg;
          if (e.t === 'enrage' && e.id === boss.id) enraged = true;
        }
      }
      return { dmg, enraged };
    };
    const plain = runHit(undefined);
    const snowy = runHit('snow');
    expect(plain.dmg).toBeGreaterThan(0);
    expect(snowy.dmg).toBeGreaterThan(plain.dmg);
    expect(snowy.enraged).toBe(true);
    void idle;
  });

  it('フェーズ 2：せいかく・もちもの・色違い保持・100 種超のライド対応が正しく機能する', async () => {
    const { calcStats } = await import('../src/sim/defs');
    // 1) せいかく補正（いじっぱり: atk+10%, spa-10%）
    const neutral = calcStats(SPECIES.horewan, 50);
    const adamant = calcStats(SPECIES.horewan, 50, 'ijippari');
    expect(adamant.atk).toBeGreaterThan(neutral.atk);
    expect(adamant.spa).toBeLessThan(neutral.spa);

    // 2) もちもの（はやてのはね・たべのこし）と 色違い exportParty 保持
    const w = new World({
      seed: 123,
      ground: arenaGround(20),
      player: [{ species: 'kurageno', level: 40, shiny: true, nature: 'hikaeme', heldItem: 'leftovers' }],
      playerCtrl: 'player',
      foe: { party: [{ species: 'horewan', level: 20 }], aiLevel: 0 },
    });
    const me = w.playerActive()!;
    expect(me.shiny).toBe(true);
    expect(me.nature).toBe('hikaeme');
    const baseSpd = me.speed;
    me.hp = Math.floor(me.maxHp * 0.5);
    for (let f = 0; f < 185; f++) w.step({ mx: 0, mz: 0, buttons: 0, target: -1 });
    expect(me.hp).toBeGreaterThan(Math.floor(me.maxHp * 0.5));
    const prev = w.setHeldItem(0, 'swift_feather');
    expect(prev).toBe('leftovers');
    expect(me.speed).toBeGreaterThan(baseSpd);
    const saved = w.exportParty()[0];
    expect(saved.shiny).toBe(true);
    expect(saved.nature).toBe('hikaeme');
    expect(saved.heldItem).toBe('swift_feather');

    // 3) 全 294 種中 100 種以上がライド対応（陸・水・滑空・飛行）
    const rideCount = Object.values(SPECIES).filter((sp) => !!sp.ride).length;
    expect(rideCount).toBeGreaterThanOrEqual(100);
  });

  it('フェーズ 3：性格ミント・きあいのタスキ・いのちのしずく・しのび足・作戦切替・ひかるおまもりが機能する', () => {
    const z = buildZone(ZONE_FIELD);
    const w = new World({
      seed: 42,
      ground: z.ground,
      player: [{ species: 'hiitachi', level: 30, nature: 'sunao', heldItem: 'focus_sash' }],
      playerCtrl: 'player',
      field: z.field,
      shinyCharm: true,
    });
    expect(w.shinyCharm).toBe(true);
    // しのび足切替
    expect(w.toggleCrouch()).toBe(true);
    expect(w.trainer!.crouching).toBe(true);
    expect(w.toggleCrouch()).toBe(false);
    // 作戦切替（ガンガン → まもり → 温存 → ガンガン）
    expect(w.tactic).toBe('aggressive');
    expect(w.cycleTactic()).toBe('defensive');
    expect(w.cycleTactic()).toBe('conserve');
    expect(w.cycleTactic()).toBe('aggressive');
    // 性格ミント変更
    const me = w.playerActive()!;
    const atk0 = me.stats.atk;
    expect(w.setNature(0, 'ijippari')).toBe(true);
    expect(me.nature).toBe('ijippari');
    expect(me.stats.atk).toBeGreaterThan(atk0);
    // きあいのタスキ（一撃致死ダメージを HP 1 で耐える）＋ いのちのしずく（与ダメ増加＆反動）
    const duel = new World({
      seed: 7,
      ground: arenaGround(20),
      player: [{ species: 'ponha', level: 5, heldItem: 'focus_sash' }],
      playerCtrl: 'player',
      foe: { party: [{ species: 'hoshiryu', level: 80, heldItem: 'life_orb' }], aiLevel: 3 },
    });
    const p = duel.playerActive()!;
    const foe = duel.actors.find((a) => a.side !== 0)!;
    let sawSash = false;
    for (let f = 0; f < 300 && !sawSash; f++) {
      duel.step({ mx: 0, mz: 0, buttons: 0, target: foe.id });
      if (duel.events.some((e) => e.t === 'sash' && e.id === p.id)) sawSash = true;
    }
    expect(sawSash).toBe(true);
    expect(p.sashUsed).toBe(true);
    expect(foe.hp).toBeLessThan(foe.maxHp);
  });

  it('フェーズ 4：なかよし度（絆のHP1耐え・状態異常自力回復・保存）と ボス怒り衝撃波・AI作戦が機能する', () => {
    // 1) なかよし度（addBond・exportParty保存・絆90でHP1耐え）
    const w = new World({
      seed: 19,
      ground: arenaGround(20),
      player: [{ species: 'ponha', level: 5, bond: 85 }],
      playerCtrl: 'player',
      foe: { party: [{ species: 'hoshiryu', level: 80 }], aiLevel: 3 },
    });
    expect(w.addBond(0, 10)).toBe(95);
    expect(w.addBond(0, 50)).toBe(100);
    expect(w.exportParty()[0].bond).toBe(100);

    const p = w.playerActive()!;
    const foe = w.actors.find((a) => a.side !== 0)!;
    let sawBondEndure = false;
    for (let f = 0; f < 300 && !sawBondEndure; f++) {
      w.step({ mx: 0, mz: 0, buttons: 0, target: foe.id });
      if (w.events.some((e) => e.t === 'bond' && e.id === p.id && e.kind === 'endure')) sawBondEndure = true;
    }
    expect(sawBondEndure).toBe(true);
    expect(p.bondUsed).toBe(true);

    // 2) なかよし度 65 以上で状態異常を気合で自力回復
    const wCure = new World({
      seed: 31,
      ground: arenaGround(20),
      player: [{ species: 'hiitachi', level: 40, bond: 70 }],
      playerCtrl: 'player',
      foe: { party: [{ species: 'kororin', level: 10 }], aiLevel: 0 },
    });
    const pc = wCure.playerActive()!;
    pc.status = 'brn';
    pc.statusT = 1800;
    let sawCure = false;
    for (let f = 0; f < 1800 && !sawCure; f++) {
      wCure.step({ mx: 0, mz: 0, buttons: 0, target: -1 });
      if (wCure.events.some((e) => e.t === 'bond' && e.id === pc.id && e.kind === 'cure')) sawCure = true;
    }
    expect(sawCure).toBe(true);
    expect(pc.status).toBeNull();

    // 3) ボス怒りフェーズで衝撃波リング（ring イベント）が発生する
    const wBoss = new World({
      seed: 77,
      ground: arenaGround(20),
      player: [{ species: 'tsuraragi', level: 40, moves: ['kouri_tsubute'] }],
      playerCtrl: 'player',
      foe: { party: [{ species: 'moushishi', level: 30, boss: true }], aiLevel: 0 },
    });
    const a0 = wBoss.playerActive()!, b0 = wBoss.actors[1];
    a0.x = 0; a0.z = 0; b0.x = 2.5; b0.z = 0;
    b0.hp = Math.floor(b0.maxHp * 0.51);
    let sawEnrageRing = false;
    for (let f = 0; f < 60; f++) {
      wBoss.step({ mx: 0, mz: 0, buttons: f === 1 ? BTN.M1 : 0, target: b0.id });
      if (wBoss.events.some((e) => e.t === 'enrage') && wBoss.events.some((e) => e.t === 'ring')) sawEnrageRing = true;
    }
    expect(sawEnrageRing).toBe(true);

    // 4) AI 作戦切替（defensive / conserve）でオート操作がクラッシュせず動作する
    const wAi = new World({
      seed: 55,
      ground: arenaGround(20),
      player: [{ species: 'hiitachi', level: 25 }],
      playerCtrl: 2,
      foe: { party: [{ species: 'kororin', level: 20 }], aiLevel: 1 },
    });
    wAi.tactic = 'defensive';
    for (let f = 0; f < 60; f++) wAi.step({ mx: 0, mz: 0, buttons: 0, target: -1 });
    wAi.tactic = 'conserve';
    for (let f = 0; f < 60; f++) wAi.step({ mx: 0, mz: 0, buttons: 0, target: -1 });
    expect(wAi.frame).toBe(120);
  });
});



