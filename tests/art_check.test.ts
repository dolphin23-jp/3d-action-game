// アートの検品ツール（tools/art/check.mjs）のテスト。
// tools/art/make_fixture.mjs の関数で小さな .glb を作り、合格する物が合格し、
// わざと規格から外した物が「期待した理由」で不合格になることを確かめる。

//
// このファイルは tsc（npm run build）の対象なので、Node の型（@types/node）に頼らない。
// ファイルの読み書きは make_fixture.mjs の道具（makeWorkDir・writeTree）に任せ、バイト列は Uint8Array で持つ。

import { afterAll, describe, expect, it } from 'vitest';
import { stringify as toYaml } from 'yaml';
import {
  LIMITS,
  REPO_ROOT,
  checkAll,
  checkFile,
  checkModel,
  formatReport,
  imageSize,
  isValidName,
  main,
  parseGlb,
  readJob,
  validateJob,
  type CheckItem,
} from '../tools/art/check.mjs';
import {
  FIXTURES,
  FIXTURE_JOB,
  GlbBuilder,
  buildFixtureGlb,
  jobFor,
  makePng,
  makeWorkDir,
  removeWorkDir,
  writeFixtures,
  writeTree,
} from '../tools/art/make_fixture.mjs';

/** その水準になった検査の符号（重なりを除いて並べる） */
function codes(items: CheckItem[], level: 'fail' | 'warn'): string[] {
  return [...new Set(items.filter((i) => i.level === level).map((i) => i.code))].sort();
}

const bytes = (text: string) => new TextEncoder().encode(text);

// 一時ファイルはリポジトリの tmp/（.gitignore ずみ）に置き、終わったら消す
const work = makeWorkDir('art-check-test-');
afterAll(() => removeWorkDir(work));

describe('.glb を読む', () => {
  it('ヘッダ・JSON・BIN を読める', () => {
    const { json, bin, length } = parseGlb(buildFixtureGlb());
    expect(json.asset.version).toBe('2.0');
    expect(json.nodes.map((n: { name: string }) => n.name)).toContain('arm_L');
    expect(bin).not.toBeNull();
    expect(length).toBe(buildFixtureGlb().length);
  });

  it('.glb でないもの・途中で切れたものは読めない', () => {
    expect(() => parseGlb(bytes('これは .glb ではありません'))).toThrow();
    const glb = buildFixtureGlb();
    expect(() => parseGlb(glb.subarray(0, glb.length - 100))).toThrow();
    const r = checkModel(bytes('glTF ではない'), FIXTURE_JOB);
    expect(r.verdict).toBe('fail');
    expect(codes(r.items, 'fail')).toEqual(['format']);
  });

  it('画像の大きさをヘッダから読める（PNG・JPEG・WebP）', () => {
    expect(imageSize(makePng(48, 32))).toEqual({ format: 'png', width: 48, height: 32 });
    // JPEG: SOI → APP0 → SOF0（高さ 32、幅 48）
    const jpeg = Uint8Array.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00,
      0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x20, 0x00, 0x30, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
    ]);
    expect(imageSize(jpeg)).toEqual({ format: 'jpeg', width: 48, height: 32 });
    // WebP（VP8X）: 幅と高さは 1 を引いた 24 ビット
    const webp = new Uint8Array(30);
    webp.set(bytes('RIFF'), 0);
    webp.set(bytes('WEBP'), 8);
    webp.set(bytes('VP8X'), 12);
    webp[24] = 47;
    webp[27] = 31;
    expect(imageSize(webp)).toEqual({ format: 'webp', width: 48, height: 32 });
    expect(imageSize(bytes('画像ではない'))).toBeNull();
  });
});

