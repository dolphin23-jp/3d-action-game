/**
 * メニューの 中身（手持ち・バッグ・ちず・ずかん・設定・店・預かり所・最初の 1 匹）。
 * 画面の 部品を 組み立てて、押された ときに 計算の 側の 入口（World の 公開の 関数）を 呼ぶ だけ。
 */
import * as THREE from 'three';
import { ModelView } from '../render/actors';
import { ABILITY_DEFS } from '../sim/abilities';
import { EV_MAX_STAT, EV_MAX_TOTAL, MOVES, NATURES, SPECIES, expForLevel, knownMoves, moveDescription, type Stats } from '../sim/defs';
import type { Actor, PartyMember } from '../sim/state';
import { TUNE } from '../sim/tuning';
import { TYPE_COLORS, TYPE_NAMES } from '../sim/types';
import { iconUrl, portraitUrl, type HudPreset } from '../ui/hud';
import { STARTERS, ZONE_ORDER, ZONES } from '../world/zones';
import type { Game } from './game';
import { BALLS, ITEMS, MATERIALS, RECIPES, SHOP } from './items';
import { bondRank, openCampBonding } from './camp';
import { outbreakSummary } from './outbreak';
import { loadPhotoBlob } from './photo';
import { EXTRA_QUESTS, QUESTS, claimQuest, isClaimed, totalClaimableCount } from './quests';
import { RACE_COURSES } from './race';
import { SLOT_COUNT, exportSaveJson, getActiveSlot, importSaveJson, listSaves, setActiveSlot, storeSave } from './save';
import { DEX_MILESTONES, STORY_EVENTS, claimDexMilestone, playStoryEvent } from './story';

export type Tab = 'party' | 'bag' | 'craft' | 'map' | 'quests' | 'dex' | 'hub' | 'opts';

let activeDexCleanup: (() => void) | null = null;
/** メニューを閉じる際やタブ切替時に 3D 図鑑プレビューの WebGL コンテキストを解放する */
export function disposeDex3d(): void {
  if (activeDexCleanup) {
    activeDexCleanup();
    activeDexCleanup = null;
  }
}

const BIOME_BADGE: Record<string, string> = {
  meadow: 'badge_meadow',
  harbor: 'badge_harbor',
  snow: 'badge_snow',
  volcano: 'badge_volcano',
  sanctum: 'badge_sky',
  canyon: 'badge_volcano',
  mist: 'badge_snow',
  ruins: 'badge_sky',
  sea_cave: 'badge_harbor',
  sky_spire: 'badge_sky',
};
const RIDE_BADGE = { land: '陸ライド', water: '水ライド', glide: '滑空ライド', fly: '飛行ライド' } as const;
const STAT_META: [string, string][] = [
  ['HP', '#5cd66c'], ['こうげき', '#f07848'], ['ぼうぎょ', '#f0c048'],
  ['とくこう', '#58b4f8'], ['とくぼう', '#94d868'], ['すばやさ', '#e878b8'],
];

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement, text = ''): HTMLElementTagNameMap[K] {
  const d = document.createElement(tag);
  if (cls) d.className = cls;
  if (text) d.textContent = text;
  parent.appendChild(d);
  return d;
}

function button(parent: HTMLElement, text: string, fn: () => void, on = false, disabled = false): HTMLButtonElement {
  const b = h('button', on ? 'on' : '', parent, text);
  b.disabled = disabled;
  if (disabled) b.style.opacity = '0.4';
  b.onclick = fn;
  return b;
}

function typesOf(id: string): string { return SPECIES[id].types.map((t) => TYPE_NAMES[t]).join('・'); }

function playTime(sec: number): string {
  const m = Math.floor(sec / 60);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}

function head(g: Game, p: HTMLElement, title: string): void {
  const hd = h('div', 'head', p);
  h('b', '', hd, title).style.fontSize = '19px';
  h('span', '', hd, `所持金 ${g.save.money}円 ／ あかし ${g.badges()}/3 ／ ${playTime(g.save.time)}`);
}

function memberCard(parent: HTMLElement, species: string, level: number, hpFrac: number, extra = ''): { card: HTMLDivElement; info: HTMLDivElement; acts: HTMLDivElement } {
  const sp = SPECIES[species];
  const card = h('div', `card${hpFrac <= 0 ? ' down' : ''}`, parent);
  const img = h('img', '', card); img.src = portraitUrl(species); img.alt = '';
  const info = h('div', 'info', card);
  const rTag = sp.ride ? `<span class="ride-tag">${RIDE_BADGE[sp.ride.kind]}</span>` : '';
  info.innerHTML = `<b>${sp.name}</b> Lv${level}　${typesOf(species)}${rTag}${extra ? `<br>${extra}` : ''}`;
  const bar = h('div', 'bar', info); const fill = h('i', '', bar);
  fill.style.width = `${Math.max(0, hpFrac) * 100}%`;
  fill.style.background = hpFrac > 0.5 ? '#58d868' : hpFrac > 0.2 ? '#f0c838' : '#f05848';
  const acts = h('div', 'acts', card);
  return { card, info, acts };
}

function actorCard(parent: HTMLElement, a: Actor, extra = ''): ReturnType<typeof memberCard> {
  const sh = a.shiny ? '<span style="color:#ffd848;font-weight:bold"> ★色違い</span>' : '';
  const nat = a.nature && NATURES[a.nature] ? `　[${NATURES[a.nature].name}]` : '';
  const held = a.heldItem && ITEMS[a.heldItem] ? `　🎒${ITEMS[a.heldItem].name}` : '';
  const br = bondRank(a.bond);
  const bnd = `　<span style="color:#ff84b8">♥Lv${br.lv}</span>`;
  return memberCard(parent, a.species.id, a.level, a.fainted ? 0 : a.hp / a.maxHp, `${sh}${nat}${held}${bnd}<br>${extra}`);
}

function moveText(id: string): string {
  const m = MOVES[id];
  return m.category === 'status' ? `${TYPE_NAMES[m.type]}・補助・${(m.cooldown / 60).toFixed(1)}秒` : `${TYPE_NAMES[m.type]}・威力 ${m.power}・${(m.cooldown / 60).toFixed(1)}秒`;
}

// ── メイン メニュー ──

let dexSearchQuery = '';
export function openMainMenu(g: Game, tab: Tab = 'party', sub = -1, dexId?: string, dexFilter: 'all' | 'caught' | 'uncaught' | 'ride' | 'shiny' = 'all'): void {
  disposeDex3d();
  g.hud.setMenu((p) => {
    head(g, p, 'メニュー');
    const tabs = h('div', 'tabs', p);
    const claimable = totalClaimableCount(g.save);
    const names: [Tab, string][] = [['party', 'てもち'], ['bag', 'バッグ'], ['craft', 'クラフト'], ['map', 'ちず'], ['quests', 'クエスト'], ['dex', 'ずかん'], ['hub', 'あそび'], ['opts', 'せってい']];
    for (const [t, n] of names) {
      const b = button(tabs, n, () => { g.sfx.select(); openMainMenu(g, t); }, t === tab);
      if (t === 'quests' && claimable > 0) h('span', 'tab-dot', b);
    }
    button(tabs, 'とじる', () => { disposeDex3d(); g.hud.toggleMenu(false); });
    if (tab === 'party') partyTab(g, p, sub);
    else if (tab === 'bag') bagTab(g, p, sub);
    else if (tab === 'craft') craftTab(g, p);
    else if (tab === 'map') mapTab(g, p);
    else if (tab === 'quests') questsTab(g, p);
    else if (tab === 'dex') {
      if (dexId && SPECIES[dexId]) dexDetail(g, p, dexId);
      else dexTab(g, p, dexFilter);
    }
    else if (tab === 'hub') hubTab(g, p);
    else optsTab(g, p);
  });
}

const EV_LABELS: [keyof Stats, string][] = [['hp', 'HP'], ['atk', '攻撃'], ['def', '防御'], ['spa', '特攻'], ['spd', '特防'], ['spe', '素早']];

