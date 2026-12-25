import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ITEMS } from '../src/game/items';
import { SPECIES } from '../src/sim/defs';
import { buildZone, type Zone } from '../src/world/zone';
import { ZONE_FIELD, ZONE_ORDER, ZONE_TOWN, ZONES } from '../src/world/zones';

function bfs2m(z: Zone, sx: number, sz: number): { seen: Uint8Array; N: number; idx: (x: number, y: number) => number } {
  const N = Math.ceil(z.size / 2);
  const seen = new Uint8Array(N * N);
  const idx = (x: number, y: number): number => Math.floor(y / 2) * N + Math.floor(x / 2);
  const q: number[] = [idx(sx, sz)];
  seen[q[0]] = 1;
  while (q.length) {
    const c = q.pop()!;
    const cx = c % N, cy = Math.floor(c / N);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const k = ny * N + nx;
      if (seen[k] || !z.ground.walkable(nx * 2 + 1, ny * 2 + 1)) continue;
      seen[k] = 1; q.push(k);
    }
  }
  return { seen, N, idx };
}

describe('ゾーン（フィールド）', () => {
  const z = buildZone(ZONE_FIELD);

  it('同じ 定義から 同じ 地形が できる', () => {
    const z2 = buildZone(ZONE_FIELD);
    expect(Array.from(z2.heights.slice(0, 2000))).toEqual(Array.from(z.heights.slice(0, 2000)));
    expect(z2.props.length).toBe(z.props.length);
  });

  it('歩ける 場所が じゅうぶん ある', () => {
    let ok = 0, all = 0;
    for (let x = 10; x < 502; x += 4) for (let y = 10; y < 502; y += 4) { all++; if (z.ground.walkable(x, y)) ok++; }
    expect(ok / all).toBeGreaterThan(0.45);
  });

  it('たき火から、すべての 群れと トレーナーへ 歩いて 行ける', () => {
    const { seen, idx } = bfs2m(z, z.field.camp!.x, z.field.camp!.z);
    for (const w of z.field.wild) expect(seen[idx(w.x, w.z)], `${w.species} (${w.x.toFixed(0)}, ${w.z.toFixed(0)})`).toBe(1);
    for (const n of z.field.npcs) expect(seen[idx(n.x, n.z)], n.name).toBe(1);
    for (const e of z.exits) expect(seen[idx(e.x, e.z)], `出入口 ${e.label}`).toBe(1);
    expect(seen[idx(z.field.start!.x, z.field.start!.z)], '始まる 場所').toBe(1);
  });

  it('草木と 岩が 置かれ、道と 平地には 置かれない', () => {
    expect(z.props.length).toBeGreaterThan(400);
    expect(z.props.length).toBeLessThan(4000);
    for (const p of z.props) expect(z.pathDist(p.x, p.z)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('ゾーン（町）', () => {
  const z = buildZone(ZONE_TOWN);

  it('建物は 箱の 当たりを 持ち、中へ 入れない', () => {
    const b = ZONE_TOWN.buildings![0];
    const p = { x: b.x + 0.3, z: b.z + 0.2 };
    z.ground.pushOut(p, 0.4);
    const hw = (b.w * (b.s ?? 1)) / 2, hd = (b.d * (b.s ?? 1)) / 2;
    expect(Math.abs(p.x - b.x) >= hw + 0.39 || Math.abs(p.z - b.z) >= hd + 0.39).toBe(true);
    // 角の 外は 押されない
    const q = { x: b.x + hw + 2, z: b.z + hd + 2 };
    z.ground.pushOut(q, 0.4);
    expect(q).toEqual({ x: b.x + hw + 2, z: b.z + hd + 2 });
  });

  it('始まる 場所から、すべての 人と 出入口へ 歩いて 行ける（建物と 柵を よけて）', () => {
    const N = 256;
    const seen = new Uint8Array(N * N);
    const free = (x: number, y: number): boolean => {
      if (!z.ground.walkable(x, y)) return false;
      const p = { x, z: y };
      z.ground.pushOut(p, 0.4);
      return Math.abs(p.x - x) + Math.abs(p.z - y) < 0.6;
    };
    const s = z.field.start!;
    const q: number[] = [Math.floor(s.z) * N + Math.floor(s.x)];
    seen[q[0]] = 1;
    while (q.length) {
      const c = q.pop()!;
      const cx = c % N, cy = Math.floor(c / N);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const k = ny * N + nx;
        if (seen[k] || !free(nx + 0.5, ny + 0.5)) continue;
        seen[k] = 1; q.push(k);
      }
    }
    const near = (x: number, y: number, r: number): boolean => {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (seen[Math.floor(y + dy) * N + Math.floor(x + dx)]) return true;
      return false;
    };
    for (const p of z.people) expect(near(p.x, p.z, 2), p.name).toBe(true);
    for (const e of z.exits) expect(near(e.x, e.z, 1), e.label).toBe(true);
    expect(z.field.wild.length).toBe(0);
    expect(z.people.some((p) => p.role === 'leader' && p.npc === 0)).toBe(true);
  });
});

describe('全 11 ゾーンの 接続と 294 種の 生息分布', () => {
  const built: Record<string, Zone> = {};
  for (const id of ZONE_ORDER) built[id] = buildZone(ZONES[id]);

  it('全ゾーンの 出入口は、行き先の 歩ける 場所に つながる', () => {
    expect(ZONE_ORDER.length).toBe(11);
    for (const id of ZONE_ORDER) {
      const a = built[id];
      for (const e of a.exits) {
        const b = built[e.to];
        expect(b, `${id} → ${e.to}`).toBeDefined();
        expect(b.ground.walkable(e.tx, e.tz), `${id} → ${e.to} (${e.tx}, ${e.tz})`).toBe(true);
        for (const back of b.exits) expect(Math.hypot(back.x - e.tx, back.z - e.tz), `${id}→${e.to} 戻り口`).toBeGreaterThan(back.r + 2);
      }
    }
  });

  it('全フィールドゾーンで たき火から すべての 野生・NPC・宝箱・出入口へ 歩いて 行ける', () => {
    for (const id of ZONE_ORDER) {
      const z = built[id];
      if (z.def.kind !== 'field') continue;
      const origin = z.field.camp ?? z.field.start!;
      const { seen, idx } = bfs2m(z, origin.x, origin.z);
      for (const w of z.field.wild) expect(seen[idx(w.x, w.z)], `${id}: ${w.species}`).toBe(1);
      for (const n of z.field.npcs) expect(seen[idx(n.x, n.z)], `${id}: ${n.name}`).toBe(1);
      for (const e of z.exits) expect(seen[idx(e.x, e.z)], `${id}: exit ${e.label}`).toBe(1);
      for (const t of z.treasures) expect(seen[idx(t.x, t.z)], `${id}: chest ${t.key}`).toBe(1);
      for (const s of z.springs) expect(seen[idx(s.x, s.z)], `${id}: spring`).toBe(1);
      expect(seen[idx(z.field.start!.x, z.field.start!.z)], `${id}: start`).toBe(1);
    }
  });

  it('全 294 種の モンスターが 11 ゾーンの どこかに 野生出現する', () => {
    const seen = new Set<string>();
    for (const id of ZONE_ORDER) {
      for (const w of built[id].field.wild) seen.add(w.species);
    }
    const missing = Object.keys(SPECIES).filter((id) => !seen.has(id));
    expect(missing).toEqual([]);
  });

  it('全ゾーンの 宝箱アイテム・建物・小物・人物モデル・BGM・採集ノード・上昇気流が 実在する', async () => {
    const { RECIPES } = await import('../src/game/items');
    for (const r of RECIPES) {
      expect(ITEMS[r.out], `recipe out ${r.out}`).toBeDefined();
      for (const mat of Object.keys(r.cost)) expect(ITEMS[mat], `recipe cost ${mat}`).toBeDefined();
    }
    for (const extraBgm of ['cave', 'tower', 'title', 'ending', 'legend_battle', 'champion_battle', 'mh_canyon', 'mh_fogsea', 'mh_plains_night', 'mh_fogsea_night']) {
      expect(existsSync(`public/audio/bgm/${extraBgm}.m4a`), `bgm ${extraBgm}.m4a`).toBe(true);
      expect(existsSync(`public/audio/bgm/${extraBgm}.json`), `bgm ${extraBgm}.json`).toBe(true);
    }
    for (const id of ZONE_ORDER) {
      const z = built[id];
      if (z.def.bgm) {
        expect(existsSync(`public/audio/bgm/${z.def.bgm}.m4a`), `${id}: bgm ${z.def.bgm}.m4a`).toBe(true);
        expect(existsSync(`public/audio/bgm/${z.def.bgm}.json`), `${id}: bgm ${z.def.bgm}.json`).toBe(true);
      }
      if (z.def.kind === 'field') {
        expect(z.gatherables.length, `${id}: gatherables`).toBeGreaterThanOrEqual(6);
      }
      for (const t of z.treasures) {
        if (t.item) expect(ITEMS[t.item], `${id}: ${t.key} item ${t.item}`).toBeDefined();
      }
      for (const p of z.people) {
        expect(existsSync(`public/models/character/${p.model}.glb`), `${id}: ${p.model}`).toBe(true);
      }
      for (const q of z.placed) {
        const isBld = q.model.startsWith('bld_');
        const path = `public/models/${isBld ? 'building' : 'prop'}/${q.model}.glb`;
        expect(existsSync(path), `${id}: ${path}`).toBe(true);
      }
    }
    expect(built.sky_spire.thermals.length).toBeGreaterThanOrEqual(5);
    expect(built.sea_cave.thermals.length).toBeGreaterThanOrEqual(2);
  });

  it('全ゾーンの天候・水上/飛行判定・ジャンプ台・クリスタルスイッチが正常に機能する', () => {
    for (const id of ZONE_ORDER) {
      const z = built[id];
      expect(z.def.weather, `${id}: weather`).toBeDefined();
      expect(typeof z.ground.waterWalkable).toBe('function');
      expect(typeof z.ground.flyWalkable).toBe('function');
      expect(typeof z.ground.isWater).toBe('function');
      expect(typeof z.ground.tallGrassAt).toBe('function');
      for (const jp of z.jumpPads) {
        expect(z.ground.walkable(jp.x, jp.z), `${id}: jumpPad start`).toBe(true);
        expect(z.ground.walkable(jp.tx, jp.tz), `${id}: jumpPad landing`).toBe(true);
      }
      for (const sw of z.switches) {
        expect(z.ground.walkable(sw.x, sw.z), `${id}: switch ${sw.key}`).toBe(true);
        if (sw.rewardItem) expect(ITEMS[sw.rewardItem], `${id}: switch item`).toBeDefined();
      }
    }
    // ワカクサの池中心は通常歩行不可だが水上ライド・飛行ライドなら通行可能
    const field = built.field;
    expect(field.ground.walkable(168, 248)).toBe(false);
    expect(field.ground.waterWalkable!(168, 248)).toBe(true);
    expect(field.ground.flyWalkable!(168, 248)).toBe(true);
    expect(field.ground.isWater!(168, 248)).toBe(true);
  });

  it('全 22 種のサブクエストが有効なアイテム報酬を持ち、達成・受取できる', async () => {
    const { QUESTS, claimQuest, isClaimed } = await import('../src/game/quests');
    const { newSave } = await import('../src/game/save');
    expect(QUESTS.length).toBe(22);
    const s = newSave('ponha', 5, 'town', 128, 104);
    for (const q of QUESTS) {
      if (q.reward.item) expect(ITEMS[q.reward.item], `quest ${q.id}`).toBeDefined();
      const p = q.check(s);
      expect(p.max).toBeGreaterThan(0);
    }
    // 3 種類捕獲して最初のクエストを受取テスト
    s.dex.kororin = 2; s.dex.kanoko = 2;
    const q0 = QUESTS[0];
    expect(q0.check(s).done).toBe(true);
    expect(claimQuest(s, q0)).toBe(true);
    expect(isClaimed(s, q0)).toBe(true);
    expect(claimQuest(s, q0)).toBe(false);
  });

  it('フェーズ 4：10章ストーリー・8段階図鑑報酬・3ライドレース・JSONセーブ入出力が整合する', async () => {
    const { STORY_EVENTS, DEX_MILESTONES, claimDexMilestone } = await import('../src/game/story');
    const { RACE_COURSES } = await import('../src/game/race');
    const { bondRank } = await import('../src/game/camp');
    const { newSave, exportSaveJson, importSaveJson } = await import('../src/game/save');

    expect(STORY_EVENTS.length).toBe(10);
    for (const ev of STORY_EVENTS) {
      expect(ZONES[ev.zone], `story zone ${ev.zone}`).toBeDefined();
      expect(ev.beats.length).toBeGreaterThanOrEqual(2);
      if (ev.rewardItem) expect(ITEMS[ev.rewardItem], `story item ${ev.rewardItem}`).toBeDefined();
    }

    expect(DEX_MILESTONES.length).toBe(8);
    const s = newSave('ponha', 5, 'town', 128, 104);
    expect(s.party[0].bond).toBe(10);
    for (const m of DEX_MILESTONES) {
      expect(ITEMS[m.item], `dex milestone ${m.id}`).toBeDefined();
    }
    for (const sp of ['kororin', 'kanoko', 'watabo', 'hiitachi']) s.dex[sp] = 2;
    expect(claimDexMilestone(s, DEX_MILESTONES[0])).toBe(true);
    expect(claimDexMilestone(s, DEX_MILESTONES[0])).toBe(false);

    expect(RACE_COURSES.length).toBe(3);
    for (const rc of RACE_COURSES) {
      expect(ZONES[rc.zone], `race zone ${rc.zone}`).toBeDefined();
      expect(ITEMS[rc.rewardItem], `race item ${rc.rewardItem}`).toBeDefined();
      expect(rc.rings.length).toBe(8);
    }

    expect(bondRank(0).lv).toBe(1);
    expect(bondRank(40).lv).toBe(3);
    expect(bondRank(95).lv).toBe(5);

    const json = exportSaveJson(s);
    const parsed = importSaveJson(json);
    expect(parsed).not.toBeNull();
    expect(parsed!.party[0].species).toBe('ponha');
    expect(parsed!.money).toBe(s.money);
    expect(importSaveJson('{"bad":true}')).toBeNull();
  });
});

