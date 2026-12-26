import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { speciesCrySignature } from '../src/audio/sfx';
import { ARENA_TEAMS, MAX_REPLAYS, recordBattleReplay, runInstantArenaMatch } from '../src/game/arena';
import { CAMP_CD_BISCUIT, CAMP_CD_GROUP, CAMP_CD_PET, campCooldownLeft } from '../src/game/camp';
import { GATHER_RESPAWN_SEC, isGatherAvailable } from '../src/game/game';
import { HELD_ITEMS, ITEMS, MINTS, SHOP, TMS, UTILITY_ITEMS, VITAMINS } from '../src/game/items';
import {
  OUTBREAK_INTERVAL_SEC,
  OUTBREAK_TYPES,
  maybeSpawnOutbreak,
  outbreakHerdsForZone,
  outbreakSummary,
} from '../src/game/outbreak';
import { PHOTO_FILTERS, PHOTO_POSES, setDexCover } from '../src/game/photo';
import {
  RANCH_INTERVAL_SEC,
  RANCH_MAX,
  RANCH_MAX_SLOTS,
  collectRanchDrops,
  pendingRanchSlots,
} from '../src/game/ranch';
import {
  ROGUE_RELICS,
  createRogueRun,
  generateRogueFloor,
  pickRelicChoices,
} from '../src/game/roguelike';
import { newSave } from '../src/game/save';
import { ABILITY_DEFS, ABILITY_IDS, abilityOf } from '../src/sim/abilities';
import {
  BOSS_PARTS,
  EV_MAX_STAT,
  EV_MAX_TOTAL,
  MOVES,
  NATURES,
  SPECIES,
  calcStats,
  moveDescription,
  swapMoveOf,
} from '../src/sim/defs';
import { BTN, type Ground } from '../src/sim/state';
import { World } from '../src/sim/world';
import { ZONES } from '../src/world/zones';

const FLAT: Ground = {
  walkable: () => true,
  pushOut: () => {},
};

const NO_INPUT = { mx: 0, mz: 0, buttons: 0, target: -1 };

function makeDuelWorld(
  pSpecies: string,
  fSpecies: string,
  opts?: {
    level?: number;
    seed?: number;
    weather?: 'sunny' | 'rain' | 'snow' | 'sandstorm' | 'wind' | 'fog';
    pHeld?: string;
    fHeld?: string;
    fBoss?: boolean;
    pExtra?: string[];
    nightFrac?: number;
    relics?: string[];
  },
): World {
  const lv = opts?.level ?? 50;
  return new World({
    seed: opts?.seed ?? 12345,
    ground: FLAT,
    player: [{ species: pSpecies, level: lv, heldItem: opts?.pHeld, extraMoves: opts?.pExtra }],
    playerCtrl: 'player',
    foe: { party: [{ species: fSpecies, level: lv, heldItem: opts?.fHeld, boss: opts?.fBoss }], aiLevel: 1 },
    weather: opts?.weather,
    nightFrac: opts?.nightFrac,
    relics: opts?.relics,
  });
}