function partyTab(g: Game, p: HTMLElement, editing: number): void {
  const w = g.world, party = g.party();
  const explore = w.mode === 'explore';
  party.forEach((a, i) => {
    const e0 = expForLevel(a.species.growth, a.level), e1 = expForLevel(a.species.growth, a.level + 1);
    const evo = a.species.evo ? `／ Lv${a.species.evo.level}で 進化` : '';
    const ab = a.ability ? ABILITY_DEFS[a.ability] : undefined;
    const abText = ab ? `<br>特性：<b>${ab.name}</b> — ${ab.desc}` : '';
    const rideFeel = a.species.ride ? `<br>ライド：${a.species.ride.feel}` : '';
    const { info, acts } = actorCard(p, a, `HP ${Math.max(0, Math.ceil(a.hp))}/${a.maxHp}　つぎの レベルまで ${Math.max(0, e1 - a.exp)}（${Math.round(((a.exp - e0) / Math.max(1, e1 - e0)) * 100)}%）${evo}${abText}<br>${a.moves.map((m) => m.name).join('・')}${rideFeel}`);
    const evs = a.evs ?? {};
    const evTot = EV_LABELS.reduce((sum, [k]) => sum + (evs[k] ?? 0), 0);
    if (evTot > 0 || editing === i) {
      const eg = h('div', 'ev-grid', info);
      for (const [k, label] of EV_LABELS) {
        const val = evs[k] ?? 0;
        const cell = h('div', 'ev-cell', eg);
        cell.innerHTML = `${label} ${val}<div class="ev-bar"><i style="width:${Math.round((val / EV_MAX_STAT) * 100)}%"></i></div>`;
      }
      const tot = h('div', 'note', info, `努力値合計 ${evTot} / ${EV_MAX_TOTAL}`);
      tot.style.margin = '2px 0';
    }
    if (a.heldItem && ITEMS[a.heldItem]) {
      button(acts, '外す', () => {
        const prev = w.setHeldItem(i, undefined);
        if (prev) g.save.items[prev] = (g.save.items[prev] ?? 0) + 1;
        g.sfx.select(); g.partyChanged();
        openMainMenu(g, 'party');
      }, false, !explore);
    }
    if (a.species.ride) {
      const ridingThis = w.rideSpecies === a.species.id;
      button(acts, ridingThis ? '降りる' : '乗る', () => {
        if (ridingThis) {
          if (!w.dismountRide(false)) { g.sfx.deny(); return; }
          g.sfx.rideMount(false);
        } else {
          if (!w.mountRide(a.species.id)) { g.sfx.deny(); return; }
          g.sfx.rideMount(true);
          void g.ensureSpecies(a.species.id);
        }
        g.hud.toggleMenu(false);
      }, ridingThis, !explore || a.fainted);
    }
    button(acts, a.favorite ? '★' : '☆', () => {
      a.favorite = !a.favorite;
      g.sfx.select(); g.partyChanged();
      openMainMenu(g, 'party', editing);
    }, !!a.favorite);
    button(acts, a.evoLock ? '進化ロック中' : '進化ロック', () => {
      a.evoLock = !a.evoLock;
      g.sfx.select(); g.partyChanged();
      g.hud.say(a.evoLock ? `${a.species.name}の 進化を ロックした` : `${a.species.name}の 進化ロックを 解除した`, 1.6, true);
      openMainMenu(g, 'party', editing);
    }, !!a.evoLock);
    button(acts, '♥ふれあう', () => { g.sfx.pet(); openCampBonding(g, i); }, false, !explore);
    button(acts, 'わざ', () => { g.sfx.select(); openMainMenu(g, 'party', editing === i ? -1 : i); }, editing === i);
    button(acts, '先頭へ', () => {
      const order = [i, ...party.map((_, k) => k).filter((k) => k !== i)];
      w.reorderParty(order);
      g.partyChanged(); g.sfx.swap();
      openMainMenu(g, 'party');
    }, false, !explore || i === 0 || a.fainted);
    if (editing === i) {
      const known = [...new Set([...knownMoves(a.species, a.level), ...(a.extraMoves ?? [])])];
      const cur = a.moves.map((m) => m.id);
      h('div', 'note', p, `使う 技を 4 つまで えらぶ（覚えている 技 ${known.length}）。押すと 入れかわる。${explore ? '' : '戦いの あいだは 変えられない。'}`);
      const chips = h('div', 'chips', p);
      for (const id of known) {
        const m = MOVES[id];
        if (!m) continue;
        const on = cur.includes(id);
        const b = button(chips, m.name, () => {
          let next = on ? cur.filter((x) => x !== id) : [...cur, id];
          if (next.length > 4) next = next.slice(1);
          if (next.length === 0) { g.sfx.deny(); return; }
          if (w.setMoves(i, next)) { g.sfx.select(); g.partyChanged(); }
          openMainMenu(g, 'party', i);
        }, on, !explore);
        b.style.borderLeftColor = TYPE_COLORS[m.type];
        h('small', '', b, moveText(id));
        h('div', 'move-desc', b, moveDescription(m));
      }
      // 技の思い出し（レベル技のうち現在覚えていないものも自由に思い出す）
      const forgotten = a.species.learn.filter(([lv, mid]) => lv <= a.level && !cur.includes(mid)).map(([, mid]) => mid);
      const uniqForgotten = [...new Set(forgotten)];
      if (uniqForgotten.length > 0 && explore) {
        h('div', 'note', p, '技の思い出し（無料）：過去に覚えた技をすぐ復元できます。');
        const rchips = h('div', 'chips', p);
        for (const id of uniqForgotten) {
          const m = MOVES[id];
          if (!m) continue;
          const b = button(rchips, `思い出す: ${m.name}`, () => {
            if (w.teachMove(i, id, cur.length >= 4 ? 3 : undefined)) {
              g.sfx.levelUp(); g.partyChanged();
              g.hud.say(`${a.species.name}は「${m.name}」を思い出した！`, 2.0, true);
            }
            openMainMenu(g, 'party', i);
          });
          b.style.borderLeftColor = TYPE_COLORS[m.type];
        }
      }
    }
  });
  h('div', 'note', p, `手持ち ${party.length}/${TUNE.partyMax}。戦いに 出るのは、先頭から 元気な 3 匹。預かり所は 各地の 研究所・観測所。`);
  // パーティープリセット（3 枠）
  const presets = g.save.partyPresets ?? [null, null, null];
  g.save.partyPresets = presets;
  h('div', 'note', p, 'パーティープリセット（現在の並びを手持ち・預かり所から即復元）：');
  const prow = h('div', 'row', p);
  for (let pi = 0; pi < 3; pi++) {
    const pr = presets[pi];
    button(prow, pr ? `保存${pi + 1}: ${pr.name}` : `枠${pi + 1}に保存`, () => {
      presets[pi] = { name: `${party.slice(0, 3).map((m) => m.species.name.slice(0, 2)).join('/')}`, species: party.map((m) => m.species.id) };
      g.persist(); g.sfx.ready();
      g.hud.say(`プリセット ${pi + 1} に 編成を保存した！`, 1.8, true);
      openMainMenu(g, 'party');
    }, !!pr);
    if (pr && explore) {
      button(prow, `呼出${pi + 1}`, () => {
        const order: number[] = [];
        for (const sid of pr.species) {
          const idx = w.sides[0].party.findIndex((id, k) => w.actors[id].species.id === sid && !order.includes(k));
          if (idx >= 0) order.push(idx);
          else {
            const bIdx = g.save.box.findIndex((m) => m.species === sid);
            if (bIdx >= 0) {
              const curIds = w.sides[0].party;
              if (curIds.length >= TUNE.partyMax) {
                const evictIdx = curIds.findIndex((id, k) => !order.includes(k) && !w.actors[id].favorite && w.sides[0].party.some((oid, ok) => ok !== k && !w.actors[oid].fainted));
                if (evictIdx >= 0) {
                  const evicted = w.removeFromParty(evictIdx);
                  if (evicted) {
                    g.save.box.push(evicted);
                    for (let oi = 0; oi < order.length; oi++) if (order[oi] > evictIdx) order[oi]--;
                  }
                }
              }
              if (w.sides[0].party.length < TUNE.partyMax) {
                const [pulled] = g.save.box.splice(bIdx, 1);
                if (w.addToParty(pulled)) {
                  g.boxMember(pulled);
                  order.push(w.sides[0].party.length - 1);
                } else {
                  g.save.box.splice(bIdx, 0, pulled);
                }
              }
            }
          }
        }
        w.sides[0].party.forEach((_, k) => { if (!order.includes(k)) order.push(k); });
        if (order.length === w.sides[0].party.length) {
          w.reorderParty(order);
          g.partyChanged(); g.sfx.swap();
          g.hud.say(`プリセット ${pi + 1} の編成に切替！`, 1.6, true);
          openMainMenu(g, 'party');
        }
      });
    }
  }
}

