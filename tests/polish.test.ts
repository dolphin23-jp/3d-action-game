import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOOP_CLIPS } from '../src/render/actors';

interface GlbJson {
  asset?: { generator?: string };
  meshes: { primitives: { attributes: Record<string, number> }[] }[];
  accessors: { min?: number[]; max?: number[] }[];
  animations?: { name: string }[];
}

function readGlbJson(path: string): GlbJson {
  const buf = readFileSync(path);
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x46546c67) throw new Error(`Not a GLB: ${path}`);
  const chunkLen = buf.readUInt32LE(12);
  const jsonStr = buf.subarray(20, 20 + chunkLen).toString('utf-8');
  return JSON.parse(jsonStr) as GlbJson;
}

const SCULPTED_FLAGSHIPS = ['hyougajika', 'toudaimori', 'fuusha'];

describe('deep polish & full upgrade verification', () => {
  const root = process.cwd();

  it('all 294 monsters are high-def sculpted with rigs, <=2MB size, valid 3D volume, and v5 clips', () => {
    const dir = join(root, 'public', 'models', 'monster');
    const rigDir = join(root, 'art', 'src', 'gen3d', 'rigs');
    const files = readdirSync(dir).filter((f) => f.endsWith('.glb')).sort();
    expect(files.length).toBe(294);

    let fullDepthCount = 0;
    for (const file of files) {
      const id = file.replace(/\.glb$/, '');
      const fullPath = join(dir, file);
      expect(statSync(fullPath).size, `${id} exceeds 2MB`).toBeLessThanOrEqual(2 * 1024 * 1024);
      expect(existsSync(join(rigDir, `${id}.json`)), `${id} missing rig JSON`).toBe(true);

      const gltf = readGlbJson(fullPath);
      expect(
        gltf.asset?.generator ?? '',
        `${id} is not a Blender-sculpted high-def model`,
      ).toContain('Khronos glTF Blender I/O');

      const posAccIdx = gltf.meshes[0].primitives[0].attributes.POSITION;
      const posAcc = gltf.accessors[posAccIdx];
      expect(posAcc.min && posAcc.max, `${id} missing POSITION bounds`).toBeTruthy();
      const dy = posAcc.max![1] - posAcc.min![1];
      const dz = posAcc.max![2] - posAcc.min![2];
      const ratio = dz / Math.max(dy, 1e-6);

      expect(dy, `${id} height too small`).toBeGreaterThan(0.2);
      expect(ratio, `${id} unnaturally flat (dz/dy=${ratio.toFixed(3)})`).toBeGreaterThanOrEqual(0.18);
      if (ratio >= 0.28) fullDepthCount += 1;

      if (SCULPTED_FLAGSHIPS.includes(id)) {
        expect((gltf.animations ?? []).length, `${id} sculpted flagship clips`).toBeGreaterThanOrEqual(25);
      }
      if (id === 'itomaki_mihate') {
        expect(dy, 'itomaki_mihate height normalized').toBeGreaterThanOrEqual(0.48);
      }

      const clipNames = new Set((gltf.animations ?? []).map((a) => a.name));
      for (const req of ['victory', 'counter_ready', 'fidget']) {
        expect(clipNames.has(req), `${id} missing clip ${req}`).toBe(true);
      }
    }

    expect(fullDepthCount, `expected >=288 monsters with dz/dy >= 0.28, got ${fullDepthCount}`).toBeGreaterThanOrEqual(288);
  });

  it('all 13 human characters have victory_cheer clip and MOTION_CATALOG.json is v5 with 307 models', () => {
    const dir = join(root, 'public', 'models', 'character');
    const files = readdirSync(dir).filter((f) => f.endsWith('.glb')).sort();
    expect(files.length).toBe(13);

    for (const file of files) {
      const gltf = readGlbJson(join(dir, file));
      const clipNames = new Set((gltf.animations ?? []).map((a) => a.name));
      expect(clipNames.has('victory_cheer'), `${file} missing victory_cheer`).toBe(true);
    }

    const cat = JSON.parse(readFileSync(join(root, 'art', 'src', 'gen3d', 'MOTION_CATALOG.json'), 'utf-8')) as {
      version: number;
      total_models: number;
      ecology_emotion_clips: string[];
      human_ride_stealth_clips: string[];
      species: Record<string, unknown>;
    };
    expect(cat.version).toBe(5);
    expect(cat.total_models).toBe(307);
    expect(Object.keys(cat.species).length).toBe(307);
    expect(cat.ecology_emotion_clips).toEqual(expect.arrayContaining(['victory', 'counter_ready', 'fidget']));
    expect(cat.human_ride_stealth_clips).toContain('victory_cheer');
  });

  it('actors.ts prevents dry-land swim_dash, upgrades 4-step cel ramp, locks saddle, and wires new clips', () => {
    expect(LOOP_CLIPS.has('counter_ready')).toBe(true);
    const src = readFileSync(join(root, 'src', 'render', 'actors.ts'), 'utf-8');
    // 陸上 updateMixer は swim_dash を絶対に選ばない（animateRide の onWater のみ）
    const mixerStart = src.indexOf('private updateMixer(');
    const mixerEnd = src.indexOf('private animateParts(');
    const mixerBody = src.slice(mixerStart, mixerEnd);
    expect(mixerBody).not.toContain("'swim_dash'");
    expect(src).toContain('getSeatWorldTransform(');
    expect(src).toContain('placeLocked(');
    expect(src).toContain('playVictory(');
    expect(src).toContain("pickClip('victory'");
    expect(src).toContain("hasClip('counter_ready')");
    expect(src).toContain("hasClip('fidget')");
    expect(src).toContain('4, 1, THREE.RGBAFormat');
  });

  it('models.ts disables frustumCulled on SkinnedMeshes, outlines, and LODs', () => {
    const src = readFileSync(join(root, 'src', 'render', 'models.ts'), 'utf-8');
    const matches = src.match(/frustumCulled\s*=\s*false/g) ?? [];
    expect(matches.length).toBeGreaterThanOrEqual(5);
  });

  it('terrain.ts maps all 10 biomes including far-LOD palettes and disables grass in sea_cave', () => {
    const src = readFileSync(join(root, 'src', 'render', 'terrain.ts'), 'utf-8');
    for (const biome of ['canyon', 'mist', 'ruins', 'sea_cave', 'sky_spire', 'snow', 'volcano', 'harbor', 'sanctum']) {
      expect(src, `terrain.ts missing biome ${biome}`).toContain(`biome === '${biome}'`);
    }
    expect(src).toContain('const farPal =');
    expect(src).toContain('farPal.leaf1');
    expect(src).toContain('farPal.rock');
    expect(src).toContain("biome === 'sea_cave') return");
  });

  it('scene.ts locks rider saddle, samples camera ridge clearance, fixes sea_cave weather, adds reticle & status VFX', () => {
    const src = readFileSync(join(root, 'src', 'render', 'scene.ts'), 'utf-8');
    expect(src).toContain('getSeatWorldTransform(');
    expect(src).toContain('placeLocked(');
    expect(src).toContain('this.targetRing');
    expect(src).toContain("b === 'sea_cave'");
    expect(src).toContain('requiredCy');
    expect(src).toContain("a.status === 'brn'");
    expect(src).toContain("a.status === 'psn'");
    expect(src).toContain("a.status === 'par'");
  });

  it('input.ts, race.ts, and vfx.ts fix text-field capture, KeyX conflict, cancel button rebuild, and material leaks', () => {
    const inputSrc = readFileSync(join(root, 'src', 'engine', 'input.ts'), 'utf-8');
    expect(inputSrc).not.toContain('KeyX: BTN.DESCEND');
    expect(inputSrc).toContain('isTextField(');

    const raceSrc = readFileSync(join(root, 'src', 'game', 'race.ts'), 'utf-8');
    expect(raceSrc).not.toContain('el.innerHTML =');
    expect(raceSrc).toContain('raceGuideArrowEl');

    const vfxSrc = readFileSync(join(root, 'src', 'render', 'vfx.ts'), 'utf-8');
    expect(vfxSrc).toContain('mesh.material.dispose()');
  });

  it('contains zero copyrighted franchise names (AGENTS.md §8)', () => {
    const filesToCheck = [
      'src/render/actors.ts',
      'src/render/models.ts',
      'src/render/terrain.ts',
      'src/render/scene.ts',
      'src/render/vfx.ts',
      'src/engine/input.ts',
      'src/game/race.ts',
      'src/game/camp.ts',
      'src/sim/ai.ts',
      'tests/polish.test.ts',
    ];
    // Encode forbidden tokens via base64 so the test file itself stays clean
    const banned = ['cG9rZW1vbg==', 'cGlrYWNodQ==', 'bmludGVuZG8=', 'emVsZGE=', 'Z2Vuc2hpbg==', 'cGFsd29ybGQ=', 'bW9uc3RlciBodW50ZXI=', 'ZGlnaW1vbg=='].map(
      (b) => Buffer.from(b, 'base64').toString('utf-8'),
    );
    for (const rel of filesToCheck) {
      const content = readFileSync(join(root, rel), 'utf-8').toLowerCase();
      for (const word of banned) {
        expect(content.includes(word), `${rel} contains forbidden name`).toBe(false);
      }
    }
  });
});
