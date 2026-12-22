import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MOVES, SPECIES } from '../src/sim/defs';
import { simulateBattle } from '../src/sim/headless';
import { BTN, type InputFrame, type PartyMember, type SimEvent } from '../src/sim/state';
import { TUNE } from '../src/sim/tuning';
import { effectiveness, typeMultiplier } from '../src/sim/types';
import { World, arenaGround } from '../src/sim/world';
import { buildZone } from '../src/world/zone';
import { PLAYER_PARTY, ZONE_PILOT } from '../src/world/zonePilot';

const team = (...ids: string[]): PartyMember[] => ids.map((species) => ({ species, level: 20 }));

describe('データ', () => {
  it('種族の 技は すべて 定義されている', () => {
    for (const sp of Object.values(SPECIES)) for (const m of sp.moves) expect(MOVES[m], `${sp.id} の ${m}`).toBeDefined();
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
    const ids = Object.keys(SPECIES).filter((k) => !SPECIES[k].boss);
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
  const zone = buildZone(ZONE_PILOT);
  function play(seed: number): { hash: number; sawBattle: boolean; sawEngage: boolean; bad: boolean } {
    const w = new World({ seed, ground: zone.ground, player: PLAYER_PARTY, playerCtrl: 'player', field: zone.field });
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