function bagTab(g: Game, p: HTMLElement, using: number): void {
  const s = g.save, w = g.world;
  const explore = w.mode === 'explore';
  const ids = Object.keys(ITEMS).filter((id) => (s.items[id] ?? 0) > 0);
  if (ids.length === 0) h('div', 'note', p, '道具を 持っていない。');
  ids.forEach((id, k) => {
    const it = ITEMS[id];
    const card = h('div', 'card', p);
    const ic = h('img', 'item-ic', card); ic.src = iconUrl(it.icon); ic.alt = '';
    const info = h('div', 'info', card);
    info.innerHTML = `<b>${it.name}</b> ×${s.items[id]}<br>${it.desc}`;
    const acts = h('div', 'acts', card);
    if (it.ball) {
      button(acts, s.ball === id ? '使用中' : 'これを 使う', () => { g.persist(); s.ball = id; g.syncBalls(); g.sfx.select(); openMainMenu(g, 'bag'); }, s.ball === id);
    } else if (it.keyItem) {
      button(acts, '✨発動中', () => {}, true, true);
    } else if (it.mat) {
      button(acts, 'クラフトへ', () => { g.sfx.select(); openMainMenu(g, 'craft'); });
    } else if (it.utility) {
      button(acts, '使う', () => {
        if (it.utility === 'smoke') {
          if (!w.applySmoke()) { g.sfx.deny(); g.hud.say('いまは使えない', 1.2, true); return; }
          s.items[id]--; g.sfx.dodge(true); g.hud.say('けむりだま！戦闘から離脱した！', 1.8, true);
          g.persist(); g.hud.toggleMenu(false);
        } else {
          const tr = w.trainer;
          let tg = undefined as typeof w.actors[number] | undefined;
          let bestD = 18 * 18;
          if (tr) {
            for (const a of w.actors) {
              if (a.side === 0 || !a.onField || a.fainted || a.boss || w.sides[a.side]?.mode !== 'herd') continue;
              const dd = (a.x - tr.x) * (a.x - tr.x) + (a.z - tr.z) * (a.z - tr.z);
              if (dd < bestD) { bestD = dd; tg = a; }
            }
          }
          if (!tg || !w.applyBait(tg.id)) { g.sfx.deny(); g.hud.say('近くに野生がいない', 1.2, true); return; }
          s.items[id]--; g.sfx.rest(); g.hud.say(`${tg.species.name}にエサを投げた！警戒が解けた！`, 1.8, true);
          g.persist(); g.hud.toggleMenu(false);
        }
      });
    } else if (it.held) {
      button(acts, '持たせる', () => { g.sfx.select(); openMainMenu(g, 'bag', using === k ? -1 : k); }, using === k, !explore);
    } else if (it.mint || it.ev || it.tm) {
      button(acts, 'つかう', () => { g.sfx.select(); openMainMenu(g, 'bag', using === k ? -1 : k); }, using === k, !explore);
    } else {
      button(acts, 'つかう', () => { g.sfx.select(); openMainMenu(g, 'bag', using === k ? -1 : k); }, using === k);
    }
    if (using === k && it.held) {
      g.party().forEach((a, i) => {
        const { acts: ac } = actorCard(p, a, a.heldItem && ITEMS[a.heldItem] ? `現在：${ITEMS[a.heldItem].name}` : 'もちもの なし');
        button(ac, '装備', () => {
          const prev = w.setHeldItem(i, id);
          s.items[id]--;
          if (prev) s.items[prev] = (s.items[prev] ?? 0) + 1;
          g.sfx.ready(); g.partyChanged();
          openMainMenu(g, 'bag', s.items[id] > 0 ? k : -1);
        }, false, !explore || a.heldItem === id);
      });
    } else if (using === k && it.mint) {
      g.party().forEach((a, i) => {
        const curNat = a.nature && NATURES[a.nature] ? NATURES[a.nature].name : 'まじめ';
        const { acts: ac } = actorCard(p, a, `現在の性格：${curNat} → ${NATURES[it.mint!].name}`);
        button(ac, '変更', () => {
          if (!w.setNature(i, it.mint!)) { g.sfx.deny(); return; }
          s.items[id]--;
          g.sfx.levelUp(); g.partyChanged();
          g.hud.say(`${a.species.name}の 性格が「${NATURES[it.mint!].name}」に 変わった！`, 2.4, true);
          openMainMenu(g, 'bag', s.items[id] > 0 ? k : -1);
        }, false, !explore || a.nature === it.mint);
      });
    } else if (using === k && it.ev) {
      g.party().forEach((a, i) => {
        const { acts: ac } = actorCard(p, a, it.ev!.reset ? '全努力値を0にリセット' : `${it.ev!.stat?.toUpperCase()} 努力値 +${it.ev!.delta}`);
        button(ac, '使う', () => {
          const ok = it.ev!.reset ? w.resetEvs(i) : w.addEv(i, it.ev!.stat!, it.ev!.delta ?? 32);
          if (!ok) { g.sfx.deny(); return; }
          s.items[id]--;
          g.sfx.levelUp(); g.partyChanged();
          openMainMenu(g, 'bag', s.items[id] > 0 ? k : -1);
        }, false, !explore);
      });
    } else if (using === k && it.tm) {
      const mv = MOVES[it.tm];
      g.party().forEach((a, i) => {
        const has = (a.extraMoves ?? []).includes(it.tm!) || a.moves.some((m) => m.id === it.tm);
        const { acts: ac } = actorCard(p, a, mv ? `${mv.name}: ${moveDescription(mv)}` : it.tm!);
        button(ac, has ? '習得済' : '覚える', () => {
          if (!w.teachMove(i, it.tm!, a.moves.length >= 4 ? 3 : undefined)) { g.sfx.deny(); return; }
          s.items[id]--;
          g.sfx.levelUp(); g.partyChanged();
          g.hud.say(`${a.species.name}は「${mv?.name ?? it.tm}」を覚えた！`, 2.4, true);
          openMainMenu(g, 'bag', s.items[id] > 0 ? k : -1);
        }, false, !explore || has);
      });
    } else if (using === k && !it.ball && !it.mat && !it.keyItem && !it.utility) {
      g.party().forEach((a, i) => {
        const ok = it.revive ? a.fainted : !a.fainted && a.hp < a.maxHp;
        const { acts: ac } = actorCard(p, a, `HP ${Math.max(0, Math.ceil(a.hp))}/${a.maxHp}`);
        button(ac, 'この 子に', () => {
          if (!w.useHeal(i, it.heal ?? 0, !!it.revive)) { g.sfx.deny(); return; }
          s.items[id]--;
          g.sfx.rest(); g.partyChanged();
          openMainMenu(g, 'bag', s.items[id] > 0 ? k : -1);
        }, false, !ok);
      });
    }
  });
  void BALLS;
}

function craftTab(g: Game, p: HTMLElement): void {
  const s = g.save;
  const matText = MATERIALS.map((m) => `${ITEMS[m].name}×${s.items[m] ?? 0}`).join(' ／ ');
  h('div', 'note', p, `各地の 光る採集ポイントで 素材を 集めて、強力な カプセル・もちもの・性格ミント・ひかるおまもりを クラフトしよう！\n所持素材：${matText}`);
  for (const r of RECIPES) {
    const out = ITEMS[r.out];
    if (!out) continue;
    const alreadyKey = !!out.keyItem && (s.items[r.out] ?? 0) > 0;
    const can = !alreadyKey && Object.entries(r.cost).every(([m, n]) => (s.items[m] ?? 0) >= n);
    const reqs = Object.entries(r.cost).map(([m, n]) => {
      const have = s.items[m] ?? 0;
      const col = have >= n ? '#78f098' : '#ff8a7a';
      return `<span style="color:${col}">${ITEMS[m]?.name ?? m} ${have}/${n}</span>`;
    }).join('　');
    const card = h('div', `card${can ? '' : ' down'}`, p);
    const ic = h('img', 'item-ic', card); ic.src = iconUrl(out.icon); ic.alt = '';
    const info = h('div', 'info', card);
    info.innerHTML = `<b>${out.name}${r.count > 1 ? ` ×${r.count}` : ''}</b>　<small>所持 ${s.items[r.out] ?? 0}</small><br>${r.note}<br>${reqs}`;
    const acts = h('div', 'acts', card);
    const can5 = !alreadyKey && !out.keyItem && Object.entries(r.cost).every(([m, n]) => (s.items[m] ?? 0) >= n * 5);
    button(acts, alreadyKey ? '所持済' : 'つくる', () => {
      if (!can) { g.sfx.deny(); return; }
      for (const [m, n] of Object.entries(r.cost)) s.items[m] = Math.max(0, (s.items[m] ?? 0) - n);
      s.items[r.out] = (s.items[r.out] ?? 0) + r.count;
      s.flags.craft_count = (s.flags.craft_count ?? 0) + 1;
      if (r.out === 'shiny_charm') g.world.shinyCharm = true;
      g.sfx.caught();
      g.syncBalls();
      g.persist();
      g.hud.say(`クラフト成功！ ${out.name}${r.count > 1 ? ` ×${r.count}` : ''}を 作った！`, 2.4, true);
      openMainMenu(g, 'craft');
    }, can, !can);
    if (!alreadyKey && !out.keyItem) {
      button(acts, '×5', () => {
        if (!can5) { g.sfx.deny(); return; }
        for (const [m, n] of Object.entries(r.cost)) s.items[m] = Math.max(0, (s.items[m] ?? 0) - n * 5);
        s.items[r.out] = (s.items[r.out] ?? 0) + r.count * 5;
        s.flags.craft_count = (s.flags.craft_count ?? 0) + 5;
        g.sfx.caught();
        g.syncBalls();
        g.persist();
        g.hud.say(`まとめてクラフト！ ${out.name} ×${r.count * 5}を 作った！`, 2.4, true);
        openMainMenu(g, 'craft');
      }, can5, !can5);
    }
  }
}