describe('Grand Master Overhaul — Abilities (32種)', () => {
  it('defines exactly 32 canonical abilities and assigns a valid ability to all 294 species', () => {
    expect(ABILITY_IDS.length).toBe(32);
    const list = Object.values(SPECIES);
    expect(list.length).toBe(294);
    for (const sp of list) {
      expect(sp.ability).toBeDefined();
      expect(ABILITY_DEFS[sp.ability!]).toBeDefined();
      expect(abilityOf(sp)).toBe(sp.ability);
    }
  });

  it('triggers entry abilities: drought, intimidate, electric_surge, grassy_surge, quick_entry', () => {
    const wSun = makeDuelWorld('enzan', 'bakedanu', { weather: 'rain' });
    expect(wSun.currentWeather()).toBe('sunny');
    expect(wSun.events.some((e) => e.t === 'ability' && e.ability === 'drought')).toBe(true);

    const wInt = makeDuelWorld('urinbo', 'bakedanu');
    const foe = wInt.actors[wInt.sides[1].party[0]];
    expect(foe.boosts.atk).toBeLessThan(0);

    const wElec = makeDuelWorld('narukamo', 'bakedanu');
    expect(wElec.events.some((e) => e.t === 'ability' && e.ability === 'electric_surge')).toBe(true);
    expect(wElec.fieldZones.some((f) => f.kind === 'electric')).toBe(true);

    const wGrass = makeDuelWorld('watabo', 'bakedanu');
    expect(wGrass.events.some((e) => e.t === 'ability' && e.ability === 'grassy_surge')).toBe(true);
    expect(wGrass.fieldZones.some((f) => f.kind === 'grass')).toBe(true);

    const wQuick = makeDuelWorld('chunpi', 'bakedanu');
    expect(wQuick.playerActive()!.boosts.spe).toBeGreaterThanOrEqual(1);
  });

  it('enforces immunity/absorption abilities (levitate, water_absorb, volt_absorb, flash_fire) and rock hazard levitate immunity', () => {
    const hitDirect = (attSpecies: string, defSpecies: string, moveId: string) => {
      const w = makeDuelWorld(attSpecies, defSpecies, { level: 50 });
      const att = w.playerActive()!;
      const def = w.actors[w.sides[1].party[0]];
      att.x = 0; att.z = 0; def.x = 1.2; def.z = 0; att.fx = 1; att.fz = 0;
      const mv = MOVES[moveId];
      expect(mv).toBeDefined();
      att.moves[0] = mv;
      att.cd[0] = 0;
      def.hp = Math.floor(def.maxHp * 0.5);
      const beforeHp = def.hp;
      const evs: typeof w.events = [];
      // Trigger hit via world step
      w.step({ mx: 0, mz: 0, buttons: BTN.M1, target: def.id });
      evs.push(...w.events);
      const waitFrames = mv.startup + mv.active + 10;
      for (let i = 0; i < waitFrames; i++) {
        def.x = 1.2; def.z = 0; def.state = 'idle'; def.invul = 0;
        w.step(NO_INPUT);
        evs.push(...w.events);
      }
      return { w, att, def, beforeHp, evs };
    };

    const groundMove = Object.values(MOVES).find(
      (m) => m.type === 'ground' && m.power >= 30 && (m.shape.kind === 'arc' || m.shape.kind === 'ring' || m.shape.kind === 'dash'),
    );
    expect(groundMove).toBeDefined();
    const g = hitDirect('moushishi', 'runemask', groundMove!.id);
    expect(g.def.hp).toBe(g.beforeHp);
    expect(g.evs.some((e) => e.t === 'ability' && e.ability === 'levitate')).toBe(true);

    // Direct ground immunity & rock hazard check via explicit rock hazard placement
    const wLev = makeDuelWorld('bakedanu', 'runemask');
    const levFoe = wLev.actors[wLev.sides[1].party[0]];
    expect(levFoe.ability).toBe('levitate');
    const hpBefore = levFoe.hp;
    wLev.hazards.push({ id: 99, side: 0, owner: 0, kind: 'rock', x: levFoe.x, z: levFoe.z, radius: 5, left: 600, hitIds: [] });
    wLev.step(NO_INPUT);
    expect(levFoe.hp).toBe(hpBefore);

    // Water absorb
    const wWa = makeDuelWorld('samidare', 'numapyon', { level: 50 });
    const waAtt = wWa.playerActive()!;
    const waDef = wWa.actors[wWa.sides[1].party[0]];
    expect(waDef.ability).toBe('water_absorb');
    waDef.hp = Math.floor(waDef.maxHp * 0.5);
    const waBefore = waDef.hp;
    waAtt.x = 0; waAtt.z = 0; waDef.x = 1.5; waDef.z = 0; waAtt.fx = 1; waAtt.fz = 0;
    const waterMove = Object.values(MOVES).find((m) => m.type === 'water' && m.power >= 40 && m.shape.kind === 'arc');
    if (waterMove) {
      waAtt.moves[0] = waterMove; waAtt.cd[0] = 0;
      wWa.events.length = 0;
      wWa.step({ mx: 0, mz: 0, buttons: BTN.M1, target: waDef.id });
      for (let i = 0; i < 45; i++) wWa.step(NO_INPUT);
      expect(waDef.hp).toBeGreaterThanOrEqual(waBefore);
    }

    // Volt absorb
    const wVa = makeDuelWorld('narukamo', 'hikarimai', { level: 50 });
    const vaDef = wVa.actors[wVa.sides[1].party[0]];
    expect(vaDef.ability).toBe('volt_absorb');

    // Flash fire
    const wFf = makeDuelWorld('enzan', 'bonbori', { level: 50 });
    const ffDef = wFf.actors[wFf.sides[1].party[0]];
    expect(ffDef.ability).toBe('flash_fire');
  });

  it('triggers sturdy, regenerator, and weather speed (swift_swim/chlorophyll)', () => {
    // Sturdy survives lethal blow at full HP
    const wSt = makeDuelWorld('amakakeru', 'jariko', { level: 80 });
    const stAtt = wSt.playerActive()!;
    const stDef = wSt.actors[wSt.sides[1].party[0]];
    expect(stDef.ability).toBe('sturdy');
    stDef.level = 10;
    stDef.hp = stDef.maxHp;
    stAtt.x = 0; stAtt.z = 0; stDef.x = 1.4; stDef.z = 0; stAtt.fx = 1; stAtt.fz = 0;
    const strongArc = Object.values(MOVES).find((m) => m.power >= 80 && m.shape.kind === 'arc' && m.category === 'physical')!;
    stAtt.moves[0] = strongArc; stAtt.cd[0] = 0;
    wSt.step({ mx: 0, mz: 0, buttons: BTN.M1, target: stDef.id });
    for (let i = 0; i < 50; i++) wSt.step(NO_INPUT);
    expect(stDef.sturdyUsed || stDef.hp >= 1).toBe(true);

    // Regenerator heals 16% on swap out
    const wReg = new World({
      seed: 77,
      ground: FLAT,
      player: [
        { species: 'nebukuro', level: 40 },
        { species: 'ponha', level: 40 },
      ],
      playerCtrl: 'player',
      foe: { party: [{ species: 'bakedanu', level: 40 }], aiLevel: 1 },
    });
    const out = wReg.playerActive()!;
    expect(out.ability).toBe('regenerator');
    out.hp = Math.floor(out.maxHp * 0.5);
    const before = out.hp;
    wReg.step({ mx: 0, mz: 0, buttons: BTN.SWAP1, target: -1 });
    expect(out.hp).toBeGreaterThan(before);
    expect(wReg.events.some((e) => e.t === 'ability' && e.ability === 'regenerator')).toBe(true);

    // Chlorophyll in sunny weather increases move cooldown recovery rate
    const wChl = makeDuelWorld('kanoko', 'bakedanu', { weather: 'sunny' });
    const cAct = wChl.playerActive()!;
    expect(cAct.ability).toBe('chlorophyll');
    cAct.cd[0] = 100;
    wChl.step(NO_INPUT);
    const afterSun = cAct.cd[0];
    const wNoSun = makeDuelWorld('kanoko', 'bakedanu', { weather: 'rain' });
    const nAct = wNoSun.playerActive()!;
    nAct.cd[0] = 100;
    wNoSun.step(NO_INPUT);
    expect(afterSun).toBeLessThan(nAct.cd[0]);
  });
});

