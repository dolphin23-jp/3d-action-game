/**
 * 育ちの 速さを 見る：決まった 操作（近づいて 通常攻撃と 技）で、フィールドの 群れを 順に 倒して いく。
 * 何体 倒すと どの レベルに なるか、1 戦に 何秒 かかるかを 出す。  npm run pace
 */
import { BTN, type InputFrame, type PartyMember } from '../../src/sim/state';
import { World } from '../../src/sim/world';
import { buildZone } from '../../src/world/zone';
import { ZONE_FIELD } from '../../src/world/zones';

const zone = buildZone(ZONE_FIELD);
let party: PartyMember[] = [{ species: process.argv[2] ?? 'ponha', level: 5 }];
const order = [...new Set(zone.field.wild.map((w) => w.group))];
let total = 0;
for (const g of order) {
  const w = new World({ seed: 100 + g, ground: zone.ground, player: party, playerCtrl: 'player', field: { ...zone.field, npcs: [] } });
  const foes = w.actors.filter((a) => a.side !== 0 && a.group === g);
  const tr = w.trainer!;
  tr.x = foes[0].x + 5; tr.z = foes[0].z;
  const act0 = w.playerActive()!; act0.x = tr.x; act0.z = tr.z + 1;
  const inp: InputFrame = { mx: 0, mz: 0, buttons: 0, target: -1 };
  let f = 0, lost = false;
  for (; f < 60 * 240; f++) {
    const act = w.playerActive();
    const foe = foes.find((e) => !e.fainted);
    if (!foe) break;
    if (!act) break;
    inp.target = foe.id;
    if (w.mode === 'explore') { inp.buttons = f % 10 === 0 ? BTN.STANCE : 0; inp.mx = 0; inp.mz = 0; }
    else {
      const dx = foe.x - act.x, dz = foe.z - act.z, d = Math.sqrt(dx * dx + dz * dz) || 1;
      const far = act.species.attackStyle === 'ranged' ? 9 : 2;
      inp.mx = d > far ? dx / d : 0; inp.mz = d > far ? dz / d : 0;
      const k = f % 90;
      inp.buttons = k < 3 ? BTN.M1 : k >= 30 && k < 33 ? BTN.M2 : k >= 60 && k < 63 ? BTN.M3 : f % 24 < 12 ? BTN.ATTACK : 0;
    }
    w.step(inp);
    if (w.events.some((e) => e.t === 'whiteout')) { lost = true; break; }
  }
  const p = w.exportParty();
  const lead = w.actors[w.sides[0].party[0]];
  total += f / 60;
  console.log(`群れ ${String(g).padStart(2)} ${foes[0].species.name}×${foes.length} Lv${foes[0].level}${foes[0].boss ? '（ヌシ）' : ''}`.padEnd(30),
    lost ? '負け' : '勝ち', `${(f / 60).toFixed(0)}秒`.padStart(5), `→ ${lead.species.name} Lv${lead.level}  HP ${(100 * (p[0].hpFrac ?? 0)).toFixed(0)}%`);
  party = p.map((m) => ({ ...m, hpFrac: 1 }));
  // 進化
  for (let k = 0; k < 100; k++) w.step({ mx: 0, mz: 0, buttons: 0, target: -1 });
  party = w.exportParty().map((m) => ({ ...m, hpFrac: 1 }));
}
console.log(`合計 ${(total / 60).toFixed(1)} 分（戦いだけ）`);