function mapTab(g: Game, p: HTMLElement): void {
  const s = g.save;
  const explore = g.world.mode === 'explore';
  h('div', 'note', p, `つぎの 目標：${g.objective()}`);
  const wpRow = h('div', 'row', p);
  const wp = s.waypoint;
  h('span', '', wpRow, wp ? `📍 ピン設定中：${ZONES[wp.zone]?.name ?? wp.zone} (${Math.round(wp.x)}, ${Math.round(wp.z)})` : '📍 ピン未設定');
  button(wpRow, '現在地にピン', () => {
    const tr = g.world.trainer;
    if (tr) {
      g.setWaypoint({ zone: g.zone.def.id, x: Math.round(tr.x), z: Math.round(tr.z), label: ZONES[g.zone.def.id]?.name });
      g.sfx.ready();
      openMainMenu(g, 'map');
    }
  });
  if (wp) {
    button(wpRow, 'ピン解除', () => {
      g.setWaypoint(null);
      g.sfx.select();
      openMainMenu(g, 'map');
    });
  }

  const strip = h('div', 'badge-strip', p);
  for (const b of g.badgeList()) {
    const pill = h('div', `badge-pill${b.got ? '' : ' off'}`, strip);
    const img = h('img', '', pill); img.src = iconUrl(b.icon); img.alt = '';
    h('span', '', pill, b.name);
  }

  for (const zid of ZONE_ORDER) {
    const z = ZONES[zid];
    const here = g.zone.def.id === zid;
    const visited = zid === 'town' || !!s.flags[`visited_${zid}`] || g.ephemeral;
    const card = h('div', `card${visited ? '' : ' down'}`, p);
    const ic = h('img', 'item-ic', card);
    ic.src = iconUrl(BIOME_BADGE[z.biome ?? 'meadow'] ?? 'badge_meadow');
    ic.alt = '';
    const lv = z.levelRange ? `Lv ${z.levelRange[0]}〜${z.levelRange[1]}` : '';
    const info = h('div', 'info', card);
    info.innerHTML = `<b>${z.name}</b>${here ? ' 【現在地】' : ''}　${lv}<br>${z.desc ?? ''}`;
    const acts = h('div', 'acts', card);
    if (here) {
      button(acts, 'いまここ', () => {}, true, true);
    } else if (visited) {
      button(acts, 'ワープ', () => {
        g.hud.toggleMenu(false);
        g.fastTravel(zid);
      }, false, !explore);
    } else {
      button(acts, '未到達', () => {}, false, true);
    }
  }
  if (!explore) h('div', 'note', p, '戦いの あいだは ワープ できません。');

  // ── ライドミニゲーム（リングくぐり・タイムアタック 全 3 コース） ──
  h('div', 'note', p, '🏁 ライドチャレンジ（リングくぐり・タイムアタック）：挑戦すると 適合ライドに 自動騎乗して スタート！');
  for (const rc of RACE_COURSES) {
    const unlocked = !!s.flags[`visited_${rc.zone}`] || g.ephemeral || rc.zone === 'field';
    const best10 = s.flags[`race_best_${rc.id}`];
    const bestTxt = best10 ? `自己ベスト ${(best10 / 10).toFixed(1)} 秒` : '未挑戦';
    const card = h('div', `card${unlocked ? '' : ' down'}`, p);
    const ic = h('img', 'item-ic', card);
    ic.src = iconUrl(rc.rideKind === 'fly' ? 'tool_glide' : rc.rideKind === 'water' ? 'tool_surf' : 'tool_ride');
    ic.alt = '';
    const info = h('div', 'info', card);
    info.innerHTML = `<b>${rc.name}</b>　<small style="color:#ffe27a">${bestTxt}</small><br>${rc.desc}<br><small>初回報酬：${rc.rewardLabel}</small>`;
    const acts = h('div', 'acts', card);
    button(acts, unlocked ? '挑戦する' : '未到達', () => {
      g.hud.toggleMenu(false);
      g.launchRace(rc.id);
    }, unlocked, !explore || !unlocked);
  }
}

function questsTab(g: Game, p: HTMLElement): void {
  const s = g.save;
  const f = s.flags;
  const got = Object.values(s.dex).filter((v) => v >= 2).length;
  const totalSp = Object.keys(SPECIES).length;
  const storiesSeen = STORY_EVENTS.filter((e) => !!f[`story_${e.id}`]).length;
  const racesDone = RACE_COURSES.filter((rc) => !!f[`race_clear_${rc.id}`] || (f[`race_best_${rc.id}`] ?? 0) > 0).length;
  const legendsIds = ['unryu', 'amakakeru', 'kagamimori', 'tsuchinomiya', 'kurageno', 'kakehashi', 'wadatsumi', 'amanoseki', 'hoshiyomi', 'hoshiryu'];
  const legendsGot = legendsIds.filter((id) => (s.dex[id] ?? 0) >= 2).length;
  const compChecks: [string, boolean][] = [
    [`あかし ${g.badges()}/3`, g.badges() >= 3],
    ['殿堂入り', !!f.game_cleared],
    ['遺跡クロガネ', !!f.npc_ruins_kurogane_rematch],
    ['天空塔主アマツ', !!f.npc_sky_spire_master],
    ['コロシアム5連戦', !!f.colosseum_clear],
    [`レース ${racesDone}/${RACE_COURSES.length}`, racesDone >= RACE_COURSES.length],
    [`伝説 ${legendsGot}/${legendsIds.length}`, legendsGot >= 7],
    [`ずかん ${got}/${totalSp}`, got >= totalSp],
  ];
  const compPct = Math.round(
    (
      Math.min(1, g.badges() / 3) * 15
      + (f.game_cleared ? 15 : 0)
      + (f.npc_ruins_kurogane_rematch ? 10 : 0)
      + (f.npc_sky_spire_master ? 15 : 0)
      + (f.colosseum_clear ? 15 : 0)
      + (racesDone / Math.max(1, RACE_COURSES.length)) * 10
      + Math.min(1, legendsGot / 7) * 10
      + Math.min(1, got / Math.max(1, totalSp)) * 10
    ),
  );
  const board = h('div', 'comp-board', p);
  const bh = h('div', 'comp-head', board);
  bh.innerHTML = `<span>📊 冒険達成度</span><b>${compPct}%</b>`;
  const bbar = h('div', 'bar', board);
  const bfill = h('i', '', bbar);
  bfill.style.width = `${compPct}%`;
  bfill.style.background = compPct >= 100 ? '#ffd858' : '#58d8ff';
  const bgrid = h('div', 'comp-grid', board);
  for (const [label, ok] of compChecks) {
    h('div', `comp-item${ok ? ' ok' : ''}`, bgrid, `${ok ? '✓ ' : ''}${label}`);
  }

  // ── ストーリー進行＆イベント回想（全 10 章） ──
  h('div', 'note', p, `📖 ストーリーの 軌跡（${storiesSeen}/${STORY_EVENTS.length} 章 解放済み — タップで回想再生）`);
  const stRow = h('div', 'chips', p);
  for (const ev of STORY_EVENTS) {
    const seen = !!f[`story_${ev.id}`];
    const b = button(stRow, `${ev.chapter} ${seen ? ev.title : '？？？'}`, () => {
      if (!seen) return;
      g.hud.toggleMenu(false);
      void g.script(() => playStoryEvent(g, ev, true));
    }, seen, !seen);
    b.style.borderLeftColor = seen ? '#78e8ff' : '#556070';
    if (seen) h('small', '', b, ev.summary);
  }

  const doneN = QUESTS.filter((q) => isClaimed(s, q)).length;
  h('div', 'note', p, `達成・受取済み ${doneN}/${QUESTS.length}。条件を 満たしたら 報酬を 受け取ろう！`);
  for (const q of QUESTS) {
    const prog = q.check(s);
    const claimed = isClaimed(s, q);
    const card = h('div', `card${claimed ? ' down' : ''}`, p);
    const info = h('div', 'info', card);
    info.innerHTML = `<b>${q.title}</b>　(${prog.cur}/${prog.max})<br>${q.desc}<br><small style="color:#ffe478">報酬：${q.reward.label}</small>`;
    const bar = h('div', 'bar', info);
    const fill = h('i', '', bar);
    fill.style.width = `${Math.min(100, (prog.cur / Math.max(1, prog.max)) * 100)}%`;
    fill.style.background = prog.done ? '#58e880' : '#64b8ff';
    const acts = h('div', 'acts', card);
    if (claimed) {
      button(acts, '受取済', () => {}, false, true);
    } else if (prog.done) {
      button(acts, '報酬をもらう', () => {
        if (claimQuest(s, q)) {
          g.sfx.caught();
          g.syncBalls();
          g.persist();
          g.hud.say(`クエスト報酬：${q.reward.label}`, 2.4, true);
          openMainMenu(g, 'quests');
        }
      }, true);
    } else {
      button(acts, '進行中', () => {}, false, true);
    }
  }
  const exDone = EXTRA_QUESTS.filter((q) => isClaimed(s, q)).length;
  h('div', 'note', p, `★ やりこみチャレンジ（${exDone}/${EXTRA_QUESTS.length}）— ローグライク・アリーナ・牧場・ギミック・戦闘技！`);
  for (const q of EXTRA_QUESTS) {
    const prog = q.check(s);
    const claimed = isClaimed(s, q);
    const card = h('div', `card${claimed ? ' down' : ''}`, p);
    const info = h('div', 'info', card);
    info.innerHTML = `<b>${q.title}</b>　(${prog.cur}/${prog.max})<br>${q.desc}<br><small style="color:#ffe478">報酬：${q.reward.label}</small>`;
    const bar = h('div', 'bar', info);
    const fill = h('i', '', bar);
    fill.style.width = `${Math.min(100, (prog.cur / Math.max(1, prog.max)) * 100)}%`;
    fill.style.background = prog.done ? '#58e880' : '#ffb84d';
    const acts = h('div', 'acts', card);
    if (claimed) {
      button(acts, '受取済', () => {}, false, true);
    } else if (prog.done) {
      button(acts, '報酬をもらう', () => {
        if (claimQuest(s, q)) {
          g.sfx.caught();
          g.syncBalls();
          g.persist();
          g.hud.say(`チャレンジ報酬：${q.reward.label}`, 2.4, true);
          openMainMenu(g, 'quests');
        }
      }, true);
    } else {
      button(acts, '進行中', () => {}, false, true);
    }
  }
}

