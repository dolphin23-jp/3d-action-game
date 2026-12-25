import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BOSS_EPITHETS } from '../src/game/cutscene';
import { ITEMS } from '../src/game/items';
import { QUESTS, claimQuest, claimableCount, countClaimableQuests } from '../src/game/quests';
import { newSave } from '../src/game/save';
import { STORY_EVENTS } from '../src/game/story';
import { SPECIES, knownMoves } from '../src/sim/defs';
import { BTN, ZERO_INPUT } from '../src/sim/state';
import { TUNE } from '../src/sim/tuning';
import { World } from '../src/sim/world';
import { ZONES } from '../src/world/zones';

const ROOT = path.resolve(import.meta.dirname, '..');

describe('Release Completion Overhaul', () => {
  it('defines 10 cohesive story chapters with valid zones, beats, and rewards', () => {
    expect(STORY_EVENTS.length).toBe(10);
    const ids = new Set<string>();
    for (const ev of STORY_EVENTS) {
      expect(ids.has(ev.id)).toBe(false);
      ids.add(ev.id);
      expect(ZONES[ev.zone], `invalid zone ${ev.zone} in ${ev.id}`).toBeDefined();
      expect(ev.chapter.length).toBeGreaterThan(0);
      expect(ev.title.length).toBeGreaterThan(0);
      expect(ev.summary.length).toBeGreaterThan(0);
      expect(ev.beats.length).toBeGreaterThan(0);
      if (ev.rewardItem) expect(ITEMS[ev.rewardItem], `invalid reward item ${ev.rewardItem} in ${ev.id}`).toBeDefined();
    }
    expect(ids.has('ev_prologue')).toBe(true);
    expect(ids.has('ev_ch1_meadow')).toBe(true);
    expect(ids.has('ev_ch2_harbor')).toBe(true);
    expect(ids.has('ev_ch2_seacave')).toBe(true);
    expect(ids.has('ev_ch3_snow')).toBe(true);
    expect(ids.has('ev_ch3_volcano')).toBe(true);
    expect(ids.has('ev_ch4_sanctum')).toBe(true);
    expect(ids.has('ev_ch5_canyon')).toBe(true);
    expect(ids.has('ev_ch4_ruins')).toBe(true);
    expect(ids.has('ev_ch5_skyspire')).toBe(true);
  });

  it('defines 22 quests with valid items and accurate progress evaluation', () => {
    expect(QUESTS.length).toBe(22);
    const ids = new Set<string>();
    for (const q of QUESTS) {
      expect(ids.has(q.id)).toBe(false);
      ids.add(q.id);
      if (q.reward.item) expect(ITEMS[q.reward.item], `invalid item ${q.reward.item} in ${q.id}`).toBeDefined();
    }
    const fresh = newSave('ponha', 5, 'town', 128, 104);
    expect(claimableCount(fresh)).toBe(0);
    expect(countClaimableQuests(fresh)).toBe(0);

    fresh.party[0].bond = 90;
    fresh.party[0].shiny = true;
    fresh.flags.race_clear_race_meadow = 1;
    fresh.flags.npc_ruins_kurogane_rematch = 1;
    fresh.flags.npc_sky_spire_master = 1;
    expect(claimableCount(fresh)).toBeGreaterThanOrEqual(6);

    const qBond = QUESTS.find((q) => q.id === 'q_bond_5')!;
    expect(claimQuest(fresh, qBond)).toBe(true);
    expect(fresh.items.leftovers).toBe(1);
    expect(claimQuest(fresh, qBond)).toBe(false);
  });

  it('keeps ponha Lv13 learnset invariant while adding Lv16 Dark coverage', () => {
    expect(knownMoves(SPECIES.ponha, 13)).toEqual(['happa_tobashi', 'tsuru_nagi', 'komorebi']);
    expect(knownMoves(SPECIES.ponha, 16)).toContain('gabutto_hitokami');
  });

  const flatGround = {
    size: 80,
    walkable: () => true,
    height: () => 0,
    pushOut: () => {},
  };

  it('supports Just-Dodge counter window and boosts next hit deterministically', () => {
    const mk = (): World => new World({
      seed: 777,
      ground: flatGround,
      player: [{ species: 'hokuchi', level: 20, moves: ['hinoko_bashiri'] }],
      foe: { party: [{ species: 'ponha', level: 20, moves: ['happa_tobashi'] }], aiLevel: 0 },
      playerCtrl: 'player',
    });
    const wBase = mk();
    const pBase = wBase.playerActive()!;
    const fBase = wBase.actors[wBase.sides[1].party[0]];
    pBase.x = 0; pBase.z = 0; fBase.x = 0; fBase.z = 3;
    wBase.step({ ...ZERO_INPUT, mx: 0, mz: 1, buttons: BTN.M1, target: fBase.id });
    for (let i = 0; i < 40; i++) {
      wBase.step({ ...ZERO_INPUT, target: fBase.id });
      if (wBase.events.some((e) => e.t === 'hit')) break;
    }
    const baseHit = wBase.events.find((e) => e.t === 'hit') as { dmg: number; combo?: string } | undefined;

    const wCtr = mk();
    const pCtr = wCtr.playerActive()!;
    const fCtr = wCtr.actors[wCtr.sides[1].party[0]];
    pCtr.x = 0; pCtr.z = 0; fCtr.x = 0; fCtr.z = 3;
    pCtr.counterT = TUNE.justDodgeCounterFrames;
    wCtr.step({ ...ZERO_INPUT, mx: 0, mz: 1, buttons: BTN.M1, target: fCtr.id });
    for (let i = 0; i < 40; i++) {
      wCtr.step({ ...ZERO_INPUT, target: fCtr.id });
      if (wCtr.events.some((e) => e.t === 'hit')) break;
    }
    const ctrHit = wCtr.events.find((e) => e.t === 'hit') as { dmg: number; combo?: string } | undefined;

    expect(baseHit).toBeDefined();
    expect(ctrHit).toBeDefined();
    expect(ctrHit!.combo).toContain('カウンター！');
    expect(ctrHit!.dmg).toBeGreaterThan(baseHit!.dmg);
    expect(pCtr.counterT).toBe(0);
  });

  it('triggers expanded elemental, status, and weather combos deterministically', () => {
    const testCombo = (weather: 'rain' | 'snow' | 'sandstorm' | undefined, moveId: string, status: 'brn' | 'psn' | 'par' | null, expectedLabel: string): void => {
      const w = new World({
        seed: 99,
        weather,
        ground: flatGround,
        player: [{ species: 'ponha', level: 30, moves: [moveId] }],
        foe: { party: [{ species: 'kororin', level: 40, moves: ['zutsuki_dash'] }], aiLevel: 0 },
        playerCtrl: 'player',
      });
      const p = w.playerActive()!;
      const f = w.actors[w.sides[1].party[0]];
      p.x = 0; p.z = 0; f.x = 0; f.z = 2.4;
      f.status = status;
      f.statusT = 600;
      let hitCombo: string | undefined;
      w.step({ ...ZERO_INPUT, mx: 0, mz: 1, buttons: BTN.M1, target: f.id });
      for (let i = 0; i < 90; i++) {
        f.x = 0; f.z = 2.4; f.invul = 0;
        w.step({ ...ZERO_INPUT, target: f.id });
        const h = w.events.find((e) => e.t === 'hit' && e.to === f.id);
        if (h && h.t === 'hit') { hitCombo = h.combo; break; }
      }
      expect(hitCombo, `expected combo ${expectedLabel}`).toBe(expectedLabel);
    };

    testCombo(undefined, 'awa_dama', 'brn', '蒸発コンボ！');
    testCombo(undefined, 'hinoko_bashiri', 'par', '過負荷爆発！');
    testCombo(undefined, 'hinoko_bashiri', 'psn', '毒霧爆燃！');
    testCombo('rain', 'rakurai', null, '豪雨雷撃！');
    testCombo('snow', 'hagane_issen', null, '氷雪粉砕！');
    testCombo('sandstorm', 'iwa_otoshi', null, '砂塵粉砕！');
  });

  it('validates endgame NPC held items and boss epithets', () => {
    for (const [id, title] of Object.entries(BOSS_EPITHETS)) {
      expect(SPECIES[id], `unknown species in BOSS_EPITHETS: ${id}`).toBeDefined();
      expect(title.length).toBeGreaterThan(0);
    }
    const checkKeys = ['boss_kurogane', 'champion_homura', 'kurogane_rematch', 'sky_spire_master'];
    const allNpcs = Object.values(ZONES).flatMap((z) => z.npcs ?? []);
    for (const key of checkKeys) {
      const npc = allNpcs.find((n) => n.key === key);
      expect(npc, `missing npc ${key}`).toBeDefined();
      for (const m of npc!.party) {
        if (m.heldItem) expect(ITEMS[m.heldItem], `invalid heldItem ${m.heldItem} on ${key}`).toBeDefined();
      }
    }
  });

  it('contains no stale placeholder copy in index.html or UI modules', () => {
    const files = ['index.html', 'src/game/menus.ts', 'src/game/story.ts', 'src/world/zones.ts', 'src/main.ts'];
    const banned = ['（仮題）', '3D ためし', '6 つの 大地に 61 種', '全 61 種ずかん', '9 つの 大地に 294 種'];
    for (const rel of files) {
      const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      for (const phrase of banned) {
        expect(txt.includes(phrase), `found stale copy "${phrase}" in ${rel}`).toBe(false);
      }
    }
  });
});
