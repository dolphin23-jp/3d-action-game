/**
 * 全 32 特性・主要アーキタイプ間の自動バランス解析スクリプト。
 * 実行: node tools/dev/run.mjs tools/dev/balance-report.mts
 */
import { ABILITY_DEFS, ABILITY_IDS, type AbilityId } from '../../src/sim/abilities';
import { SPECIES } from '../../src/sim/defs';
import { simulateBattle } from '../../src/sim/headless';

const byAbility = new Map<AbilityId, string>();
for (const sp of Object.values(SPECIES)) {
  if (sp.ability && !byAbility.has(sp.ability)) byAbility.set(sp.ability, sp.id);
}

const wins = new Map<AbilityId, number>();
const games = new Map<AbilityId, number>();
let totalFrames = 0;
let totalMatches = 0;
let timeouts = 0;

const rep = (ab: AbilityId): string => byAbility.get(ab) ?? 'ponha';

for (let i = 0; i < ABILITY_IDS.length; i++) {
  const a = ABILITY_IDS[i];
  const spA = rep(a);
  for (let k = 1; k <= 3; k++) {
    const b = ABILITY_IDS[(i + k * 5) % ABILITY_IDS.length];
    const spB = rep(b);
    const res = simulateBattle(
      [{ species: spA, level: 40 }],
      [{ species: spB, level: 40 }],
      2,
      2,
      1000 + i * 31 + k * 17,
      180,
    );
    totalMatches++;
    totalFrames += res.frames;
    games.set(a, (games.get(a) ?? 0) + 1);
    games.set(b, (games.get(b) ?? 0) + 1);
    if (res.winner === 0) wins.set(a, (wins.get(a) ?? 0) + 1);
    else if (res.winner === 1) wins.set(b, (wins.get(b) ?? 0) + 1);
    else timeouts++;
  }
}

const rows = ABILITY_IDS.map((ab) => {
  const g = games.get(ab) ?? 1;
  const w = wins.get(ab) ?? 0;
  return { ab, name: ABILITY_DEFS[ab].name, species: rep(ab), rate: (w / g) * 100, w, g };
}).sort((x, y) => y.rate - x.rate);

console.log(`=== Balance Report (${totalMatches} matches, 32 abilities) ===`);
console.log(`Avg duration: ${(totalFrames / totalMatches / 60).toFixed(1)}s | Timeouts: ${timeouts} (${((timeouts / totalMatches) * 100).toFixed(1)}%)`);
console.log('\nTop 5:');
for (const r of rows.slice(0, 5)) console.log(`  ${r.name} (${r.ab} / ${r.species}): ${r.rate.toFixed(1)}% (${r.w}/${r.g})`);
console.log('\nBottom 5:');
for (const r of rows.slice(-5)) console.log(`  ${r.name} (${r.ab} / ${r.species}): ${r.rate.toFixed(1)}% (${r.w}/${r.g})`);
