import { describe, expect, it } from 'vitest';
import { buildZone } from '../src/world/zone';
import { ZONE_PILOT } from '../src/world/zonePilot';

describe('ゾーン（パイロット）', () => {
  const z = buildZone(ZONE_PILOT);

  it('同じ 定義から 同じ 地形が できる', () => {
    const z2 = buildZone(ZONE_PILOT);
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
    const q: number[] = [idx(z.field.camp.x, z.field.camp.z)];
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
  });

  it('草木と 岩が 置かれ、道と 平地には 置かれない', () => {
    expect(z.props.length).toBeGreaterThan(400);
    expect(z.props.length).toBeLessThan(4000);
    for (const p of z.props) expect(z.pathDist(p.x, p.z)).toBeGreaterThanOrEqual(4.5);
  });
});