describe('合格する例と、不合格にした例', () => {
  it('例が十分にそろっている（三角形・原点・部位・法線マップをふくむ）', () => {
    const names = FIXTURES.map((f) => f.name);
    for (const must of ['ok_biped', 'ok_floater', 'fail_too_many_tris', 'fail_origin_side', 'fail_missing_part', 'fail_normal_map']) {
      expect(names).toContain(must);
    }
  });

  for (const f of FIXTURES) {
    const want = f.fail.length > 0 ? `不合格（${f.fail.join('・')}）` : f.warn.length > 0 ? `注意（${f.warn.join('・')}）` : '合格';
    it(`${f.name}: ${f.about} → ${want}`, () => {
      const r = checkModel(buildFixtureGlb(f.opts), jobFor(f), { fileName: `${f.name}.glb` });
      // 不合格・注意の理由が、期待したものとちょうど同じ（ほかの検査は巻きこまれない）
      expect(codes(r.items, 'fail')).toEqual([...f.fail].sort());
      expect(codes(r.items, 'warn')).toEqual([...f.warn].sort());
      expect(r.verdict).toBe(f.fail.length > 0 ? 'fail' : f.warn.length > 0 ? 'warn' : 'pass');
    });
  }

  it('数えた値が正しい（三角形・高さ・テクスチャ）', () => {
    const r = checkModel(buildFixtureGlb(), FIXTURE_JOB);
    expect(r.stats?.triangles).toBe(5 * 12); // 箱 5 個
    expect(r.stats?.height).toBeCloseTo(0.5, 5);
    expect(r.stats?.bounds?.min[1]).toBeCloseTo(0, 5);
    expect(r.stats?.textures).toEqual([{ name: 'base_color', format: 'png', width: 256, height: 256 }]);
    const many = checkModel(buildFixtureGlb({ bodySubdiv: 20 }), FIXTURE_JOB);
    expect(many.stats?.triangles).toBe(12 * 20 * 20 + 4 * 12);
  });

  it('サイズクラスで上限が変わる（同じモデルでも L なら三角形は合格）', () => {
    const glb = buildFixtureGlb({ bodySubdiv: 27 }); // 8,796
    expect(codes(checkModel(glb, { ...FIXTURE_JOB, size_class: 'M' }).items, 'fail')).toEqual(['triangles']);
    expect(codes(checkModel(glb, { ...FIXTURE_JOB, size_class: 'L' }).items, 'fail')).toEqual([]);
    expect(LIMITS.monster.M.tris).toBe(8000);
    expect(LIMITS.monster.L.tris).toBe(10000);
  });

  it('高さは ±10% まで合格', () => {
    expect(checkModel(buildFixtureGlb({ geomScale: 1.08 }), FIXTURE_JOB).verdict).toBe('pass');
    expect(codes(checkModel(buildFixtureGlb({ geomScale: 1.12 }), FIXTURE_JOB).items, 'fail')).toEqual(['height']);
    expect(codes(checkModel(buildFixtureGlb({ geomScale: 0.88 }), FIXTURE_JOB).items, 'fail')).toEqual(['height']);
  });

  it('mouth の目印がなければ、向きは「目で確認」の注意になる', () => {
    const job = { ...FIXTURE_JOB, sockets: ['overhead', 'hit_center', 'ground'] };
    const r = checkModel(buildFixtureGlb({ omit: ['mouth'] }), job);
    expect(r.verdict).toBe('warn');
    expect(codes(r.items, 'warn')).toEqual(['facing']);
    expect(r.items.find((i) => i.code === 'facing')?.message).toContain('目で確認');
  });

  it('TRIANGLES 以外の描きかたは注意', () => {
    const g = new GlbBuilder();
    g.json.materials.push({ name: 'mat' });
    const mesh = g.addBoxMesh('body_mesh', [0, 0.25, 0], [0.3, 0.5, 0.3]);
    g.json.meshes[mesh].primitives[0].mode = 5; // TRIANGLE_STRIP
    g.addNode({ name: 'body', mesh });
    const r = checkModel(g.build(), { id: 'prop_box', kind: 'prop', height_m: 0.5 });
    expect(codes(r.items, 'warn')).toContain('mode');
    expect(codes(r.items, 'fail')).toEqual([]);
  });

  it('ファイルが大きすぎると不合格（上限 2MB、ヌシは 4MB）', () => {
    const g = new GlbBuilder();
    g.json.materials.push({ name: 'mat' });
    g.addNode({ name: 'body', mesh: g.addBoxMesh('body_mesh', [0, 0.25, 0], [0.3, 0.5, 0.3]) });
    g.addView(new Uint8Array(3 * 1024 * 1024)); // 使わない 3MB のデータ
    const glb = g.build();
    const job = { ...FIXTURE_JOB, parts: ['body'], sockets: [] };
    expect(codes(checkModel(glb, job).items, 'fail')).toContain('file_size');
    expect(codes(checkModel(glb, { ...job, boss: true }).items, 'fail')).not.toContain('file_size');
  });
});

describe('名前の決まり', () => {
  it('半角の英小文字・数字・アンダースコア。左右の印だけ大文字を許す', () => {
    for (const ok of ['body', 'tail_01', 'arm_L', 'leg_FR', 'tuft_L', 'hit_center', 'arm_L_mesh']) expect(isValidName(ok)).toBe(true);
    for (const ng of ['Body', 'Cube.001', 'arm-L', 'arm_l ', 'うで', '', 'leg_Front', '_body']) expect(isValidName(ng)).toBe(false);
  });
});

