/**
 * AI。プレイヤーと 同じ 形の 入力（移動の 向き＋ボタン）を 出すだけで、計算の 中身には 触らない。
 * ずるを しない 決まり（DESIGN §4.18）：プレイヤーの ボタンは 見ない。
 * 相手の 攻撃への 反応は、攻撃が 始まってから 一定の フレームが 過ぎてから。
 *
 * 強さの 段階：0 でたらめ ／ 1 間合いと 相性で 技を 選ぶ ／ 2 予兆を 見て 避ける・交代で 受ける ／ 3 反応が 速く、すきが 少ない
 */
import type { ActionMove } from './defs';
import { dcos, dsin, dist, len, rngCreate, rngInt, rngNext, PI } from './math';
import { BTN, MOVE_BTNS, type Actor, type AiMem, type InputFrame, type Threat } from './state';
import { TUNE } from './tuning';
import { effectiveness } from './types';
import type { World } from './world';

export function aiCreate(seed: number, level: number): AiMem {
  return {
    rng: rngCreate(seed), level, wait: 30 + (seed % 60), strafe: seed % 2 ? 1 : -1, strafeT: 90,
    seenThreat: -1, dodgePlan: false, homeX: 0, homeZ: 0, wanderX: 0, wanderZ: 0, wanderT: seed % 200,
  };
}

/** AI が その 技を 出す 間合い（近いほう・遠いほう） */
function aiRange(mv: ActionMove, a: Actor, tr: number): [number, number] {
  const sh = mv.shape, pad = a.radius + tr;
  switch (sh.kind) {
    case 'arc': return [0, sh.range + pad + (mv.stepIn ?? 0) * 0.8];
    case 'dash': return [1.5, sh.dist * 0.85 + pad];
    case 'shot': return [3, sh.range * 0.75];
    case 'beam': return [2, sh.length * 0.85];
    case 'ring': return [0, sh.radius * 0.8 + tr];
    case 'spot': return [2.5, sh.range];
    case 'guard': return [0, 8];
    case 'trap': return [0, 10];
    case 'field': return [0, 14];
    default: return [0, 999];
  }
}

function waitFrames(w: World, a: Actor, m: AiMem): number {
  const herd = w.sides[a.side].mode === 'herd';
  if (a.boss) return a.enraged ? rngInt(m.rng, 24, 58) : rngInt(m.rng, 45, 100);
  if (herd) return rngInt(m.rng, 90, 200);
  const base = m.level >= 3 ? rngInt(m.rng, 10, 34) : m.level >= 2 ? rngInt(m.rng, 28, 70) : rngInt(m.rng, 55, 120);
  if (a.side === 0 && w.tactic === 'defensive') return Math.round(base * 1.25);
  return base;
}

