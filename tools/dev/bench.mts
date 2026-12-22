/**
 * 画面なしの 計測：AI どうしを 何度も 戦わせ、勝率・時間・ジャスト交代の 回数・計算の 速さを 出す。
 *   npm run bench            （既定：各 200 戦）
 *   npm run bench -- 1000    （回数を 指定）
 */
import { simulateBattle } from '../../src/sim/headless';
import type { PartyMember } from '../../src/sim/state';

const N = Number(process.argv[2] ?? 200);
const L = 20;
const team = (...ids: string[]): PartyMember[] => ids.map((species) => ({ species, level: L }));
const STARTERS = team('bakedanu', 'hiitachi', 'namihashi');
const NPC = team('tsumujidori', 'dontsuku', 'kamakko');

interface Row { name: string; a: PartyMember[]; b: PartyMember[]; la: number; lb: number }
const rows: Row[] = [
  { name: '同じ 3 体・AI2 対 AI2', a: STARTERS, b: STARTERS, la: 2, lb: 2 },
  { name: '同じ 3 体・AI3 対 AI1', a: STARTERS, b: STARTERS, la: 3, lb: 1 },
  { name: '同じ 3 体・AI2 対 AI0', a: STARTERS, b: STARTERS, la: 2, lb: 0 },
  { name: '主人公 対 トレーナー・AI2 対 AI2', a: STARTERS, b: NPC, la: 2, lb: 2 },
  { name: '1 対 1 ほのお 対 くさ（抜群）', a: team('hiitachi'), b: team('bakedanu'), la: 2, lb: 2 },
  { name: '1 対 1 くさ 対 くさ（等倍〜半減）', a: team('bakedanu'), b: team('bakedanu'), la: 2, lb: 2 },
  { name: '1 対 1 みず 対 みず', a: team('namihashi'), b: team('namihashi'), la: 2, lb: 2 },
];

let frames = 0;
const t0 = performance.now();
console.log(`各 ${N} 戦\n`);
for (const r of rows) {
  let wa = 0, wb = 0, draw = 0, sec = 0, ja = 0, jb = 0;
  for (let i = 0; i < N; i++) {
    const res = simulateBattle(r.a, r.b, r.la, r.lb, 1000 + i * 7919);
    frames += res.frames; sec += res.seconds; ja += res.justSwaps[0]; jb += res.justSwaps[1];
    if (res.winner === 0) wa++; else if (res.winner === 1) wb++; else draw++;
  }
  const pct = (n: number): string => `${((n / N) * 100).toFixed(1)}%`;
  console.log(`${r.name}\n  A の 勝ち ${pct(wa)} ／ B の 勝ち ${pct(wb)} ／ 時間切れ ${pct(draw)} ／ 平均 ${(sec / N).toFixed(1)} 秒 ／ ジャスト交代 A ${(ja / N).toFixed(2)} 回・B ${(jb / N).toFixed(2)} 回`);
}
const ms = performance.now() - t0;
console.log(`\n計算の 速さ：ゲーム内 ${(frames / 60).toFixed(0)} 秒ぶんを ${(ms / 1000).toFixed(2)} 秒で 計算（実時間の ${(frames / 60 / (ms / 1000)).toFixed(0)} 倍）`);
