import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Sfx } from '../src/audio/sfx';
import { LOOP_CLIPS } from '../src/render/actors';
import { computeBattleCamera } from '../src/render/scene';

describe('immersion overhaul', () => {
  it('LOOP_CLIPS includes ecology, riding, and stealth loop clips', () => {
    for (const clip of [
      'sleep_loop',
      'eat',
      'ride_sit',
      'ride_lean',
      'ride_stand',
      'crouch_idle',
      'crouch_move',
    ]) {
      expect(LOOP_CLIPS.has(clip)).toBe(true);
    }
  });

  it('computeBattleCamera frames closer with over-the-shoulder offset in close mode', () => {
    const closeM = computeBattleCamera('close', 6, 'M', false, 0);
    const stdM = computeBattleCamera('standard', 6, 'M', false, 0);
    expect(closeM.dist).toBeLessThan(stdM.dist);
    expect(closeM.shoulder).toBeGreaterThan(0);
    expect(stdM.shoulder).toBe(0);
    expect(closeM.wantPitch).toBeLessThan(stdM.wantPitch);

    // 体格・ボス補正で視界が窮屈にならないように距離が伸び、見上げ角が下がる
    const closeS = computeBattleCamera('close', 6, 'S', false, 0);
    const closeL = computeBattleCamera('close', 6, 'L', false, 0);
    const closeXL = computeBattleCamera('close', 6, 'XL', false, 0);
    const closeBoss = computeBattleCamera('close', 6, 'XL', true, 0);
    expect(closeS.dist).toBeLessThan(closeM.dist);
    expect(closeM.dist).toBeLessThan(closeL.dist);
    expect(closeL.dist).toBeLessThan(closeXL.dist);
    expect(closeXL.dist).toBeLessThan(closeBoss.dist);
    expect(closeBoss.wantPitch).toBeLessThan(closeM.wantPitch);
    expect(closeBoss.lookYOffset).toBeGreaterThan(closeM.lookYOffset);

    // 必殺ズーム中は寄り、安全下限 3.6m を割らない
    const zoomMid = computeBattleCamera('close', 6, 'M', false, 0.5);
    expect(zoomMid.dist).toBeLessThan(closeM.dist);
    const clamped = computeBattleCamera('close', 0, 'S', false, 0.5);
    expect(clamped.dist).toBeGreaterThanOrEqual(3.6);
  });

  it('Sfx immersion methods are safe no-ops without AudioContext', () => {
    const sfx = new Sfx();
    expect(() => {
      sfx.unlock();
      sfx.setAmbience('meadow');
      sfx.setAmbience('volcano');
      sfx.setAmbience('harbor');
      sfx.setAmbience('snow');
      sfx.setVolume(0.6);
      sfx.setEnabled(false);
      sfx.setEnabled(true);
      sfx.step(0.8);
      sfx.charge('fire');
      sfx.charge('electric');
      sfx.cry('S', 'fairy', false);
      sfx.cry('M', 'grass', false);
      sfx.cry('L', 'dragon', false);
      sfx.cry('XL', 'fire', true);
      sfx.hit(2, true, 'fire');
    }).not.toThrow();
  });

  it('pack 3 3D VFX GLBs exist and are registered in manifest.json', () => {
    const root = process.cwd();
    const manifestPath = join(root, 'public', 'models', 'manifest.json');
    if (!existsSync(manifestPath)) {
      execFileSync(process.execPath, [join(root, 'tools', 'art', 'manifest.mjs')], { cwd: root });
    }
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf-8')) as {
      models?: { id: string; kind: string; path: string }[];
    };
    const entries = manifest.models ?? [];
    for (const id of ['fx_ground_crater', 'fx_slash_wave', 'fx_roar_rings', 'fx_aura_enrage']) {
      const glbPath = join(root, 'public', 'models', 'fx', `${id}.glb`);
      expect(existsSync(glbPath), `${id}.glb should exist`).toBe(true);
      const found = entries.find((e) => e.id === id && e.kind === 'fx');
      expect(found, `${id} should be registered as kind=fx in manifest.json`).toBeDefined();
    }
  });
});