function findEvoChain(speciesId: string): { id: string; evoLv?: number }[] {
  const all = Object.values(SPECIES);
  let root = speciesId;
  for (let guard = 0; guard < 4; guard++) {
    const prev = all.find((s) => s.evo?.to === root);
    if (!prev) break;
    root = prev.id;
  }
  const chain: { id: string; evoLv?: number }[] = [];
  let cur: string | undefined = root;
  for (let guard = 0; guard < 4 && cur && SPECIES[cur]; guard++) {
    const sp: typeof SPECIES[string] = SPECIES[cur];
    chain.push({ id: sp.id, evoLv: sp.evo?.level });
    cur = sp.evo?.to;
  }
  return chain;
}

function habitatsOf(speciesId: string): string[] {
  const out: string[] = [];
  for (const zid of ZONE_ORDER) {
    const z = ZONES[zid];
    if (z.herds.some((hd) => hd.species === speciesId)) out.push(z.name);
  }
  return out;
}

function dexTab(g: Game, p: HTMLElement, filter: 'all' | 'caught' | 'uncaught' | 'ride' | 'shiny' = 'all'): void {
  const d = g.save.dex, flags = g.save.flags, all = Object.values(SPECIES);
  const seen = all.filter((sp) => d[sp.id]).length, got = all.filter((sp) => d[sp.id] >= 2).length;
  const shinyN = all.filter((sp) => flags[`shiny_${sp.id}`]).length;
  h('div', 'note', p, `見つけた ${seen} ／ 捕まえた ${got} ／ 色違い ★${shinyN} ／ ぜんぶで ${all.length} 種類（タップで 詳細）`);

  // ── 図鑑コンプリート段階報酬（次の未受取マイルストーンを表示） ──
  const nextM = DEX_MILESTONES.find((m) => !flags[`m_${m.id}`]);
  if (nextM) {
    const ready = got >= nextM.need;
    const mc = h('div', 'card', p);
    const mi = h('div', 'info', mc);
    mi.innerHTML = `<b>🏆 ずかん報酬（${got}/${nextM.need} 種）</b><br><small style="color:#ffe478">${nextM.label}</small>`;
    const ma = h('div', 'acts', mc);
    button(ma, ready ? '受け取る！' : `あと ${nextM.need - got} 種`, () => {
      if (!claimDexMilestone(g.save, nextM)) return;
      if (nextM.item === 'shiny_charm') g.world.shinyCharm = true;
      g.sfx.caught(); g.syncBalls(); g.persist();
      g.hud.say(`🏆 ずかん報酬：${nextM.label}`, 2.6, true);
      openMainMenu(g, 'dex', -1, undefined, filter);
    }, ready, !ready);
  }

  const srow = h('div', 'search-row', p);
  const inp = document.createElement('input');
  inp.type = 'search';
  inp.placeholder = '名前やタイプで検索（例：ホシリュウ、ほのお）';
  inp.value = dexSearchQuery;
  srow.appendChild(inp);
  if (dexSearchQuery) {
    button(srow, 'クリア', () => { dexSearchQuery = ''; openMainMenu(g, 'dex', -1, undefined, filter); });
  }

  const fbar = h('div', 'tabs', p);
  const filters: ['all' | 'caught' | 'uncaught' | 'ride' | 'shiny', string][] = [
    ['all', `すべて (${all.length})`],
    ['caught', `捕獲済 (${got})`],
    ['uncaught', `未捕獲 (${all.length - got})`],
    ['ride', `ライド (${all.filter((s) => s.ride).length})`],
    ['shiny', `★色違い (${shinyN})`],
  ];
  for (const [fk, fl] of filters) {
    button(fbar, fl, () => { g.sfx.select(); openMainMenu(g, 'dex', -1, undefined, fk); }, filter === fk);
  }
  const grid = h('div', 'dex', p);
  const moreWrap = h('div', 'row', p);
  let limit = 60;
  const renderGrid = (): void => {
    grid.innerHTML = '';
    moreWrap.innerHTML = '';
    const q = dexSearchQuery.trim().toLowerCase();
    const list = all.filter((sp) => {
      if (filter === 'caught' && (d[sp.id] ?? 0) < 2) return false;
      if (filter === 'uncaught' && (d[sp.id] ?? 0) >= 2) return false;
      if (filter === 'ride' && !sp.ride) return false;
      if (filter === 'shiny' && !flags[`shiny_${sp.id}`]) return false;
      if (q) {
        const hitName = sp.name.toLowerCase().includes(q) || sp.id.toLowerCase().includes(q);
        const hitType = sp.types.some((t) => TYPE_NAMES[t].includes(q) || t.includes(q));
        if (!hitName && !hitType) return false;
      }
      return true;
    });
    for (const sp of list.slice(0, limit)) {
      const v = d[sp.id] ?? 0;
      const isShiny = !!flags[`shiny_${sp.id}`];
      const c = h('div', v >= 2 ? '' : v === 1 ? 'seen' : 'none', grid);
      const img = h('img', '', c); img.src = portraitUrl(sp.id); img.alt = ''; img.loading = 'lazy';
      h('span', '', c, v ? `${isShiny ? '★' : ''}${sp.name}` : '？？？');
      if (v > 0) {
        const tr = h('div', 'ty-row', c);
        for (const ty of sp.types) {
          const ti = h('img', '', tr); ti.src = iconUrl(`type_${ty}`); ti.alt = TYPE_NAMES[ty]; ti.loading = 'lazy';
        }
      }
      c.onclick = () => { g.sfx.select(); openMainMenu(g, 'dex', -1, sp.id); };
    }
    if (list.length > limit) {
      button(moreWrap, `もっと見る（残り ${list.length - limit} 種）`, () => {
        limit += 60;
        renderGrid();
      }, true);
    }
  };
  inp.addEventListener('input', () => { dexSearchQuery = inp.value; limit = 60; renderGrid(); });
  renderGrid();
}

