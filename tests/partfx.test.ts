import { describe, expect, it } from 'vitest';
import { Particles } from '../src/render/particles';
import { SPECIES_FX } from '../src/render/partfx';
import { SPECIES } from '../src/sim/defs';

describe('体の 一部の エフェクト（炎・光・粒）', () => {
  it('表に ある 種族は、すべて 実在する', () => {
    for (const id of Object.keys(SPECIES_FX)) expect(SPECIES[id], id).toBeTruthy();
  });

  it('炎に 置きかえる 部位には、かわりの 炎が ある', () => {
    for (const [id, fx] of Object.entries(SPECIES_FX)) {
      if (!fx.hide?.length) continue;
      const bones = new Set((fx.flames ?? []).flatMap((f) => (Array.isArray(f.bone) ? f.bone : [f.bone])));
      for (const b of fx.hide) expect(bones.has(b), `${id} の ${b}`).toBe(true);
    }
  });

  it('光らせる 色の 近さ・まぜる 量は、0〜1 に おさまる', () => {
    for (const [id, fx] of Object.entries(SPECIES_FX)) {
      if (!fx.glow) continue;
      expect(fx.glow.tol, id).toBeGreaterThan(0);
      expect(fx.glow.tol, id).toBeLessThanOrEqual(1);
      expect(fx.glow.mix ?? 0.85, id).toBeLessThanOrEqual(1);
    }
  });
});

describe('粒', () => {
  const one = { shape: 0 as const, x: 0, y: 1, z: 0, vx: 0, vy: 1, vz: 0, life: 0.5, size: 0.1, r: 1, g: 1, b: 1 };

  it('生きる 時間が すぎると 消える', () => {
    const p = new Particles(8);
    p.spawn(one);
    p.spawn({ ...one, life: 2 });
    expect(p.count).toBe(2);
    for (let i = 0; i < 40; i++) p.update(1 / 60, i / 60, 800, 50);
    expect(p.count).toBe(1);
    for (let i = 0; i < 100; i++) p.update(1 / 60, i / 60, 800, 50);
    expect(p.count).toBe(0);
    expect(p.points.visible).toBe(false);
  });

  it('上限を こえて 出さない', () => {
    const p = new Particles(4);
    for (let i = 0; i < 10; i++) p.spawn(one);
    expect(p.count).toBe(4);
  });

  it('上へ 動く 粒は、上へ 進む', () => {
    const p = new Particles(2);
    p.spawn({ ...one, life: 5 });
    p.update(0.5, 0, 800, 50);
    const y = (p.points.geometry.getAttribute('position').array as Float32Array)[1];
    expect(y).toBeGreaterThan(1.2);
  });
});
