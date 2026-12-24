/**
 * メニューの 中身（手持ち・バッグ・ちず・ずかん・設定・店・預かり所・最初の 1 匹）。
 * 画面の 部品を 組み立てて、押された ときに 計算の 側の 入口（World の 公開の 関数）を 呼ぶ だけ。
 */
import { MOVES, SPECIES, expForLevel, knownMoves } from '../sim/defs';
import type { Actor, PartyMember } from '../sim/state';
import { TUNE } from '../sim/tuning';
import { TYPE_COLORS, TYPE_NAMES } from '../sim/types';
import { iconUrl, portraitUrl } from '../ui/hud';
import { STARTERS, ZONE_ORDER, ZONES } from '../world/zones';
import type { Game } from './game';
import { BALLS, ITEMS, SHOP } from './items';

export type Tab = 'party' | 'bag' | 'map' | 'dex' | 'opts';

const BIOME_BADGE: Record<string, string> = {
  meadow: 'badge_meadow',
  harbor: 'badge_harbor',
  snow: 'badge_snow',
  volcano: 'badge_volcano',
  sanctum: 'badge_sky',
};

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
  info.innerHTML = `<b>${sp.name}</b> Lv${level}　${typesOf(species)}${extra ? `<br>${extra}` : ''}`;
  const bar = h('div', 'bar', info); const fill = h('i', '', bar);
  fill.style.width = `${Math.max(0, hpFrac) * 100}%`;
  fill.style.background = hpFrac > 0.5 ? '#58d868' : hpFrac > 0.2 ? '#f0c838' : '#f05848';
  const acts = h('div', 'acts', card);
  return { card, info, acts };
}

function actorCard(parent: HTMLElement, a: Actor, extra = ''): ReturnType<typeof memberCard> {
  return memberCard(parent, a.species.id, a.level, a.fainted ? 0 : a.hp / a.maxHp, extra);
}

function moveText(id: string): string {
  const m = MOVES[id];
  return m.category === 'status' ? `${TYPE_NAMES[m.type]}・補助・${(m.cooldown / 60).toFixed(1)}秒` : `${TYPE_NAMES[m.type]}・威力 ${m.power}・${(m.cooldown / 60).toFixed(1)}秒`;
}

// ── メイン メニュー ──

export function openMainMenu(g: Game, tab: Tab = 'party', sub = -1): void {
  g.hud.setMenu((p) => {
    head(g, p, 'メニュー');
    const tabs = h('div', 'tabs', p);
    const names: [Tab, string][] = [['party', 'てもち'], ['bag', 'バッグ'], ['map', 'ちず'], ['dex', 'ずかん'], ['opts', 'せってい']];
    for (const [t, n] of names) button(tabs, n, () => { g.sfx.select(); openMainMenu(g, t); }, t === tab);
    button(tabs, 'とじる', () => g.hud.toggleMenu(false));
    if (tab === 'party') partyTab(g, p, sub);
    else if (tab === 'bag') bagTab(g, p, sub);
    else if (tab === 'map') mapTab(g, p);
    else if (tab === 'dex') dexTab(g, p);
    else optsTab(g, p);
  });
}

function partyTab(g: Game, p: HTMLElement, editing: number): void {
  const w = g.world, party = g.party();
  const explore = w.mode === 'explore';
  party.forEach((a, i) => {
    const e0 = expForLevel(a.species.growth, a.level), e1 = expForLevel(a.species.growth, a.level + 1);
    const evo = a.species.evo ? `／ Lv${a.species.evo.level}で 進化` : '';
    const { acts } = actorCard(p, a, `HP ${Math.max(0, Math.ceil(a.hp))}/${a.maxHp}　つぎの レベルまで ${Math.max(0, e1 - a.exp)}（${Math.round(((a.exp - e0) / Math.max(1, e1 - e0)) * 100)}%）${evo}<br>${a.moves.map((m) => m.name).join('・')}`);
    button(acts, 'わざ', () => { g.sfx.select(); openMainMenu(g, 'party', editing === i ? -1 : i); }, editing === i);
    button(acts, '先頭へ', () => {
      const order = [i, ...party.map((_, k) => k).filter((k) => k !== i)];
      w.reorderParty(order);
      g.partyChanged(); g.sfx.swap();
      openMainMenu(g, 'party');
    }, false, !explore || i === 0 || a.fainted);
    if (editing === i) {
      const known = knownMoves(a.species, a.level);
      const cur = a.moves.map((m) => m.id);
      h('div', 'note', p, `使う 技を 4 つまで えらぶ（覚えている 技 ${known.length}）。押すと 入れかわる。${explore ? '' : '戦いの あいだは 変えられない。'}`);
      const chips = h('div', 'chips', p);
      for (const id of known) {
        const m = MOVES[id], on = cur.includes(id);
        const b = button(chips, m.name, () => {
          let next = on ? cur.filter((x) => x !== id) : [...cur, id];
          if (next.length > 4) next = next.slice(1);
          if (next.length === 0) { g.sfx.deny(); return; }
          if (w.setMoves(i, next)) { g.sfx.select(); g.partyChanged(); }
          openMainMenu(g, 'party', i);
        }, on, !explore);
        b.style.borderLeftColor = TYPE_COLORS[m.type];
        h('small', '', b, moveText(id));
      }
    }
  });
  h('div', 'note', p, `手持ち ${party.length}/${TUNE.partyMax}。戦いに 出るのは、先頭から 元気な 3 匹。預かり所は、里の研究所前・雪山観測所。`);
}