function dexDetail(g: Game, p: HTMLElement, speciesId: string): void {
  const sp = SPECIES[speciesId];
  const d = g.save.dex;
  const known = (d[speciesId] ?? 0) > 0 || g.ephemeral;
  const isShiny = !!g.save.flags[`shiny_${speciesId}`];
  const backRow = h('div', 'row', p);
  button(backRow, '← ずかん一覧へ', () => { g.sfx.select(); openMainMenu(g, 'dex'); }, true);

  const hd = h('div', 'dex-detail-head', p);
  const img = h('img', '', hd);
  img.src = portraitUrl(sp.id);
  img.alt = '';
  if (!known) img.style.filter = 'brightness(0) opacity(0.4)';
  const coverId = g.save.photos?.[sp.id];
  if (known && coverId) {
    void loadPhotoBlob(coverId).then((ph) => { if (ph?.dataUrl) img.src = ph.dataUrl; });
  }
  const meta = h('div', 'dmeta', hd);
  const bst = sp.base.reduce((a, b) => a + b, 0);
  const stLbl = (d[speciesId] ?? 0) >= 2 ? '捕獲済み' : (d[speciesId] ?? 0) === 1 ? '発見済み' : '未発見';
  const shinyTag = isShiny ? ' <span style="color:#ffd848">★色違い発見</span>' : '';
  const ab = sp.ability ? ABILITY_DEFS[sp.ability] : undefined;
  meta.innerHTML = `<b>${known ? sp.name : '？？？'}</b>　<small>${stLbl}</small>${shinyTag}<br>`
    + `タイプ：${known ? typesOf(sp.id) : '？？？'}　／　サイズ：${sp.size}　／　種族値合計：${known ? bst : '???'}`
    + (known && ab ? `<br>特性：<b>${ab.name}</b> — ${ab.desc}` : '')
    + `<br>生息地：${habitatsOf(sp.id).join('・') || '進化または 特別な出会い'}`;

  if (known) {
    // 3D 回転プレビュー（タブ切替・メニュー閉時に確実に解放）
    const box3d = h('div', 'dex-3d-wrap', p);
    const cv = document.createElement('canvas');
    cv.width = 220; cv.height = 160;
    box3d.appendChild(cv);
    const ctrl = h('div', 'row', box3d);
    let spinning = true;
    button(ctrl, '鳴き声', () => g.sfx.cry(sp.size, sp.types[0], false, sp.id));
    button(ctrl, '回転切替', () => { spinning = !spinning; });
    if (coverId) {
      button(ctrl, '表紙解除', () => {
        if (g.save.photos) delete g.save.photos[sp.id];
        g.persist(); openMainMenu(g, 'dex', -1, sp.id);
      });
    }
    try {
      const ren = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true });
      ren.setSize(220, 160, false);
      const sc = new THREE.Scene();
      sc.add(new THREE.HemisphereLight(0xffffff, 0x506080, 1.35));
      const dl = new THREE.DirectionalLight(0xfff5e0, 1.1);
      dl.position.set(2, 4, 3);
      sc.add(dl);
      const cam = new THREE.PerspectiveCamera(40, 220 / 160, 0.1, 40);
      cam.position.set(0, 1.1, 3.6);
      cam.lookAt(0, 0.65, 0);
      const holder = new THREE.Group();
      sc.add(holder);
      const deliveredRoot = ModelView.getDeliveredRoot(sp.id);
      const fallbackView = deliveredRoot ? null : ModelView.forSpecies(sp);
      const previewObj = deliveredRoot ? deliveredRoot.clone(true) : fallbackView!.group.clone(true);
      holder.add(previewObj);
      let raf = 0;
      let alive = true;
      const loop = (): void => {
        if (!alive) return;
        if (spinning) holder.rotation.y += 0.018;
        ren.render(sc, cam);
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
      activeDexCleanup = () => {
        alive = false;
        cancelAnimationFrame(raf);
        if (fallbackView) fallbackView.dispose();
        ren.dispose();
        ren.forceContextLoss();
      };
    } catch {
      box3d.innerHTML = '';
      h('div', 'note', box3d, '3D プレビューはこの端末では利用できません');
    }
  }

  if (known && sp.ride) {
    const r = sp.ride;
    const extra = r.kind === 'fly' ? ` ／ 飛行高度 ${r.maxAlt ?? 16}m` : r.kind === 'glide' ? ' ／ 空中グライド' : r.water ? ' ／ 水上移動OK' : '';
    h('div', 'dex-ride-box', p, `【${RIDE_BADGE[r.kind]}対応】 速度 ×${r.speed.toFixed(2)} ／ 跳躍 ${r.jumpVel.toFixed(1)}${extra} — ${r.feel}`);
  }

  if (known) {
    const list = h('div', 'stat-list', p);
    sp.base.forEach((val, idx) => {
      const [label, color] = STAT_META[idx];
      const row = h('div', 'stat-row', list);
      h('span', '', row, label);
      h('b', '', row, String(val));
      const bar = h('div', 'sbar', row);
      const fill = h('i', '', bar);
      fill.style.width = `${Math.min(100, (val / 150) * 100)}%`;
      fill.style.background = color;
    });

    const chain = findEvoChain(sp.id);
    if (chain.length > 1) {
      h('div', 'note', p, '進化の 系統：');
      const strip = h('div', 'evo-strip', p);
      chain.forEach((node, idx) => {
        const nsp = SPECIES[node.id];
        const card = h('div', `evo-node${node.id === sp.id ? ' cur' : ''}`, strip);
        const im = h('img', '', card); im.src = portraitUrl(node.id); im.alt = '';
        h('span', '', card, nsp.name);
        card.onclick = () => { g.sfx.select(); openMainMenu(g, 'dex', -1, node.id); };
        if (idx + 1 < chain.length) h('span', '', strip, `→ (Lv${node.evoLv}) →`);
      });
    }

    h('div', 'note', p, `覚える 技（全 ${sp.learn.length} 種）：`);
    const chips = h('div', 'chips', p);
    for (const [lv, mid] of sp.learn) {
      const m = MOVES[mid];
      if (!m) continue;
      const b = button(chips, `Lv${lv} ${m.name}`, () => {}, false, true);
      b.style.opacity = '0.92';
      b.style.borderLeftColor = TYPE_COLORS[m.type];
      h('small', '', b, moveText(mid));
      h('div', 'move-desc', b, moveDescription(m));
    }
  } else {
    h('div', 'note', p, 'まだ 出会っていない モンスター。生息地を 探してみよう！');
  }
}

function hubTab(g: Game, p: HTMLElement): void {
  const explore = g.world.mode === 'explore';
  h('div', 'note', p, explore
    ? 'やりこみ施設・異変レーダー・バトルガイド。どこからでもすぐに挑戦できます！'
    : 'やりこみ施設・異変レーダー・バトルガイド。（※戦闘中は遺跡・アリーナ・異変ワープは利用できません）');
  const grid = h('div', 'gm-card-grid', p);
  const mkCard = (title: string, sub: string, desc: string, fn: () => void, disabled = false): void => {
    const btn = document.createElement('button');
    btn.className = 'gm-card';
    btn.disabled = disabled;
    if (disabled) btn.style.opacity = '0.45';
    btn.innerHTML = `<strong>${title}</strong><small>${sub}</small><p>${desc}</p>`;
    btn.onclick = () => { if (disabled) { g.sfx.deny(); return; } g.sfx.select(); disposeDex3d(); g.hud.toggleMenu(false); fn(); };
    grid.appendChild(btn);
  };
  mkCard('星晶ローグライク遺跡', `最高 ${g.save.rogueBestFloor ?? 0}F`, '15種のレリックで構築する無限階層ダンジョン！3階ごとにヌシ戦。', () => g.openRogue(), !explore);
  mkCard('AI アリーナ＆リプレイ', `レート ${g.save.arenaRating ?? 1000}`, '12の強豪メタチームと即時対戦・3D観戦・直近5戦リプレイ再生。', () => g.openArena(), !explore);
  mkCard('星晶牧場', `放牧 ${(g.save.ranch ?? []).length}/8`, '預かり所の仲間を最大8体放牧。2分ごとに素材自動回収＆絆UP！', () => g.openRanch());
  mkCard('フォトアルバム', '図鑑表紙設定可', '撮影した3D写真を閲覧し、図鑑のカスタム表紙として登録できます。', () => g.openAlbum());

  h('div', 'note', p, `📡 星晶異変レーダー：${outbreakSummary(g.save)}`);
  if (g.save.outbreak && g.save.outbreak.expiresAt > g.save.time) {
    const ob = g.save.outbreak;
    const row = h('div', 'row', p);
    button(row, `異変の現地（${ZONES[ob.zone]?.name ?? ob.zone}）へワープ`, () => {
      if (!explore) { g.sfx.deny(); return; }
      g.sfx.swap(); disposeDex3d(); g.hud.toggleMenu(false); g.warpTo(ob.zone);
    }, true, !explore);
  }

  h('div', 'note', p, '⚡ 8種＋α 属性コンボガイド：\n・やけど＋みず → 蒸発コンボ！(1.3x)\n・やけど＋くさ/ひこう → 烈風炎上！(1.25x)\n・まひ＋ほのお → 過負荷爆発！(1.3x・体勢削り+)\n・まひ＋みず → 通電水流！(1.25x)\n・どく＋ほのお → 毒霧爆燃！(1.3x)\n・こおり＋ほのお → 融解爆発！(1.35x・体勢削り+)\n・ねむり＋攻撃 → ねおき直撃！(1.35x)\n・ゆき＋格闘/岩/鋼 → 氷雪粉砕！ ／ あめ＋でんき → 豪雨雷撃！ ／ すなあらし＋岩/地 → 砂塵粉砕！');

  const abList = Object.values(ABILITY_DEFS).map((a) => `<b>${a.name}</b>: ${a.desc}`).join('<br>');
  const abBox = h('div', 'note', p);
  abBox.innerHTML = `<b>✨ 全 ${Object.keys(ABILITY_DEFS).length} 種 とくせい一覧</b><div class="gm-scroll short" style="margin-top:4px">${abList}</div>`;
}