describe('発注書', () => {
  it('テスト用の発注書は決まりどおり', () => {
    expect(validateJob(FIXTURE_JOB).filter((i) => i.level !== 'ok')).toEqual([]);
  });

  it('決まりに合わない項目を見つける', () => {
    const bad = { ...FIXTURE_JOB, size_class: 'XXXL', archetype: 'hexapod', status: 'done', types: ['くさ'], palette: ['red'] };
    const text = validateJob(bad, 'mon_wrong_name.yaml').filter((i) => i.level === 'fail').map((i) => i.message).join('\n');
    for (const word of ['size_class', 'archetype', 'status', 'types', 'palette', 'ファイル名']) expect(text).toContain(word);
  });

  it('リポジトリの発注書と台帳は、不合格がない', () => {
    const report = checkAll(REPO_ROOT);
    const failed = report.results.filter((r) => r.verdict === 'fail').map((r) => `${r.id}: ${r.items.filter((i) => i.level === 'fail').map((i) => i.message).join(' / ')}`);
    expect(failed).toEqual([]);
    const ids = report.results.map((r) => r.job ?? r.id);
    for (const id of ['style_base', 'watabo', 'hiitachi', 'runemask', 'prop_pilot_set']) expect(ids).toContain(id);
  });

  it('パイロットの 3 種は、二足・四足・浮遊が 1 つずつ', () => {
    const archetypes = ['watabo', 'hiitachi', 'runemask'].map((id) => readJob(`${REPO_ROOT}/art/jobs/mon_${id}.yaml`).archetype);
    expect(archetypes.sort()).toEqual(['biped', 'floater', 'quadruped']);
  });
});

describe('リポジトリ全体の検品（発注書・台帳・納品物）', () => {
  /** 仮のリポジトリを作る。files は 直下からのパス → 中身 */
  const makeRepo = (name: string, files: Record<string, string | Uint8Array>) => writeTree(`${work}/${name}`, files);
  const ledger = (items: object[]) => JSON.stringify({ version: 1, items });
  const entry = (over: object = {}) => ({ id: 'fixture_biped', kind: 'monster', status: 'delivered', route: 'X', cost: [], retries: 0, ...over });

  it('納品ずみで、モデルも台帳も合っていれば合格', () => {
    const root = makeRepo('ok', {
      'art/jobs/mon_fixture_biped.yaml': toYaml(FIXTURE_JOB),
      'art/ledger.json': ledger([entry()]),
      'public/models/monster/fixture_biped.glb': buildFixtureGlb(),
    });
    const report = checkAll(root);
    expect(report.summary).toEqual({ total: 1, pass: 1, warn: 0, fail: 0, pending: 0 });
    expect(main(['--root', root], () => {})).toBe(0);
  });

  it('ordered と concept は「まだ納品なし」と数えるだけ', () => {
    const root = makeRepo('pending', {
      'art/jobs/mon_fixture_biped.yaml': toYaml({ ...FIXTURE_JOB, status: 'ordered' }),
      'art/jobs/mon_fixture_two.yaml': toYaml({ ...FIXTURE_JOB, id: 'fixture_two', status: 'concept' }),
      'art/ledger.json': ledger([entry({ status: 'ordered' }), entry({ id: 'fixture_two', status: 'concept' })]),
    });
    const report = checkAll(root);
    expect(report.summary).toEqual({ total: 2, pass: 0, warn: 0, fail: 0, pending: 2 });
    expect(formatReport(report)).toContain('まだ納品なし');
  });

  it('納品ずみなのにモデルがなければ不合格', () => {
    const root = makeRepo('missing', {
      'art/jobs/mon_fixture_biped.yaml': toYaml(FIXTURE_JOB),
      'art/ledger.json': ledger([entry()]),
    });
    const report = checkAll(root);
    expect(codes(report.results[0].items, 'fail')).toEqual(['missing']);
    expect(main(['--root', root], () => {})).toBe(1);
  });

  it('台帳にない id、状態の食いちがいは不合格', () => {
    const files = {
      'art/jobs/mon_fixture_biped.yaml': toYaml(FIXTURE_JOB),
      'public/models/monster/fixture_biped.glb': buildFixtureGlb(),
    };
    const noEntry = checkAll(makeRepo('ledger_none', { ...files, 'art/ledger.json': ledger([]) }));
    expect(codes(noEntry.results[0].items, 'fail')).toEqual(['ledger']);
    expect(noEntry.results[0].items.find((i) => i.level === 'fail')?.message).toContain('台帳');

    const stale = checkAll(makeRepo('ledger_stale', { ...files, 'art/ledger.json': ledger([entry({ status: 'ordered' })]) }));
    expect(codes(stale.results[0].items, 'fail')).toEqual(['ledger']);
    expect(stale.results[0].items.find((i) => i.level === 'fail')?.message).toContain('食いちがう');

    const orphan = checkAll(makeRepo('ledger_orphan', { ...files, 'art/ledger.json': ledger([entry(), entry({ id: 'ghost' })]) }));
    expect(orphan.summary.fail).toBe(0);
    expect(orphan.results.find((r) => r.id === 'ledger')?.verdict).toBe('warn');
  });

  it('小物の一式は 1 点ずつ調べる（個別の上限、足りない 1 点）', () => {
    const box = (name: string, height: number, subdiv = 1) => {
      const g = new GlbBuilder();
      g.json.materials.push({ name: 'mat' });
      g.addNode({ name, mesh: g.addBoxMesh(`${name}_mesh`, [0, height / 2, 0], [0.4, height, 0.4], subdiv) });
      return g.build();
    };
    const job = {
      id: 'prop_test_set', kind: 'prop_set', status: 'delivered', name: 'テストの小物', route: 'X', accept: ['検品に合格する'],
      items: [
        { id: 'prop_ok', name: '合格する箱', height_m: 1 },
        { id: 'prop_dense', name: '面の多すぎる箱', height_m: 1, tri_max: 100 },
        { id: 'prop_absent', name: '納めていない箱', height_m: 1 },
      ],
    };
    const root = makeRepo('props', {
      'art/jobs/prop_test_set.yaml': toYaml(job),
      'art/ledger.json': ledger([entry({ id: 'prop_test_set', kind: 'prop_set' })]),
      'public/models/prop/prop_ok.glb': box('prop_ok', 1),
      'public/models/prop/prop_dense.glb': box('prop_dense', 1, 4), // 192 三角形
    });
    const report = checkAll(root);
    const by = Object.fromEntries(report.results.map((r) => [r.id, r]));
    expect(by.prop_test_set.verdict).toBe('pass');
    expect(by.prop_ok.verdict).toBe('pass');
    expect(codes(by.prop_dense.items, 'fail')).toEqual(['triangles']);
    expect(codes(by.prop_absent.items, 'fail')).toEqual(['missing']);
  });

  it('deliverables に書いたファイルがあるかを調べる（絵柄の基準など）', () => {
    const job = { id: 'style_test', kind: 'style', status: 'delivered', name: 'テストの絵柄', accept: ['ユーザーが決めた'], deliverables: ['art/style/a.png', 'art/style/b.png'] };
    const root = makeRepo('style', {
      'art/jobs/style_test.yaml': toYaml(job),
      'art/ledger.json': ledger([{ id: 'style_test', kind: 'style', status: 'delivered', route: null, cost: [], retries: 0 }]),
      'art/style/a.png': makePng(8, 8),
    });
    const r = checkAll(root).results[0];
    expect(codes(r.items, 'fail')).toEqual(['deliverables']);
    expect(r.items.filter((i) => i.level === 'fail').map((i) => i.message).join()).toContain('art/style/b.png');
  });
});