export function aiThink(w: World, a: Actor, out: InputFrame): void {
  const m = a.ai!;
  out.mx = 0; out.mz = 0; out.buttons = 0;
  const tg = w.nearestFoe(a, 70);
  if (!tg) { out.target = -1; return; }
  out.target = tg.id;
  const dx = tg.x - a.x, dz = tg.z - a.z;
  const d = len(dx, dz) || 0.001;
  const ux = dx / d, uz = dz / d;
  const side = w.sides[a.side];
  const lvl = a.boss && a.enraged ? Math.max(m.level, 3) : m.level;
  const tactic = a.side === 0 ? w.tactic : 'aggressive';

  if (lvl <= 0 && !a.isAlly) {
    // でたらめ
    if (m.wait-- <= 0) { m.wait = rngInt(m.rng, 20, 60); m.strafe = rngInt(m.rng, 0, 7); }
    const ang = (m.strafe * PI) / 4;
    out.mx = dcos(ang); out.mz = dsin(ang);
    if (rngNext(m.rng) < 0.03) out.buttons |= [BTN.ATTACK, BTN.M1, BTN.M2, BTN.M3, BTN.M4, BTN.DODGE][rngInt(m.rng, 0, 5)];
    return;
  }

  // ── 反応（段階 2 から）：見えている 予兆に 対して、ガード・交代で 受けるか、避ける ──
  if (lvl >= 2 || tactic === 'defensive' || a.isAlly) {
    const react = tactic === 'defensive' ? 8 : lvl >= 3 ? 10 : 18;
    let th: Threat | null = null;
    for (const t of w.threatsAgainst(a, 28)) if (t.age >= react && (!th || t.frames < th.frames)) th = t;
    if (th) {
      // ガード技があれば優先的にジャストガードを狙う
      if (a.state === 'idle' && th.frames <= 18) {
        const gIdx = a.moves.findIndex((mv, i) => mv.shape.kind === 'guard' && a.cd[i] <= 0
          && !(a.lockedMoveSlot !== undefined && a.lockedMoveSlot !== i));
        if (gIdx >= 0 && (tactic === 'defensive' || rngNext(m.rng) < 0.55)) {
          out.buttons |= MOVE_BTNS[gIdx];
          return;
        }
      }
      let swapPlan = false;
      const canSwap = !a.isAlly && a.state !== 'stagger' && a.state !== 'break' && a.state !== 'enter';
      if (side.mode === 'tag' && side.swapCd <= 0 && canSwap && effectiveness(th.type, a.types) > 0.5) {
        const targets = w.swapTargets(side);
        for (let i = 0; i < targets.length && i < 2; i++) {
          const mate = w.actors[side.party[side.tag[targets[i]]]];
          if (!mate || mate.fainted || mate.isAlly || effectiveness(th.type, mate.types) > 0.5) continue;
          swapPlan = true;
          if (th.frames <= TUNE.justSwapWindow - 2) out.buttons |= i === 0 ? BTN.SWAP1 : BTN.SWAP2;
          break;
        }
      }
      if (!swapPlan) {
        if (th.id !== m.seenThreat) {
          m.seenThreat = th.id;
          // この 攻撃を 避けるか どうかを 1 度だけ 決める（strafeT とは独立させる）
          const dodgeP = tactic === 'defensive' ? 0.92 : lvl >= 3 ? 0.85 : 0.55;
          m.dodgePlan = rngNext(m.rng) < dodgeP;
        }
        if (m.dodgePlan && th.frames <= 8) {
          if (a.dodges > 0) {
            out.buttons |= BTN.DODGE;
            out.mx = -uz * m.strafe; out.mz = ux * m.strafe;
            m.dodgePlan = false;
            return;
          }
          if (lvl >= 2 && a.state === 'idle' && (a.guardFrames ?? 0) <= 0) {
            out.buttons |= BTN.GUARD;
            m.dodgePlan = false;
            return;
          }
        }
      }
    }
  }

  if (a.state !== 'idle') {
    // 通常攻撃の 連続は、まだ段が続き、かつ相手に無効化されない場合のみ続ける
    if (a.state === 'attack' && a.attack?.slot === -1 && a.combo > 0 && a.combo < a.basic.length && d < 3.4 + a.radius + tg.radius) {
      const bType = a.attack.move.type;
      const bImmune = effectiveness(bType, tg.types) === 0 || (bType === 'ground' && tg.ability === 'levitate');
      if (!bImmune) out.buttons |= BTN.ATTACK;
    }
    return;
  }

  // ── 星晶リンク（Lv2+ のタッグAIがゲージ満タン時に発動） ──
  if (lvl >= 2 && !a.isAlly && side.mode === 'tag' && (side.linkGauge ?? 0) >= 100 && d < 20 && a.state === 'idle') {
    out.buttons |= BTN.LINK;
    return;
  }

  // ── 交代（押されている とき） ──
  if (!a.isAlly && side.mode === 'tag' && side.swapCd <= 0 && w.frame % 45 === a.id % 45) {
    const targets = w.swapTargets(side);
    const myHp = a.hp / a.maxHp;
    for (let i = 0; i < targets.length && i < 2; i++) {
      const mate = w.actors[side.party[side.tag[targets[i]]]];
      if (!mate || mate.fainted || mate.isAlly) continue;
      const mateHp = mate.hp / mate.maxHp;
      // 相手の タイプ一致の 技に 弱く、仲間が 受けられる
      let weak = 1, mateWeak = 1;
      for (const t of tg.types) { weak = Math.max(weak, effectiveness(t, a.types)); mateWeak = Math.max(mateWeak, effectiveness(t, mate.types)); }
      const lowHp = myHp < (tactic === 'defensive' ? 0.45 : 0.3) && mateHp > 0.5;
      const bad = lvl >= 2 && weak >= 2 && mateWeak <= 1 && mateHp > 0.4;
      if ((lowHp || bad) && rngNext(m.rng) < 0.6) { out.buttons |= i === 0 ? BTN.SWAP1 : BTN.SWAP2; return; }
    }
  }

  const melee = a.species.attackStyle === 'melee';
  let want = (melee ? 2.2 + a.radius + tg.radius : 9) * (tactic === 'defensive' ? 1.32 : 1);

  if (m.wait > 0) m.wait--;
  if (m.wait <= 0) {
    // 群れは 同時に 攻めすぎない
    let busy = 0;
    if (side.mode === 'herd') for (const o of w.actors) if (o !== a && o.side === a.side && o.onField && o.state === 'attack') busy++;
    if (busy >= 2) m.wait = 25;
    else {
      let best = -1, bs = 0, approach = -1, as = 0;
      const cw = w.currentWeather();
      const myField = w.fieldZones.find((f) => dist(a.x, a.z, f.x, f.z) <= f.radius);
      for (let i = 0; i < a.moves.length; i++) {
        const mv = a.moves[i];
        if (a.cd[i] > 0) continue;
        // 部位破壊で封印された技・こだわり固定以外の技は使わない
        if (a.bossPart?.broken && i === a.bossPart.sealedSlot) continue;
        if (a.lockedMoveSlot !== undefined && a.lockedMoveSlot !== i) continue;
        // 作戦「温存」時はブレイク中以外、長い CD の大技を温存する
        if (tactic === 'conserve' && tg.state !== 'break' && mv.cooldown > 210 && mv.shape.kind !== 'self' && mv.shape.kind !== 'guard') continue;
        let sc = 0;
        if (mv.shape.kind === 'guard') {
          continue; // ガードは上の反応ブロックで使う
        }
        if (mv.shape.kind === 'trap') {
          const tKind = mv.shape.trapKind;
          const already = w.hazards.some((h) => h.side === a.side && h.kind === tKind);
          if (!already && w.hazards.filter((h) => h.side === a.side).length < 2 && d < 9) sc = 55;
          if (sc > bs) { bs = sc; best = i; }
          continue;
        }
        if (mv.shape.kind === 'field') {
          if (w.fieldZones.length === 0) sc = 65;
          if (sc > bs) { bs = sc; best = i; }
          continue;
        }
        if (mv.shape.kind === 'self') {
          for (const ef of mv.effects ?? []) {
            if (ef.kind === 'heal' && a.hp / a.maxHp < (tactic === 'defensive' ? 0.65 : 0.45)) sc = 200;
            if (ef.kind === 'boost' && a.boosts[ef.stat] <= 0 && d > 5) sc = tactic === 'defensive' ? 80 : 45;
            if (ef.kind === 'weather' && cw !== ef.weather) sc = 60;
          }
          if (sc > bs) { bs = sc; best = i; }
          continue;
        }
        let eff = effectiveness(mv.type, tg.types);
        if (mv.type === 'ground' && tg.ability === 'levitate') eff = 0;
        if (mv.type === 'water' && tg.ability === 'water_absorb') eff = 0;
        if (mv.type === 'electric' && tg.ability === 'volt_absorb') eff = 0;
        if (mv.type === 'fire' && tg.ability === 'flash_fire') eff = 0;
        let bonus = 1;
        // 属性・状態異常コンボ評価（Lv2+ または味方）
        if (lvl >= 2 || a.isAlly) {
          if (tg.status === 'brn' && mv.type === 'water') bonus *= 1.45;
          else if (tg.status === 'brn' && (mv.type === 'grass' || mv.type === 'flying')) bonus *= 1.25;
          else if (tg.status === 'par' && (mv.type === 'fire' || mv.type === 'water')) bonus *= 1.35;
          else if (tg.status === 'psn' && mv.type === 'fire') bonus *= 1.4;
          else if (tg.status === 'frz' && mv.type === 'fire') bonus *= 1.5;
          else if (tg.status === 'slp' && mv.power >= 65) bonus *= 1.45;
          // 天候・フィールド陣地シナジー
          if (cw === 'rain' && (mv.type === 'water' || mv.type === 'electric')) bonus *= 1.22;
          else if (cw === 'sunny' && mv.type === 'fire') bonus *= 1.22;
          else if (cw === 'snow' && (mv.type === 'ice' || mv.type === 'fighting' || mv.type === 'rock' || mv.type === 'steel')) bonus *= 1.2;
          else if (cw === 'sandstorm' && (mv.type === 'rock' || mv.type === 'ground')) bonus *= 1.2;
          if (myField && (myField.kind === mv.type || (myField.kind === 'mist' && mv.type === 'fairy'))) bonus *= 1.25;
          // ブレイク中は高威力技を優先
          if (tg.state === 'break' && mv.power >= 60) bonus *= 1.35;
        }
        sc = mv.power * eff * (a.types.includes(mv.type) ? 1.5 : 1) * bonus * (0.8 + 0.4 * rngNext(m.rng));
        const [lo, hi] = aiRange(mv, a, tg.radius);
        if (d >= lo && d <= hi) { if (sc > bs) { bs = sc; best = i; } }
        else if (sc > as) { as = sc; approach = i; }
      }
      if (best >= 0) {
        out.buttons |= MOVE_BTNS[best];
        m.wait = waitFrames(w, a, m);
        return;
      }
      if (approach >= 0) {
        const [lo, hi] = aiRange(a.moves[approach], a, tg.radius);
        want = (lo + hi) / 2;
      }
      // 技が 出せない ときは 通常攻撃（無効化される場合は控える）
      const bType = a.basic[0].type;
      const bImmune = effectiveness(bType, tg.types) === 0
        || (bType === 'ground' && tg.ability === 'levitate')
        || (bType === 'water' && tg.ability === 'water_absorb')
        || (bType === 'electric' && tg.ability === 'volt_absorb')
        || (bType === 'fire' && tg.ability === 'flash_fire');
      const basicReach = melee ? 2.0 + a.radius + tg.radius : 13;
      if (!bImmune && d <= basicReach && rngNext(m.rng) < (tactic === 'conserve' ? 0.72 : lvl >= 2 ? 0.5 : 0.25)) {
        out.buttons |= BTN.ATTACK;
        m.wait = rngInt(m.rng, 14, 40);
        return;
      }
    }
  }

  // ── 間合い ──
  if (m.strafeT-- <= 0) { m.strafeT = rngInt(m.rng, 60, 180); m.strafe = -m.strafe; }
  if (d > want + 1.2) {
    out.mx = ux; out.mz = uz;
    steerAroundObstacles(w, a, out, m.strafe >= 0 ? 1 : -1);
  } else if (d < want - 1.5 && !melee) {
    out.mx = -ux * 0.9; out.mz = -uz * 0.9;
  } else {
    const k = melee ? 0.45 : 0.6;
    out.mx = -uz * m.strafe * k; out.mz = ux * m.strafe * k;
    steerAroundObstacles(w, a, out, m.strafe >= 0 ? 1 : -1);
  }
}

