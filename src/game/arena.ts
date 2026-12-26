/**
 * AI アリーナ：12 の強豪メタチームとの即時シミュレーション対戦・3D AI 観戦・直近 5 戦リプレイ再生。
 */
import { simulateBattle } from '../sim/headless';
import type { PartyMember, WeatherId } from '../sim/state';
import type { ReplayRecord, SaveData } from './save';

export interface ArenaTeamDef {
  id: string;
  name: string;
  title: string;
  aiLevel: number;
  weather?: WeatherId;
  party: PartyMember[];
}

export const ARENA_TEAMS: ArenaTeamDef[] = [
  { id: 't_meadow', name: '新緑の三銃士', title: 'ランク C', aiLevel: 1, party: [
    { species: 'bakedanu', level: 30, nature: 'hikaeme' }, { species: 'watagumo', level: 30, nature: 'okubyou' }, { species: 'nishikimori', level: 30, nature: 'ijippari' },
  ] },
  { id: 't_sun', name: '紅蓮の陽光隊', title: 'ランク B', aiLevel: 2, weather: 'sunny', party: [
    { species: 'hibanagiri', level: 38, nature: 'ijippari', heldItem: 'power_band' }, { species: 'yunohana', level: 38, nature: 'hikaeme' }, { species: 'enzan', level: 38, nature: 'yuukan' },
  ] },
  { id: 't_rain', name: '蒼波の豪雨隊', title: 'ランク B', aiLevel: 2, weather: 'rain', party: [
    { species: 'narukamo', level: 40, nature: 'hikaeme', heldItem: 'wise_glasses' }, { species: 'samidare', level: 40, nature: 'okubyou' }, { species: 'sumougaeru', level: 40, nature: 'ijippari' },
  ] },
  { id: 't_snow', name: '白銀の吹雪隊', title: 'ランク A', aiLevel: 2, weather: 'snow', party: [
    { species: 'ginsetsu', level: 46, nature: 'okubyou', heldItem: 'choice_specs' }, { species: 'tsuraragi', level: 46, nature: 'youki' }, { species: 'shiroganezuru', level: 46, nature: 'hikaeme' },
  ] },
  { id: 't_sand', name: '黄砂の城塞', title: 'ランク A', aiLevel: 2, weather: 'sandstorm', party: [
    { species: 'moushishi', level: 48, nature: 'ijippari', heldItem: 'choice_band' }, { species: 'iouseki', level: 48, nature: 'wanpaku', heldItem: 'assault_vest' }, { species: 'banjaku', level: 48, nature: 'reisei' },
  ] },
  { id: 't_volt', name: '紫電一閃', title: 'ランク B+', aiLevel: 2, party: [
    { species: 'hikarimai', level: 42, nature: 'okubyou' }, { species: 'dengasa', level: 42, nature: 'hikaeme' }, { species: 'naridaiko', level: 42, nature: 'yuukan' },
  ] },
  { id: 't_shadow', name: '宵闇の刃', title: 'ランク A', aiLevel: 3, weather: 'fog', party: [
    { species: 'kagegatana', level: 50, nature: 'youki', heldItem: 'life_orb' }, { species: 'yomiakari', level: 50, nature: 'okubyou' }, { species: 'kageegitsune', level: 50, nature: 'hikaeme' },
  ] },
  { id: 't_wall', name: '鉄壁の試練', title: 'ランク A+', aiLevel: 3, party: [
    { species: 'tsukigane', level: 52, nature: 'wanpaku', heldItem: 'leftovers' }, { species: 'kagamimori', level: 52, nature: 'odayaka', heldItem: 'assault_vest' }, { species: 'nebukuro', level: 52, nature: 'zubu' },
  ] },
  { id: 't_ninja', name: '疾風の隠密', title: 'ランク A', aiLevel: 3, party: [
    { species: 'kazamidori', level: 50, nature: 'youki', heldItem: 'swift_feather' }, { species: 'oboromusha', level: 50, nature: 'ijippari' }, { species: 'kamakenpou', level: 50, nature: 'youki' },
  ] },
  { id: 't_mystic', name: '星晶の賢者', title: 'ランク S', aiLevel: 3, party: [
    { species: 'hoshiryu', level: 58, nature: 'hikaeme', heldItem: 'choice_specs' }, { species: 'runemask', level: 58, nature: 'reisei' }, { species: 'kintsugi', level: 58, nature: 'odayaka' },
  ] },
  { id: 't_dragon', name: '天竜の覇者', title: 'ランク S+', aiLevel: 3, weather: 'wind', party: [
    { species: 'amakakeru', level: 64, nature: 'youki', heldItem: 'life_orb' }, { species: 'ryuugane', level: 64, nature: 'ijippari' }, { species: 'unryu', level: 64, nature: 'hikaeme' },
  ] },
  { id: 't_apex', name: '頂点の調和', title: 'ランク SS', aiLevel: 3, party: [
    { species: 'oobake', level: 68, nature: 'ijippari', heldItem: 'focus_sash' }, { species: 'hibanagiri', level: 68, nature: 'youki', heldItem: 'choice_band' }, { species: 'narukamo', level: 68, nature: 'hikaeme', heldItem: 'assault_vest' },
  ] },
];

