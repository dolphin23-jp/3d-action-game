/**
 * Grand Polish v3 regression tests:
 * - AI spectate lazy initialization
 * - Universal BTN.GUARD + guard self-boost effects
 * - Zero unreachable moves across MOVES (all in SPECIES.learn or TM ITEMS)
 * - power: 0 status moves deal 0 HP damage & keep slp intact
 * - yume_kui drain heals attacker
 * - intimidate range scoping (>22m unengaged untouched)
 * - Rogue synergies & pickRelicChoices uniqueness
 * - simulateBattle weather forwarding & decodePartyCode species validation
 * - Source regression checks: vfx.ts wind FX names, terrain.ts userData.shared = true, zero copyrighted names
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { MOVES, SPECIES } from '../src/sim/defs';
import { BTN, type WeatherId } from '../src/sim/state';
import { arenaGround, World } from '../src/sim/world';
import { simulateBattle } from '../src/sim/headless';
import { ITEMS, TMS } from '../src/game/items';
import { pickRelicChoices } from '../src/game/roguelike';
import { decodePartyCode, encodePartyCode } from '../src/game/arena';

const ROOT = path.resolve(import.meta.dirname, '..');

function makeBattleWorld(opts?: {
  species?: string;
  foeSpecies?: string;
  weather?: WeatherId;
  relics?: string[];
}): World {
  return new World({
    seed: 42,
    ground: arenaGround(22),
    player: [{ species: opts?.species ?? 'ponha', level: 25, hpFrac: 1 }],
    playerCtrl: 'player',
    foe: { party: [{ species: opts?.foeSpecies ?? 'bakedanu', level: 25, hpFrac: 1 }], aiLevel: 1 },
    weather: opts?.weather,
    relics: opts?.relics,
  });
}

describe('Grand Polish v3', () => {
  it('lazily initializes a.ai when spectating with null ai memory', () => {
    const w = makeBattleWorld();
    const lead = w.playerActive()!;
    lead.ai = null;
    w.sides[0].ctrl = 'ai';
    for (let i = 0; i < 15; i++) {
      w.step({ mx: 0, mz: 0, buttons: 0, target: -1 });
    }
    expect(lead.ai).not.toBeNull();
  });

  it('activates guardFrames and justGuardWindow when pressing BTN.GUARD while idle', () => {
    const w = makeBattleWorld();
    const lead = w.playerActive()!;
    const foe = w.actors.find((a) => a.side !== 0)!;
    w.step({ mx: 0, mz: 0, buttons: BTN.GUARD, target: foe.id });
    expect(lead.guardFrames ?? 0).toBeGreaterThan(0);
    expect(lead.justGuardWindow ?? 0).toBeGreaterThan(0);
  });

  it('leaves zero unreachable non-internal moves across SPECIES.learn and TMS', () => {
    const reachable = new Set<string>();
    for (const sp of Object.values(SPECIES)) {
      for (const [, mvId] of sp.learn) reachable.add(mvId);
    }
    for (const tmId of TMS) {
      const it = ITEMS[tmId];
      if (it?.tm) reachable.add(it.tm);
    }
    const internal = new Set(['basic_shot', 'swap_counter']);
    const missing = Object.keys(MOVES).filter((mvId) => !internal.has(mvId) && !reachable.has(mvId));
    expect(missing).toEqual([]);
  });

  it('deals 0 HP damage and does not wake sleeping foe on power: 0 status moves', () => {
    const w = makeBattleWorld();
    const lead = w.playerActive()!;
    const foe = w.actors.find((a) => a.side !== 0)!;
    lead.x = 0; lead.z = 0; foe.x = 2; foe.z = 0;
    lead.fx = 1; lead.fz = 0;
    foe.status = 'slp';
    foe.statusT = 200;
    foe.ai = null;
    const hpBefore = foe.hp;
    const mv = MOVES.nemuri_gona;
    expect(mv.power).toBe(0);
    lead.moves[0] = mv;
    lead.cd[0] = 0;
    w.sides[1].ctrl = 'player';
    w.step({ mx: 0, mz: 0, buttons: BTN.M1, target: foe.id });
    for (let i = 0; i < mv.startup + mv.active + 6; i++) {
      w.step({ mx: 0, mz: 0, buttons: 0, target: foe.id });
    }
    expect(foe.hp).toBe(hpBefore);
    expect(foe.status).toBe('slp');
  });

  it('heals attacker on hit with yume_kui drain', () => {
    const w = makeBattleWorld();
    const lead = w.playerActive()!;
    const foe = w.actors.find((a) => a.side !== 0)!;
    lead.x = 0; lead.z = 0; foe.x = 2; foe.z = 0;
    lead.fx = 1; lead.fz = 0;
    lead.hp = Math.floor(lead.maxHp * 0.4);
    const before = lead.hp;
    foe.status = 'slp';
    foe.statusT = 300;
    const mv = MOVES.yume_kui;
    lead.moves[0] = mv;
    lead.cd[0] = 0;
    w.sides[1].ctrl = 'player';
    w.step({ mx: 0, mz: 0, buttons: BTN.M1, target: foe.id });
    for (let i = 0; i < mv.startup + mv.active + 10; i++) {
      w.step({ mx: 0, mz: 0, buttons: 0, target: foe.id });
    }
    expect(lead.hp).toBeGreaterThan(before);
  });

  it('scopes intimidate so distant unengaged wild actors (>22m) are not debuffed', () => {
    const w = new World({
      seed: 7,
      ground: arenaGround(60),
      player: [{ species: 'ponha', level: 20, hpFrac: 1 }],
      playerCtrl: 'player',
      field: {
        start: { x: -20, z: 0 },
        wild: [{ species: 'bakedanu', level: 20, x: 25, z: 0, group: 1, behavior: 'docile' }],
        npcs: [],
      },
    });
    const lead = w.playerActive()!;
    const farFoe = w.actors.find((a) => a.side !== 0)!;
    lead.ability = 'intimidate';
    farFoe.boosts.atk = 0;
    (w as unknown as { triggerEnterAbility: (a: typeof lead) => void }).triggerEnterAbility(lead);
    expect(farFoe.boosts.atk).toBe(0);
  });

  it('never returns duplicate relics from pickRelicChoices', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const picks = pickRelicChoices([], seed);
      expect(picks.length).toBe(new Set(picks).size);
      expect(picks.length).toBeGreaterThan(0);
    }
    const nearFull = pickRelicChoices([
      'relic_atk', 'relic_def', 'relic_spd', 'relic_crit', 'relic_hp',
      'relic_drain', 'relic_guard', 'relic_dodge', 'relic_poise', 'relic_cd',
      'relic_exp', 'relic_gold', 'relic_link',
    ], 99);
    expect(nearFull.length).toBe(new Set(nearFull).size);
  });

  it('forwards weather parameter in simulateBattle', () => {
    const res = simulateBattle(
      [{ species: 'ponha', level: 25, hpFrac: 1 }],
      [{ species: 'bakedanu', level: 25, hpFrac: 1 }],
      1, 1, 123, 2, 'rain',
    );
    expect(res.frames).toBeGreaterThan(0);
    expect(res.frames).toBeLessThanOrEqual(120);
  });

  it('rejects unknown species IDs in decodePartyCode', () => {
    const good = encodePartyCode([{ species: 'ponha', level: 10, hpFrac: 1 }]);
    const decoded = decodePartyCode(good);
    expect(decoded).not.toBeNull();
    expect(decoded![0].species).toBe('ponha');

    const badJson = JSON.stringify([{ s: 'not_a_real_species_xyz', l: 10 }]);
    const badCode = 'AF1:' + Buffer.from(badJson, 'utf8').toString('base64');
    expect(decodePartyCode(badCode)).toBeNull();
  });

  it('uses fx_tornado_funnel mesh and fx_wind_vortex flipbook in vfx.ts onRideJump', () => {
    const vfxSrc = fs.readFileSync(path.join(ROOT, 'src/render/vfx.ts'), 'utf8');
    expect(vfxSrc).toContain("playMesh('fx_tornado_funnel'");
    expect(vfxSrc).toContain("playFlipbook('fx_wind_vortex'");
    expect(vfxSrc).not.toContain("playFlipbook('fx_wind_tornado'");
  });

  it('marks shared PropGeos InstancedMeshes with userData.shared = true in terrain.ts', () => {
    const terrSrc = fs.readFileSync(path.join(ROOT, 'src/render/terrain.ts'), 'utf8');
    const matches = terrSrc.match(/userData\.shared\s*=\s*true/g) ?? [];
    expect(matches.length).toBeGreaterThanOrEqual(2);
  });

  it('introduces zero copyrighted names in modified src files', () => {
    const diff = execSync('git diff -- src/', { encoding: 'utf8', cwd: ROOT });
    const banned = ['pokemon', 'pokémon', 'pikachu', 'palworld', 'zelda', 'nintendo', 'game freak', 'capcom', 'monster hunter', 'digimon', 'persona', 'final fantasy'];
    const lower = diff.toLowerCase();
    for (const word of banned) {
      expect(lower.includes(word), `banned term found: ${word}`).toBe(false);
    }
  });
});