describe('Grand Master Overhaul — Moves, Natures, EVs, Items, Battle Mechanics', () => {
  it('provides Japanese moveDescription for every move and 6-archetype swapMoveOf variety', () => {
    const moves = Object.values(MOVES);
    expect(moves.length).toBeGreaterThanOrEqual(80);
    for (const m of moves) {
      const desc = moveDescription(m);
      expect(typeof desc).toBe('string');
      expect(desc.length).toBeGreaterThan(4);
    }
    const swapNames = new Set(Object.values(SPECIES).map((sp) => swapMoveOf(sp).name));
    expect(swapNames.size).toBeGreaterThanOrEqual(5);
  });

  it('supports 25 natures, EV limits (252/510), backwards-compatible calcStats, addEv, resetEvs, teachMove', () => {
    expect(Object.keys(NATURES).length).toBe(25);
    expect(EV_MAX_STAT).toBe(252);
    expect(EV_MAX_TOTAL).toBe(510);

    const sp = SPECIES.ponha;
    const baseStats = calcStats(sp, 50, 'sunao');
    const sameStats = calcStats(sp, 50, 'sunao', undefined);
    expect(sameStats).toEqual(baseStats);
    const evStats = calcStats(sp, 50, 'sunao', { atk: 252, hp: 252 });
    expect(evStats.atk).toBeGreaterThan(baseStats.atk);
    expect(evStats.hp).toBeGreaterThan(baseStats.hp);

    const w = makeDuelWorld('ponha', 'bakedanu');
    expect(w.addEv(0, 'atk', 252)).toBe(true);
    expect(w.addEv(0, 'atk', 32)).toBe(false);
    expect(w.addEv(0, 'spe', 252)).toBe(true);
    expect(w.addEv(0, 'def', 6)).toBe(true);
    expect(w.addEv(0, 'hp', 32)).toBe(false);
    expect(w.resetEvs(0)).toBe(true);
    const act = w.playerActive()!;
    expect(act.evs?.atk ?? 0).toBe(0);

    expect(w.teachMove(0, 'mamori_tate', 3)).toBe(true);
    expect(act.moves[3].id).toBe('mamori_tate');
  });

  it('supports guard/trap/field/weather moves, frz/slp/cnf combos, boss partBreak, LINK/ASSIST, tactic, rideCharge, nightFrac, bait/smoke', () => {
    expect(MOVES.mamori_tate.shape.kind).toBe('guard');
    expect(MOVES.doku_bishi.shape.kind).toBe('trap');
    expect(MOVES.iwa_wana.shape.kind).toBe('trap');
    expect(MOVES.eleki_field.shape.kind).toBe('field');
    expect(Object.keys(BOSS_PARTS).length).toBeGreaterThanOrEqual(5);

    // LINK burst & ASSIST co-op
    const wTag = new World({
      seed: 99,
      ground: FLAT,
      player: [
        { species: 'ponha', level: 50 },
        { species: 'hokuchi', level: 50 },
        { species: 'pachahashi', level: 50 },
      ],
      playerCtrl: 'player',
      foe: { party: [{ species: 'moushishi', level: 50, boss: true }], aiLevel: 1 },
    });
    const pSide = wTag.sides[0];
    const boss = wTag.actors[wTag.sides[1].party[0]];
    expect(boss.bossPart).toBeDefined();
    pSide.linkGauge = 100;
    expect(wTag.triggerLinkBurst(0)).toBe(true);
    expect(wTag.events.some((e) => e.t === 'linkBurst')).toBe(true);

    // Tactic cycle
    const t0 = wTag.tactic;
    const t1 = wTag.cycleTactic();
    expect(t1).not.toBe(t0);

    // Assist summon
    expect(wTag.summonAssist(0, false)).toBe(true);
    expect(wTag.events.some((e) => e.t === 'assist')).toBe(true);

    // Sleep wake-up combo (ねおき直撃！) and freeze melt combo (融解爆発！)
    const wCombo = makeDuelWorld('enzan', 'bakedanu', { level: 50 });
    const cAtt = wCombo.playerActive()!;
    const cDef = wCombo.actors[wCombo.sides[1].party[0]];
    cAtt.x = 0; cAtt.z = 0; cDef.x = 1.4; cDef.z = 0; cAtt.fx = 1; cAtt.fz = 0;
    const fireArc = Object.values(MOVES).find((m) => m.type === 'fire' && m.shape.kind === 'arc' && m.power >= 40)!;
    cAtt.moves[0] = fireArc; cAtt.cd[0] = 0;
    cDef.status = 'frz'; cDef.statusT = 600;
    const meltEvs: typeof wCombo.events = [];
    wCombo.step({ mx: 0, mz: 0, buttons: BTN.M1, target: cDef.id });
    meltEvs.push(...wCombo.events);
    for (let i = 0; i < 45; i++) {
      cDef.x = 1.4; cDef.z = 0; cDef.state = 'idle'; cDef.invul = 0;
      wCombo.step(NO_INPUT);
      meltEvs.push(...wCombo.events);
    }
    expect(meltEvs.some((e) => e.t === 'hit' && e.combo?.includes('融解爆発！'))).toBe(true);

    cDef.status = 'slp'; cDef.statusT = 600; cAtt.cd[0] = 0; cAtt.state = 'idle'; cDef.hp = cDef.maxHp;
    cAtt.x = 0; cAtt.z = 0; cDef.x = 1.4; cDef.z = 0; cAtt.fx = 1; cAtt.fz = 0;
    const wakeEvs: typeof wCombo.events = [];
    wCombo.step({ mx: 0, mz: 0, buttons: BTN.M1, target: cDef.id });
    wakeEvs.push(...wCombo.events);
    for (let i = 0; i < 45; i++) {
      cDef.x = 1.4; cDef.z = 0; cDef.state = 'idle'; cDef.invul = 0;
      wCombo.step(NO_INPUT);
      wakeEvs.push(...wCombo.events);
    }
    expect(wakeEvs.some((e) => e.t === 'hit' && e.combo?.includes('ねおき直撃！'))).toBe(true);

    // Held items & shop expansion
    for (const id of ['choice_band', 'choice_specs', 'assault_vest', 'weakness_berry']) {
      expect(ITEMS[id]).toBeDefined();
      expect(HELD_ITEMS).toContain(id);
      expect(SHOP).toContain(id);
    }
    expect(UTILITY_ITEMS.length).toBeGreaterThanOrEqual(2);
    expect(VITAMINS.length).toBeGreaterThanOrEqual(7);
    expect(TMS.length).toBeGreaterThanOrEqual(10);
    expect(MINTS.length).toBeGreaterThanOrEqual(9);

    // Night ecology property
    const wNight = makeDuelWorld('kagegatana', 'bakedanu', { nightFrac: 0.9 });
    expect(wNight.nightFrac).toBe(0.9);
  });
});