describe('1 ファイルだけ調べる（CLI の包み）', () => {
  const dir = `${work}/fixtures`;
  const written = writeFixtures(dir);

  it('書き出した例は、ぜんぶ期待どおりの合否になる', () => {
    expect(written.length).toBe(FIXTURES.length + 1); // + .glb でないファイル
    for (const w of written) {
      const report = checkFile(w.path, w.jobPath);
      expect(codes(report.results[0].items, 'fail'), w.name).toEqual([...w.fail].sort());
      expect(report.summary.fail, w.name).toBe(w.fail.length > 0 ? 1 : 0);
    }
  });

  it('不合格があれば終了コード 1、なければ 0。--json は JSON を出す', () => {
    const job = `${dir}/job_biped.yaml`;
    const lines: string[] = [];
    expect(main([`${dir}/ok_biped.glb`, '--job', job], (t) => lines.push(t))).toBe(0);
    expect(lines.join('\n')).toContain('【合格】fixture_biped');
    expect(main([`${dir}/fail_too_many_tris.glb`, '--job', job], (t) => lines.push(t))).toBe(1);
    expect(lines.join('\n')).toContain('三角形が多すぎる');

    const out: string[] = [];
    expect(main([`${dir}/fail_normal_map.glb`, '--job', job, '--json'], (t) => out.push(t))).toBe(1);
    const parsed = JSON.parse(out.join(''));
    expect(parsed.summary.fail).toBe(1);
    expect(parsed.results[0].items.some((i: CheckItem) => i.code === 'material' && i.level === 'fail')).toBe(true);
  });

  it('発注書なしでも調べられる（高さ・部位は比べず、注意になる）', () => {
    const report = checkFile(`${dir}/ok_biped.glb`);
    expect(report.results[0].verdict).toBe('warn');
    expect(report.summary.fail).toBe(0);
  });
});
