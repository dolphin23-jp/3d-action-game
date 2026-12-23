import { describe, expect, it } from 'vitest';
import { buildZone } from '../src/world/zone';
import { ZONE_FIELD, ZONE_TOWN } from '../src/world/zones';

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
    // 2m 格子で 塗りつぶして つながりを 調べる
    const N = 256;
    const seen = new Uint8Array(N * N);
    const idx = (x: number, y: number): number => Math.floor(y / 2) * N + Math.floor(x / 2);
    const q: number[] = [idx(z.field.camp!.x, z.field.camp!.z)];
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

  it('ゾーンの 出入口は、行き先の 歩ける 場所に つながる', () => {
    const f = buildZone(ZONE_FIELD);
    for (const [a, b] of [[z, f], [f, z]] as const) {
      for (const e of a.exits) {
        expect(e.to).toBe(b.def.id);
        expect(b.ground.walkable(e.tx, e.tz), `${a.def.id} → ${e.to}`).toBe(true);
        // 着いた 場所が、行き先の 出入口の 中では ない（行ったり 来たりに ならない）
        for (const back of b.exits) expect(Math.hypot(back.x - e.tx, back.z - e.tz)).toBeGreaterThan(back.r + 2);
      }
    }
  });
});