function bagTab(g: Game, p: HTMLElement, using: number): void {
  const s = g.save, w = g.world;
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
    } else {
      button(acts, 'つかう', () => { g.sfx.select(); openMainMenu(g, 'bag', using === k ? -1 : k); }, using === k);
    }
    if (using === k && !it.ball) {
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

function mapTab(g: Game, p: HTMLElement): void {
  const s = g.save;
  const explore = g.world.mode === 'explore';
  h('div', 'note', p, `つぎの 目標：${g.objective()}`);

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
}

function dexTab(g: Game, p: HTMLElement): void {
  const d = g.save.dex, all = Object.values(SPECIES);
  const seen = all.filter((sp) => d[sp.id]).length, got = all.filter((sp) => d[sp.id] >= 2).length;
  h('div', 'note', p, `見つけた ${seen} ／ 捕まえた ${got} ／ ぜんぶで ${all.length} 種類`);
  const grid = h('div', 'dex', p);
  for (const sp of all) {
    const v = d[sp.id] ?? 0;
    const c = h('div', v >= 2 ? '' : v === 1 ? 'seen' : 'none', grid);
    const img = h('img', '', c); img.src = portraitUrl(sp.id); img.alt = ''; img.loading = 'lazy';
    h('span', '', c, v ? sp.name : '？？？');
    if (v > 0) {
      const tr = h('div', 'ty-row', c);
      for (const ty of sp.types) {
        const ti = h('img', '', tr); ti.src = iconUrl(`type_${ty}`); ti.alt = TYPE_NAMES[ty]; ti.loading = 'lazy';
      }
    }
  }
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
  row('カメラの 補助', [['あり', true], ['なし', false]], () => o.camAssist, (v) => { o.camAssist = v; });
  row('交代の ヒント', [['あり', true], ['なし', false]], () => g.hud.opts.swapHint, (v) => { g.hud.opts.swapHint = v; });
  row('性能の 表示', [['あり', true], ['なし', false]], () => g.hud.opts.perf, (v) => { g.hud.opts.perf = v; });
  row('効果音', [['あり', true], ['なし', false]], () => g.sfx.enabled, (v) => { g.sfx.enabled = v; });
  row('曲', [['あり', true], ['なし', false]], () => g.bgm.enabled, (v) => { g.bgm.setEnabled(v); });
  const r = h('div', 'row', p);
  button(r, 'モデルの 一覧', () => { g.persist(); location.href = 'gallery.html'; });
  let armed = false;
  const wipe = button(r, 'さいしょから やりなおす', () => {
    if (!armed) { armed = true; wipe.textContent = 'セーブを 消す（もう 1 度 押す）'; wipe.style.borderColor = '#f05848'; return; }
    g.wipe();
  });
  h('div', 'note', p, [
    'そうさ（タッチ）：左で 移動、右を なぞると カメラ。右上の ミニマップを タップで ワールドマップ。',
    'そうさ（キー）：WASD 移動 ／ J こうげき・はなす ／ K かいひ ／ U I O P わざ ／ Q E 交代 ／ F いけ・もどれ ／ R カプセル ／ Tab 狙い ／ Enter はなす ／ Esc メニュー。',
    'ゲームパッド：左スティック 移動、右スティック カメラ、□ こうげき・はなす、× かいひ、△ ○ R1 R2 わざ、L1 L2 交代、L3 カプセル。',
    'セーブは 自動（場所を 移った・休んだ・捕まえた・勝った・メニューを 閉じた とき）。',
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

export function openBox(g: Game): void {
  const s = g.save, w = g.world;
  g.hud.setMenu((p) => {
    head(g, p, '預かり所');
    const party = g.party();
    h('div', 'note', p, `てもち ${party.length}/${TUNE.partyMax}`);
    party.forEach((a, i) => {
      const { acts } = actorCard(p, a, a.moves.map((m) => m.name).join('・'));
      button(acts, 'あずける', () => {
        const out = w.removeFromParty(i);
        if (!out) { g.sfx.deny(); return; }
        s.box.push(out);
        g.partyChanged(); g.sfx.swap();
        openBox(g);
      }, false, party.filter((b) => b !== a && !b.fainted).length === 0);
    });
    h('div', 'note', p, `預けている モンスター ${s.box.length}`);
    s.box.forEach((m: PartyMember, i) => {
      const { acts } = memberCard(p, m.species, m.level, m.hpFrac ?? 1);
      button(acts, 'つれていく', () => {
        if (!w.addToParty(m)) { g.sfx.deny(); return; }
        s.box.splice(i, 1);
        g.boxMember(m);
        g.partyChanged(); g.sfx.swap();
        openBox(g);
      }, false, party.length >= TUNE.partyMax);
    });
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
    h('div', 'note', p, 'ハカセ「この 3 匹から、いっしょに 旅する 1 匹を えらんで おくれ。6 つの 大地に 61 種の 仲間が 待っているぞ！」');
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