function optsTab(g: Game, p: HTMLElement): void {
  const row = <T>(label: string, items: [string, T][], get: () => T, set: (v: T) => void): void => {
    const r = h('div', 'row', p);
    h('span', '', r, label);
    const btns: HTMLButtonElement[] = [];
    items.forEach(([name, v]) => {
      const b = button(r, name, () => { set(v); btns.forEach((o, i) => o.classList.toggle('on', items[i][1] === v)); g.saveOptions(); g.sfx.ready(); }, get() === v);
      btns.push(b);
    });
  };
  const o = g.scene.opts;
  row('解像度', [['自動', 'auto'], ['高', 'high'], ['中', 'mid'], ['低', 'low']] as [string, typeof o.quality][], () => o.quality, (v) => { o.quality = v; g.scene.applyOptions(); });
  row('影', [['あり', true], ['なし', false]], () => o.shadows, (v) => { o.shadows = v; g.scene.applyOptions(); });
  row('草', [['なし', 0], ['ふつう', 1], ['多い', 2]], () => o.grass, (v) => { o.grass = v; g.scene.applyOptions(); });
  row('カメラ感度', [['低', 0.6], ['標準', 1], ['高', 1.5]], () => o.camSens, (v) => { o.camSens = v; });
  row('カメラ上下', [['標準', false], ['反転', true]], () => o.invertY, (v) => { o.invertY = v; });
  row('カメラの 補助', [['あり', true], ['なし', false]], () => o.camAssist, (v) => { o.camAssist = v; });
  row('戦闘カメラ', [['迫力（近め）', 'close'], ['標準', 'standard']] as [string, typeof o.battleCam][], () => o.battleCam, (v) => { o.battleCam = v; });
  row('探索カメラ距離', [['近', 'near'], ['標準', 'normal'], ['遠', 'far']] as [string, NonNullable<typeof o.exploreZoom>][], () => o.exploreZoom ?? 'normal', (v) => { o.exploreZoom = v; });
  row('HUD レイアウト', [['標準', 'standard'], ['コンパクト', 'compact'], ['最小', 'minimal']] as [string, HudPreset][], () => g.hud.opts.preset ?? 'standard', (v) => { g.hud.opts.preset = v; });
  row('ミニマップ回転', [['北固定', false], ['カメラ追従', true]], () => !!g.hud.opts.minimapRotate, (v) => { g.hud.opts.minimapRotate = v; });
  row('色覚サポート', [['なし', false], ['記号表示', true]], () => !!g.hud.opts.colorblind, (v) => { g.hud.opts.colorblind = v; });
  row('操作スティック', [['追従', 'floating'], ['固定', 'fixed']] as [string, 'floating' | 'fixed'][], () => g.input.stickMode, (v) => { g.input.stickMode = v; });
  row('振動フィードバック', [['あり', true], ['なし', false]], () => g.hapticsOn, (v) => { g.hapticsOn = v; });
  row('ボタンサイズ', [['小さめ', 0.85], ['標準', 1], ['大きめ', 1.18]], () => g.hud.opts.hudScale, (v) => { g.hud.opts.hudScale = v; g.hud.layout(); });
  row('交代の ヒント', [['あり', true], ['なし', false]], () => g.hud.opts.swapHint, (v) => { g.hud.opts.swapHint = v; });
  row('性能の 表示', [['あり', true], ['なし', false]], () => g.hud.opts.perf, (v) => { g.hud.opts.perf = v; });
  row('BGM 音量', [['消音', 0], ['小', 0.35], ['中', 0.7], ['大', 1]], () => g.bgmVol, (v) => { g.bgmVol = v; g.bgm.setEnabled(v > 0); g.bgm.setVolume(v); });
  row('効果音 音量', [['消音', 0], ['小', 0.35], ['中', 0.7], ['大', 1]], () => g.sfxVol, (v) => { g.sfxVol = v; g.sfx.setEnabled(v > 0); g.sfx.setVolume(v); });

  // ── セーブ管理（3 スロット切替 ＋ JSON 書き出し／復元） ──
  const curSlot = getActiveSlot();
  const saves = listSaves();
  h('div', 'note', p, `💾 セーブ管理（現在：スロット ${curSlot + 1}/${SLOT_COUNT}）— iPad/iPhone 間のデータ移行は JSON 書き出し/読み込みが使えます`);
  const slotRow = h('div', 'row', p);
  for (let i = 0; i < SLOT_COUNT; i++) {
    const sv = saves[i];
    const lbl = sv ? `枠${i + 1}: ${ZONES[sv.zone]?.name?.slice(0, 5) ?? sv.zone}` : `枠${i + 1}: 空`;
    button(slotRow, lbl, () => {
      if (i === curSlot) return;
      g.persist();
      setActiveSlot(i);
      location.reload();
    }, i === curSlot);
  }
  const ioRow = h('div', 'row', p);
  button(ioRow, 'いま手動セーブ', () => { g.persist(); g.sfx.rest(); g.hud.say(`スロット ${curSlot + 1} に セーブした！`, 1.8, true); }, true);
  button(ioRow, 'JSON 書き出し', () => {
    g.persist();
    const json = exportSaveJson(g.save);
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(json).then(() => g.hud.say('セーブ JSON を クリップボードへ コピーした！', 2.2, true));
    }
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `3d-action-game-slot${curSlot + 1}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });
  button(ioRow, 'JSON 読み込み', () => {
    const raw = window.prompt('書き出したセーブ JSON を 貼り付けてください：');
    if (!raw) return;
    const parsed = importSaveJson(raw);
    if (!parsed) { g.sfx.deny(); g.hud.say('セーブ JSON の 形式が 正しくありません', 2.0, true); return; }
    g.ephemeral = true;
    storeSave(parsed, curSlot);
    g.hud.say('セーブデータを 復元しました！ 再読み込みします…', 2.0, true);
    window.setTimeout(() => location.reload(), 600);
  });

  const r = h('div', 'row', p);
  button(r, 'モデルの 一覧', () => { g.persist(); location.href = 'gallery.html'; });
  let armed = false;
  const wipe = button(r, 'この枠を 最初から', () => {
    if (!armed) { armed = true; wipe.textContent = 'セーブを 消す（もう 1 度 押す）'; wipe.style.borderColor = '#f05848'; return; }
    g.wipe();
  });
  h('div', 'note', p, [
    'そうさ（タッチ）：左で 移動、右を なぞると カメラ。右上の ミニマップを タップで ワールドマップ。',
    'そうさ（キー）：WASD 移動 ／ J こうげき・はなす ／ K かいひ ／ ;・M ガード ／ U I O P わざ ／ Q E 交代 ／ F いけ・もどれ ／ L 星晶リンク ／ N 共闘アシスト ／ R カプセル ／ X 玉替 ／ H クイック回復 ／ G 作戦切替 ／ Z しのび足 ／ Y フォト ／ ` カメラリセット ／ Tab 狙い ／ Esc メニュー。',
    'モンスターライド（探索時）：Shift 乗る・降りる ／ V ライド切替 ／ Space ジャンプ・滑空・飛行上昇 ／ C 飛行下降。',
    'ゲームパッド：左スティック 移動、右スティック カメラ、□ こうげき・はなす、× かいひ・ジャンプ、△ ○ R1 R2 わざ、L1 L2 交代、L3 カプセル。',
    'セーブは 自動（場所移動・キャンプ・捕獲・勝利・メニュー閉）＋ 手動セーブ・3 スロット対応。',
    `シード ${g.seed} ／ 版 ${__BUILD__}`,
  ].join('\n'));
}

// ── 店 ──

export function openShop(g: Game): void {
  const s = g.save;
  g.hud.setMenu((p) => {
    head(g, p, 'みせ');
    for (const id of SHOP) {
      const it = ITEMS[id];
      if ((it.needBadge ?? 0) > g.badges()) continue;
      const card = h('div', 'card', p);
      const ic = h('img', 'item-ic', card); ic.src = iconUrl(it.icon); ic.alt = '';
      const info = h('div', 'info', card);
      info.innerHTML = `<b>${it.name}</b>　${it.price}円　（持っている数 ${s.items[id] ?? 0}）<br>${it.desc}`;
      const acts = h('div', 'acts', card);
      for (const n of [1, 5]) {
        button(acts, `${n}こ 買う`, () => {
          if (s.money < it.price * n) { g.sfx.deny(); return; }
          g.persist();
          s.money -= it.price * n;
          s.items[id] = (s.items[id] ?? 0) + n;
          g.syncBalls(); g.sfx.buy();
          openShop(g);
        }, false, s.money < it.price * n);
      }
    }
    if (g.badges() < 2) h('div', 'note', p, '試練の あかしを 集めると、さらに 強力な カプセルや 秘薬が 並ぶ。');
    const r = h('div', 'row', p);
    button(r, 'とじる', () => g.hud.toggleMenu(false), true);
  });
}