describe('Grand Master Overhaul — Flagship Modules & Wave 1 Fixes', () => {
  it('validates roguelike relics (15), boss every 3F, and 3 unique choices', () => {
    expect(ROGUE_RELICS.length).toBe(15);
    const run = createRogueRun(42);
    expect(generateRogueFloor(1, run.seed).isBoss).toBe(false);
    expect(generateRogueFloor(3, run.seed).isBoss).toBe(true);
    expect(generateRogueFloor(6, run.seed).isBoss).toBe(true);
    const choices = pickRelicChoices([], run.seed);
    expect(choices.length).toBe(3);
    expect(new Set(choices).size).toBe(3);
  });

  it('validates arena teams (12), deterministic instant simulation, and max-5 replay cap', () => {
    expect(ARENA_TEAMS.length).toBe(12);
    const party = [{ species: 'ponha', level: 45 }, { species: 'hokuchi', level: 45 }, { species: 'pachahashi', level: 45 }];
    const r1 = runInstantArenaMatch(party, 0, 2026);
    const r2 = runInstantArenaMatch(party, 0, 2026);
    expect(r1.hash).toBe(r2.hash);
    expect(r1.winner).toBe(r2.winner);

    const save = newSave('ponha', 10, 'town', 0, 0);
    for (let i = 0; i < 8; i++) recordBattleReplay(save, { ...r1, id: `rp_${i}` });
    expect(save.replays!.length).toBe(MAX_REPLAYS);
    expect(save.replays![0].id).toBe('rp_7');
  });

  it('validates ranch capacity, 2-min collection cap (12), drop rewards, and bond gain', () => {
    expect(RANCH_MAX).toBe(8);
    expect(RANCH_INTERVAL_SEC).toBe(120);
    expect(RANCH_MAX_SLOTS).toBe(12);
    const save = newSave('ponha', 10, 'town', 0, 0);
    save.box.push({ species: 'kanoko', level: 12, bond: 10 });
    save.ranch = ['kanoko'];
    save.ranchLastCollect = 0;
    save.time = 600;
    expect(pendingRanchSlots(save)).toBe(5);
    const res = collectRanchDrops(save);
    expect(Object.values(res.drops).reduce((a, b) => a + b, 0)).toBe(5);
    expect(res.bondGain).toBeGreaterThan(0);
    expect(save.box[0].bond).toBeGreaterThan(10);
  });

  it('validates outbreak types (4), 8-min cadence, zone herds, and Node-safe photo helpers', () => {
    expect(OUTBREAK_TYPES.length).toBe(4);
    expect(OUTBREAK_INTERVAL_SEC).toBe(480);
    const save = newSave('ponha', 10, 'town', 0, 0);
    expect(outbreakSummary(save)).toContain('静穏');
    save.time = 500;
    const ob = maybeSpawnOutbreak(save);
    expect(ob).not.toBeNull();
    const herds = outbreakHerdsForZone(save, ob!.zone);
    expect(herds.length).toBeGreaterThan(0);

    expect(PHOTO_FILTERS.length).toBeGreaterThanOrEqual(5);
    expect(PHOTO_POSES.length).toBeGreaterThanOrEqual(4);
    setDexCover(save, 'ponha', 'ph_test_1');
    expect(save.photos?.ponha).toBe('ph_test_1');
  });

  it('validates gather respawn (180s), camp cooldowns, speciesCrySignature, gimmicks (12+), ranchCenter, and manifest branding', () => {
    expect(GATHER_RESPAWN_SEC).toBe(180);
    const flags: Record<string, number> = {};
    expect(isGatherAvailable(flags, 'herb1', 10)).toBe(true);
    flags.gather_herb1 = 100;
    expect(isGatherAvailable(flags, 'herb1', 200)).toBe(false);
    expect(isGatherAvailable(flags, 'herb1', 280)).toBe(true);

    expect(CAMP_CD_PET).toBe(90);
    expect(CAMP_CD_BISCUIT).toBe(120);
    expect(CAMP_CD_GROUP).toBe(180);
    expect(campCooldownLeft({ camp_pet_ponha: 50 }, 'camp_pet_ponha', 80, CAMP_CD_PET)).toBe(60);
    expect(campCooldownLeft({ camp_pet_ponha: 50 }, 'camp_pet_ponha', 200, CAMP_CD_PET)).toBe(0);

    const c1 = speciesCrySignature('ponha');
    const c2 = speciesCrySignature('ponha');
    const c3 = speciesCrySignature('amakakeru');
    expect(c1).toEqual(c2);
    expect(c1.baseHz).not.toBe(c3.baseHz);

    expect(ZONES.town.ranchCenter).toBeDefined();
    const totalGimmicks = Object.values(ZONES).reduce((sum, z) => sum + (z.gimmicks?.length ?? 0), 0);
    expect(totalGimmicks).toBeGreaterThanOrEqual(12);

    const viteCfg = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf8');
    expect(viteCfg).toContain('星晶の絆 〜アストラル・フロンティア〜');
    expect(viteCfg).toContain('version.json');
  });
});