/** 障害物や進入不可地形・敵の設置トラップに引っかからないよう、決定論的に接線方向へ回りこむ */
function steerAroundObstacles(w: World, a: Actor, out: InputFrame, prefSign: number): void {
  const ml = len(out.mx, out.mz);
  if (ml < 0.05) return;
  const dx = out.mx / ml, dz = out.mz / ml;
  const probeDist = a.radius + 1.25;
  const px = a.x + dx * probeDist, pz = a.z + dz * probeDist;
  const p = { x: px, z: pz };
  w.ground.pushOut(p, a.radius);
  const pushedSq = (p.x - px) * (p.x - px) + (p.z - pz) * (p.z - pz);
  let hazardBlocked = false;
  for (const h of w.hazards) {
    if (h.side === a.side) continue;
    if (dist(px, pz, h.x, h.z) < h.radius + a.radius * 0.7) { hazardBlocked = true; break; }
  }
  const blocked = pushedSq > 0.04 || hazardBlocked;
  if (!blocked) return;

  // 左右の接線候補を調べ、より通れる向きを優先
  const lx = -dz, lz = dx;
  const rx = dz, rz = -dx;
  const s1 = prefSign >= 0 ? [lx, lz] : [rx, rz];
  const s2 = prefSign >= 0 ? [rx, rz] : [lx, lz];
  const safe = (tx: number, tz: number): boolean => {
    if (!w.ground.walkable(tx, tz)) return false;
    for (const h of w.hazards) {
      if (h.side !== a.side && dist(tx, tz, h.x, h.z) < h.radius + a.radius * 0.6) return false;
    }
    return true;
  };
  const ok1 = safe(a.x + s1[0] * probeDist, a.z + s1[1] * probeDist);
  const ok2 = safe(a.x + s2[0] * probeDist, a.z + s2[1] * probeDist);
  const pick = ok1 ? s1 : ok2 ? s2 : s1;
  out.mx = (dx * 0.25 + pick[0] * 0.95) * ml;
  out.mz = (dz * 0.25 + pick[1] * 0.95) * ml;
}