// ── 預かり所 ──

let boxSortMode: 'order' | 'level' | 'ride' | 'shiny' | 'fav' = 'order';
let boxSearchQuery = '';
let boxTypeFilter = '';

export function openBox(g: Game): void {
  const s = g.save, w = g.world;
  g.hud.setMenu((p) => {
    head(g, p, '預かり所');
    const party = g.party();
    h('div', 'note', p, `てもち ${party.length}/${TUNE.partyMax}`);
    party.forEach((a, i) => {
      const { acts } = actorCard(p, a, a.moves.map((m) => m.name).join('・'));
      button(acts, a.favorite ? '★保護' : 'あずける', () => {
        if (a.favorite) { g.sfx.deny(); g.hud.say('★お気に入りは保護中です', 1.4, true); return; }
        const out = w.removeFromParty(i);
        if (!out) { g.sfx.deny(); return; }
        s.box.push(out);
        g.partyChanged(); g.sfx.swap();
        openBox(g);
      }, !!a.favorite, !!a.favorite || party.filter((b) => b !== a && !b.fainted).length === 0);
    });
    h('div', 'note', p, `預けている モンスター ${s.box.length}`);
    const srow = h('div', 'search-row', p);
    const inp = document.createElement('input');
    inp.type = 'search';
    inp.placeholder = '名前で検索…';
    inp.value = boxSearchQuery;
    srow.appendChild(inp);
    const sel = document.createElement('select');
    sel.innerHTML = `<option value="">全タイプ</option>` + Object.entries(TYPE_NAMES).map(([k, v]) => `<option value="${k}"${boxTypeFilter === k ? ' selected' : ''}>${v}</option>`).join('');
    srow.appendChild(sel);
    const sbar = h('div', 'tabs', p);
    const modes: [typeof boxSortMode, string][] = [
      ['order', '入手順'],
      ['level', 'Lv高い順'],
      ['ride', 'ライド可'],
      ['shiny', '★色違い'],
      ['fav', 'お気に入り'],
    ];
    for (const [mk, ml] of modes) {
      button(sbar, ml, () => { g.sfx.select(); boxSortMode = mk; openBox(g); }, boxSortMode === mk);
    }
    const listWrap = h('div', '', p);
    const renderList = (): void => {
      listWrap.innerHTML = '';
      const q = boxSearchQuery.trim().toLowerCase();
      const entries = s.box.map((m: PartyMember, idx: number) => ({ m, idx })).filter(({ m }) => {
        const sp = SPECIES[m.species];
        if (!sp) return false;
        if (boxSortMode === 'ride' && !sp.ride) return false;
        if (boxSortMode === 'shiny' && !m.shiny) return false;
        if (boxSortMode === 'fav' && !m.favorite) return false;
        if (boxTypeFilter && !sp.types.includes(boxTypeFilter as typeof sp.types[number])) return false;
        if (q && !sp.name.toLowerCase().includes(q) && !sp.id.toLowerCase().includes(q)) return false;
        return true;
      });
      if (boxSortMode === 'level') entries.sort((a, b) => b.m.level - a.m.level);
      for (const { m, idx } of entries) {
        const { acts } = memberCard(listWrap, m.species, m.level, m.hpFrac ?? 1, m.favorite ? '<span style="color:#ffd848">★お気に入り</span>' : '');
        button(acts, m.favorite ? '★' : '☆', () => {
          m.favorite = !m.favorite;
          g.persist(); g.sfx.select();
          renderList();
        }, !!m.favorite);
        button(acts, 'つれていく', () => {
          if (!w.addToParty(m)) { g.sfx.deny(); return; }
          s.box.splice(idx, 1);
          g.boxMember(m);
          g.partyChanged(); g.sfx.swap();
          openBox(g);
        }, false, party.length >= TUNE.partyMax);
      }
      if (entries.length === 0) h('div', 'note', listWrap, '条件に合う モンスターは いません。');
    };
    inp.addEventListener('input', () => { boxSearchQuery = inp.value; renderList(); });
    sel.addEventListener('change', () => { boxTypeFilter = sel.value; renderList(); });
    renderList();
    const r = h('div', 'row', p);
    button(r, 'とじる', () => g.hud.toggleMenu(false), true);
  });
}

// ── 最初の 1 匹 ──

const STARTER_NOTE: Record<string, string> = {
  ponha: 'ねばり強く、まもりが かたい。近くで 戦う。',
  hokuchi: 'すばやく、攻めが 強い。近くで 戦う。',
  pachahashi: '遠くから 水の 技で ねらう。',
};

export function openStarter(g: Game, done: (species: string) => void): void {
  g.hud.setMenu((p) => {
    h('h2', '', p, 'さいしょの 相棒を えらぶ');
    h('div', 'note', p, 'ハカセ「この 3 匹から、いっしょに 旅する 1 匹を えらんで おくれ。11 の 大地に 294 種の 仲間が 待っているぞ！」');
    const pick = h('div', 'pick', p);
    for (const id of STARTERS) {
      const sp = SPECIES[id];
      const card = h('div', 'card', pick);
      const img = h('img', '', card); img.src = portraitUrl(id); img.alt = '';
      const info = h('div', 'info', card);
      info.innerHTML = `<b>${sp.name}</b><br>${typesOf(id)} タイプ<br>${STARTER_NOTE[id] ?? ''}`;
      button(card, 'この 子に する', () => { g.sfx.caught(); g.hud.toggleMenu(false); done(id); }, true);
    }
  });
}

// ── 殿堂入り・グランド記録画面 ──

export function openEnding(g: Game): void {
  const s = g.save;
  const f = s.flags;
  const got = Object.values(s.dex).filter((v) => v >= 2).length;
  const total = Object.keys(SPECIES).length;
  const questsDone = QUESTS.filter((q) => isClaimed(s, q) || q.check(s).done).length;
  const racesDone = RACE_COURSES.filter((rc) => !!f[`race_clear_${rc.id}`] || (f[`race_best_${rc.id}`] ?? 0) > 0).length;
  const storiesSeen = STORY_EVENTS.filter((e) => !!f[`story_${e.id}`]).length;
  const isApex = !!f.npc_sky_spire_master;
  g.hud.setMenu((p) => {
    h('h2', '', p, isApex ? '✦ 天空制覇・グランド殿堂入り！ ✦' : '殿堂入り おめでとう！');
    h(
      'div',
      'note',
      p,
      [
        isApex ? '大地も 海も 大空も 制し、11 の大地の 新たな 伝説と なった！' : '決戦の覇者 ホムラを 打ち破り、天穹の 頂点へ 辿り着いた！',
        `プレイ時間 ${playTime(s.time)} ／ あかし ${g.badges()}/3 ／ ずかん捕獲 ${got}/${total}`,
        `ストーリー ${storiesSeen}/${STORY_EVENTS.length} 章 ／ クエスト ${questsDone}/${QUESTS.length} ／ レース ${racesDone}/${RACE_COURSES.length} ／ コロシアム ${f.colosseum_clear ? '制覇！' : '未制覇'}`,
      ].join('\n'),
    );
    const grid = h('div', 'ending-grid', p);
    for (const a of g.party()) {
      const box = h('div', 'ending-mon', grid);
      const im = h('img', '', box);
      im.src = portraitUrl(a.species.id);
      im.alt = '';
      const held = a.heldItem && ITEMS[a.heldItem] ? `<br><small>${ITEMS[a.heldItem].name}</small>` : '';
      const star = a.shiny ? '<span style="color:#ffd848">★</span>' : '';
      box.innerHTML += `<b>${star}${a.species.name}</b><br>Lv${a.level}　<span style="color:#ff9ac2">♡${Math.round(a.bond)}</span>${held}`;
    }
    h(
      'div',
      'note',
      p,
      [
        '【クリア後の 大冒険ロードマップ】',
        '・未踏の「ミハテ地方（渓谷→霧の古都→古代星晶遺跡）」で 本気のクロガネと決着！',
        '・上昇気流を越えて「てんくうの そらとう」頂上の 天空塔主アマツに 挑戦！',
        '・ホムラに 話しかけて「コロシアム 5 連戦（ボスラッシュ）」を 完全制覇！',
        `・7 体以上の 伝説モンスター捕獲、全 ${total} 種ずかんコンプリート、ライドレース記録更新を楽しもう！`,
      ].join('\n'),
    );
    const r = h('div', 'row', p);
    button(r, '冒険を つづける', () => { g.sfx.caught(); g.hud.toggleMenu(false); }, true);
  });
}