export const MAX_REPLAYS = 5;

export function recordBattleReplay(save: SaveData, rec: ReplayRecord): void {
  const list = save.replays ? [...save.replays] : [];
  list.unshift(rec);
  save.replays = list.slice(0, MAX_REPLAYS);
}

export function runInstantArenaMatch(
  playerParty: PartyMember[],
  teamIdx: number,
  seed: number,
): ReplayRecord {
  const team = ARENA_TEAMS[Math.max(0, Math.min(ARENA_TEAMS.length - 1, teamIdx))];
  const p = playerParty.slice(0, 3).map((m) => ({ ...m, hpFrac: 1 }));
  const f = team.party.map((m) => ({ ...m, hpFrac: 1 }));
  const res = simulateBattle(p, f, 2, team.aiLevel, seed, 240);
  return {
    id: `rp_${seed}_${team.id}`,
    label: `vs ${team.name}`,
    date: new Date().toISOString().slice(0, 10),
    seed,
    weather: team.weather,
    player: p,
    foe: f,
    aiLevels: [2, team.aiLevel],
    winner: res.winner,
    durationSec: Math.round(res.frames / 60),
    hash: res.hash,
  };
}

/** AI アリーナ＆リプレイモーダル */
export function openArenaHub(ctx: {
  save: SaveData;
  onInstant: (teamIdx: number) => ReplayRecord;
  onSpectate: (teamIdx: number, speed: 1 | 2) => void;
  onReplay: (rec: ReplayRecord) => void;
}): void {
  if (typeof document === 'undefined') return;
  const old = document.getElementById('arena-modal');
  if (old) old.remove();
  const wrap = document.createElement('div');
  wrap.id = 'arena-modal';
  wrap.className = 'gm-modal-backdrop';
  const rating = ctx.save.arenaRating ?? 1000;
  const streak = ctx.save.arenaStreak ?? 0;
  const replays = ctx.save.replays ?? [];

  const teamsHtml = ARENA_TEAMS.map((t, i) => `
    <div class="gm-list-row">
      <div><strong>${t.name}</strong> <small>${t.title} / AI Lv${t.aiLevel}</small></div>
      <div class="gm-btn-grp">
        <button class="gm-btn small" data-sim="${i}">即時対戦</button>
        <button class="gm-btn small primary" data-spec="${i}">観戦</button>
      </div>
    </div>`).join('');

  const replayHtml = replays.length
    ? replays.map((r, i) => `
      <div class="gm-list-row">
        <div><b>${r.label}</b> <small>${r.date} / ${r.winner === 0 ? '勝利' : r.winner === 1 ? '敗北' : '引分'} (${r.durationSec}s)</small></div>
        <button class="gm-btn small" data-rep="${i}">再現</button>
      </div>`).join('')
    : '<p class="gm-muted">まだリプレイがありません。</p>';

  wrap.innerHTML = `<div class="gm-modal">
    <h3>AI アリーナ＆リプレイ</h3>
    <div class="gm-row"><span>レート: <b>${rating}</b></span><span>連勝: <b>${streak}</b></span></div>
    <div class="gm-scroll">${teamsHtml}</div>
    <h4>直近リプレイ（最大 ${MAX_REPLAYS} 戦）</h4>
    <div class="gm-scroll short">${replayHtml}</div>
    <div class="gm-actions"><button class="gm-btn" data-act="close">閉じる</button></div>
  </div>`;
  document.body.appendChild(wrap);

  wrap.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest('button');
    if (!el) return;
    if (el.getAttribute('data-act') === 'close') { wrap.remove(); return; }
    const si = el.getAttribute('data-sim');
    if (si !== null) {
      const rec = ctx.onInstant(Number(si));
      const box = document.createElement('div');
      box.className = 'gm-toast';
      box.textContent = `${rec.label}: ${rec.winner === 0 ? '勝利！' : rec.winner === 1 ? '敗北…' : '引き分け'} (${rec.durationSec}秒 / hash:${rec.hash.toString(16)})`;
      wrap.querySelector('.gm-modal')?.prepend(box);
      return;
    }
    const sp = el.getAttribute('data-spec');
    if (sp !== null) { wrap.remove(); ctx.onSpectate(Number(sp), 1); return; }
    const rp = el.getAttribute('data-rep');
    if (rp !== null) { const r = replays[Number(rp)]; if (r) { wrap.remove(); ctx.onReplay(r); } }
  });
}