/** 戦っていない 野生：なわばりを うろつく。帰る とちゅうなら まっすぐ 帰る */
export function aiWander(w: World, a: Actor, out: InputFrame): void {
  const m = a.ai!;
  out.buttons = 0; out.target = -1; out.mx = 0; out.mz = 0;
  if (a.returning) {
    const d = dist(a.x, a.z, m.homeX, m.homeZ);
    if (d < 2) { a.returning = false; return; }
    out.mx = (m.homeX - a.x) / d; out.mz = (m.homeZ - a.z) / d;
    steerAroundObstacles(w, a, out, a.id % 2 ? 1 : -1);
    if (w.frame % 30 === 0) { a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.08); a.poise = a.maxPoise; }
    return;
  }
  if (m.wanderT-- <= 0) {
    m.wanderT = rngInt(m.rng, 120, 380);
    if (rngNext(m.rng) < 0.45) { m.wanderX = a.x; m.wanderZ = a.z; }
    else {
      const ang = rngNext(m.rng) * PI * 2, r = 2 + rngNext(m.rng) * (a.boss ? 4 : 7);
      m.wanderX = m.homeX + dcos(ang) * r; m.wanderZ = m.homeZ + dsin(ang) * r;
    }
  }
  const d = dist(a.x, a.z, m.wanderX, m.wanderZ);
  if (d > 0.6) {
    out.mx = ((m.wanderX - a.x) / d) * 0.32; out.mz = ((m.wanderZ - a.z) / d) * 0.32;
    steerAroundObstacles(w, a, out, a.id % 2 ? 1 : -1);
  }
}
