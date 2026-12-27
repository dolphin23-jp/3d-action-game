/**
 * ゲームの 進行（P1 縦切り）。入力 → 固定ステップの 計算 → 描画、を つなぐ。
 * 計算は 1 秒 60 ステップで 固定。描画は 端末の 速さに 合わせ、ステップの あいだを 補間する（DESIGN §5・§8）。
 * ここが 受け持つ もの：セーブ、ゾーンの 切りかえ、モデルの 読みこみ、会話・店・回復・預かり所・試練、曲の 切りかえ。
 */
import { Bgm } from '../audio/bgm';
import { Sfx } from '../audio/sfx';
import { hapticPulse } from '../engine/haptics';
import { Input } from '../engine/input';
import { ModelView } from '../render/actors';
import { loadFxModel, loadManifest, loadModel, loadPropGeometry, type ModelEntry } from '../render/models';
import type { PropGeos } from '../render/terrain';
import { SceneView } from '../render/scene';
import { SPECIES } from '../sim/defs';
import { BTN, type Actor, type FieldConfig, type InputFrame, type PartyMember } from '../sim/state';
import { World } from '../sim/world';
import { Dialog } from '../ui/dialog';
import { Hud, iconUrl, portraitUrl, type HudCtx, type HudPreset } from '../ui/hud';
import { TYPE_NAMES, type TypeId } from '../sim/types';
import { buildZone, type ExitDef, type FieldGimmick, type GatherNode, type Person, type Spring, type Switch, type Treasure, type Zone } from '../world/zone';
import { STARTER_LEVEL, TEST_PARTY, ZONES } from '../world/zones';
import { ARENA_TEAMS, openArenaHub, recordBattleReplay, runInstantArenaMatch } from './arena';
import { openCampBonding } from './camp';
import { CHAPTERS, playBossIntroCutscene, playEvolutionCutscene, playLeaderIntroCutscene, showBadgeBanner, showChapterBanner } from './cutscene';
import { BALLS, HEALS, ITEMS } from './items';
import { disposeDex3d, openBox, openEnding, openMainMenu, openShop, openStarter } from './menus';
import { maybeSpawnOutbreak, nocturnalHerdsForZone, outbreakByKind, outbreakHerdsForZone } from './outbreak';
import { openPhotoAlbum, openPhotoMode } from './photo';
import { totalClaimableCount } from './quests';
import { RACE_COURSES, hideRaceHud, startRaceCourse, stepActiveRace, type ActiveRace } from './race';
import { openRanchMenu } from './ranch';
import { createRogueRun, openRogueHub, pickRelicChoices, type RogueFloorDef, type RogueNodeKind, type RogueRunState } from './roguelike';
import { clearSave, loadSave, newSave, setActiveSlot, storeSave, type ReplayRecord, type SaveData, type WaypointSave } from './save';
import { STORY_EVENTS, playStoryEvent } from './story';
import { triggerTutorial, type TutorialTipDef } from './tutorial';

const STEP = 1 / 60;
const OPT_KEY = '3dag.pilot.opts';
const TALK_RANGE = 3.0;
export const GATHER_RESPAWN_SEC = 180;

export function isGatherAvailable(flags: Record<string, number>, key: string, nowSec: number): boolean {
  const stamped = flags[`gather_${key}`];
  if (!stamped) return true;
  // 旧セーブ互換：1 が入っている場合は即時復活扱いにせず、180秒経過までは再採集可判定にしない（>=2 はタイムスタンプ）
  if (stamped === 1) return false;
  return nowSec - stamped >= GATHER_RESPAWN_SEC;
}
/** 顔の 絵が ある 人（全 13 キャラ） */
const FACES = new Set([
  'chr_player', 'chr_trainer_boy', 'chr_healer', 'chr_shopkeeper', 'chr_trial_leader',
  'chr_professor', 'chr_rival', 'chr_keeper', 'chr_sailor', 'chr_fisher',
  'chr_hiker', 'chr_trial_ice', 'chr_antagonist_boss',
]);
const BADGE_DEFS = [
  { flag: 'badge_wakaba', name: 'わかばの あかし', icon: 'badge_meadow' },
  { flag: 'badge_hyousetsu', name: 'ひょうせつの あかし', icon: 'badge_snow' },
  { flag: 'badge_kokuen', name: 'こくえんの あかし', icon: 'badge_volcano' },
] as const;

const RIDE_TEST_PARTY: PartyMember[] = [
  { species: 'hiitachi', level: 30, bond: 25 },
  { species: 'narukamo', level: 34, bond: 20 },
  { species: 'kazamidori', level: 34, bond: 20 },
  { species: 'amakakeru', level: 52, bond: 45 },
  { species: 'moushishi', level: 36, bond: 20 },
];

const COLOSSEUM_ROUNDS: { name: string; aiLevel: number; party: PartyMember[] }[] = [
  { name: '第1戦：蒼海の猛将', aiLevel: 2, party: [{ species: 'samidare', level: 45 }, { species: 'sumougaeru', level: 45 }, { species: 'narukamo', level: 46 }] },
  { name: '第2戦：氷雪の賢者', aiLevel: 2, party: [{ species: 'tsuraragi', level: 48 }, { species: 'shiroganezuru', level: 48 }, { species: 'fubukimashira', level: 49 }] },
  { name: '第3戦：紅蓮の覇王', aiLevel: 3, party: [{ species: 'yomiakari', level: 51, heldItem: 'wise_glasses' }, { species: 'hibanagiri', level: 51, heldItem: 'power_band' }, { species: 'enzan', level: 52, heldItem: 'leftovers' }] },
  { name: '第4戦：影刃の達人', aiLevel: 3, party: [{ species: 'kageegitsune', level: 54, heldItem: 'swift_feather' }, { species: 'kagegatana', level: 54, heldItem: 'focus_sash' }, { species: 'oboromusha', level: 55, heldItem: 'power_band' }] },
  { name: '最終戦：天穹の守護団', aiLevel: 3, party: [{ species: 'ryuugane', level: 56, heldItem: 'leftovers' }, { species: 'hoshiryu', level: 57, heldItem: 'wise_glasses' }, { species: 'amakakeru', level: 58, heldItem: 'life_orb' }] },
];

interface Saved {
  quality: 'auto' | 'high' | 'mid' | 'low'; grass: number; shadows: boolean; camAssist: boolean;
  battleCam: 'close' | 'standard';
  exploreZoom?: 'near' | 'normal' | 'far';
  camSens: number; invertY: boolean; hudScale: number;
  hudPreset?: HudPreset;
  minimapRotate?: boolean;
  colorblind?: boolean;
  stickMode?: 'floating' | 'fixed';
  haptics?: boolean;
  perf: boolean; swapHint: boolean; sound: boolean; music: boolean;
  bgmVol: number; sfxVol: number;
}

export class Game {
  zone!: Zone;
  world!: World;
  scene: SceneView;
  hud: Hud;
  dlg: Dialog;
  input = new Input();
  sfx = new Sfx();
  bgm = new Bgm();
  save: SaveData;
  targetId = -1;
  paused = true;
  /** 自動の 確認用（セーブを 書かない） */
  ephemeral = false;
  seed: number;
  bgmVol = 0.7;
  sfxVol = 1;
  hapticsOn = true;

  private acc = 0;
  private last = 0;
  private prev = new Float32Array(2);
  private frame: InputFrame = { mx: 0, mz: 0, buttons: 0, target: -1 };
  private fps = 60;
  private worst = 0;
  private worstT = 0;
  private simMs = 0;
  private dropped = 0;
  private zones = new Map<string, Zone>();
  private manifest: ModelEntry[] = [];
  private loading = new Map<string, Promise<void>>();
  private geos: PropGeos = {};
  private fade: HTMLDivElement;
  private zoneName: HTMLDivElement;
  private zoneNameT = 0;
  /** 会話・切りかえなど、計算を 止めて 進める 場面の 数 */
  private busy = 0;
  private started = false;
  private talkTo: Person | null = null;
  private talkIdx = -1;
  private nearTreasure: Treasure | null = null;
  private nearGather: GatherNode | null = null;
  private nearSpring: Spring | null = null;
  private nearSwitch: Switch | null = null;
  private nearGimmick: FieldGimmick | null = null;
  private nearCamp = false;
  private nearWarp = false;
  private activeRace: ActiveRace | null = null;
  private gateToastCd = 0;
  private demoT = 0;
  private hitstopT = 0;
  private slowMoT = 0;
  private slowMoScale = 0.25;
  private padFlight: { sx: number; sz: number; tx: number; tz: number; t: number; dur: number } | null = null;
  private padCd = 0;
  private thermalCd = 0;
  private seenBossIntros = new Set<string>();
  private colosseumRound = -1;
  private colosseumNpcId = -1;
  private rogueRun: RogueRunState = createRogueRun(104729);
  private activeRogueFloor: RogueFloorDef | null = null;
  private activeRogueNpcId = -1;
  private activeArenaNpcId = -1;
  private activeArenaTeamIdx = -1;
  private activeArenaIsReplay = false;
  private spectateMode = false;
  private spectateSpeed: 1 | 2 = 1;
  private outbreakTickT = 0;
  private lastOutbreakId = '';
  private prevClaimable = -1;
  private lastButtons = 0;
  private saveT = 0;
  private bgmT = 0;
  private visits = 0;
  private ctx: HudCtx = { talk: null, balls: 0, ballName: '' };

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    const q = new URLSearchParams(location.search);
    this.seed = Number(q.get('seed') ?? 12345) || 12345;
    const stored = loadSave();
    this.save = stored ?? newSave('ponha', STARTER_LEVEL, 'town', ZONES.town.start.x, ZONES.town.start.z);
    if (this.save.rogueRun) {
      this.rogueRun = {
        active: this.save.rogueRun.active,
        floor: this.save.rogueRun.floor,
        seed: this.save.rogueRun.seed,
        relics: [...this.save.rogueRun.relics],
        pendingChoices: [...this.save.rogueRun.pendingChoices],
      };
    }
    // 自動の 確認用：?party=test|ride&zone=field で、きまった 手持ちと 場所から 始める（セーブは 書かない）
    if (q.has('party') || q.has('zone')) {
      this.ephemeral = true;
      const z = ZONES[q.get('zone') ?? ''] ? (q.get('zone') as string) : 'town';
      this.save = newSave('ponha', STARTER_LEVEL, z, -1, -1);
      if (q.get('party') === 'test') this.save.party = TEST_PARTY.map((m) => ({ ...m }));
      else if (q.get('party') === 'ride') this.save.party = RIDE_TEST_PARTY.map((m) => ({ ...m }));
      for (const m of this.save.party) this.save.dex[m.species] = 2;
      this.save.items.capsule = 20;
    }
    this.scene = new SceneView(canvas);
    this.scene.onFootstep = (heavy, dist, surface) => {
      if (dist < 22) this.sfx.step(heavy * Math.max(0.25, 1 - dist / 22), undefined, surface);
    };
    this.input.attach(ui);
    this.hud = new Hud(ui, this.input);
    this.dlg = new Dialog(ui);
    this.dlg.onStep = () => this.sfx.talk();
    this.fade = document.createElement('div'); this.fade.className = 'fade'; ui.appendChild(this.fade);
    this.zoneName = document.createElement('div'); this.zoneName.className = 'zone-name'; ui.appendChild(this.zoneName);
    this.hud.onMenu = (open) => {
      if (!open) {
        disposeDex3d();
        if (this.started) {
          this.scene.cinematicCam = null;
          this.persist();
        }
      }
    };
    this.hud.onMenuButton = () => { if (this.busy === 0 && this.started) openMainMenu(this); };
    this.hud.onMapButton = () => { if (this.busy === 0 && this.started) openMainMenu(this, 'map'); };
    this.hud.onRideButton = () => { if (this.busy === 0 && this.started) this.handleRideToggle(); };
    this.hud.onRideCycleButton = () => { if (this.busy === 0 && this.started) this.handleRideCycle(); };
    this.hud.onQuickHealButton = () => { if (this.busy === 0 && this.started) this.handleQuickHeal(); };
    this.hud.onBallCycleButton = () => { if (this.busy === 0 && this.started) this.handleBallCycle(); };
    this.hud.onCrouchButton = () => { if (this.busy === 0 && this.started) this.handleCrouch(); };
    this.hud.onTacticButton = () => { if (this.busy === 0 && this.started) this.handleTacticCycle(); };
    this.hud.onPhotoButton = () => { if (this.busy === 0 && this.started) this.openPhoto(); };
    this.hud.onPickBall = (itemId) => {
      if ((this.save.items[itemId] ?? 0) > 0 && ITEMS[itemId]) {
        this.save.ball = itemId;
        this.syncBalls();
        this.sfx.select();
        this.hud.say(`${ITEMS[itemId].name} に 切り替えた`, 1.2, true);
      }
    };
    this.hud.onPickHeal = (itemId) => this.useSpecificHeal(itemId);
    this.loadOptions();
    this.buildWorld(this.save.zone, this.save.x >= 0 ? { x: this.save.x, z: this.save.z } : null);
    this.scene.env.tod = this.save.tod;
    window.addEventListener('resize', () => this.scene.resize());
    document.addEventListener('visibilitychange', () => { this.last = 0; if (document.hidden && this.started) this.persist(); });
    requestAnimationFrame((t) => this.loop(t));
  }

  /** セーブが あるか（タイトルで「つづきから」を 出す） */
  static hasSave(): boolean { return loadSave() !== null; }

  /** タイトル画面から セーブスロットを 切り替える */
  selectSlot(slot: number): void {
    setActiveSlot(slot);
    if (this.ephemeral || this.started) return;
    const stored = loadSave(slot);
    this.save = stored ?? newSave('ponha', STARTER_LEVEL, 'town', ZONES.town.start.x, ZONES.town.start.z);
    this.buildWorld(this.save.zone, this.save.x >= 0 ? { x: this.save.x, z: this.save.z } : null);
    this.scene.env.tod = this.save.tod;
    void this.loadZoneModels(false);
  }

  /** IndexedDB 復元後や開始前に最新のアクティブスロットのセーブを再読み込み */
  reloadActiveSave(): void {
    if (this.ephemeral || this.started) return;
    const stored = loadSave();
    if (!stored) return;
    this.save = stored;
    if (this.save.rogueRun) {
      this.rogueRun = {
        active: this.save.rogueRun.active,
        floor: this.save.rogueRun.floor,
        seed: this.save.rogueRun.seed,
        relics: [...this.save.rogueRun.relics],
        pendingChoices: [...this.save.rogueRun.pendingChoices],
      };
    }
    this.buildWorld(this.save.zone, this.save.x >= 0 ? { x: this.save.x, z: this.save.z } : null);
    this.scene.env.tod = this.save.tod;
  }

  /** タイトル BGM を 初回操作後に 再生する */
  playTitleBgm(): void {
    if (this.started) return;
    this.bgm.attach(this.sfx.context());
    this.bgm.setVolume(this.bgmVol);
    this.bgm.play('title');
  }

  // ── モデルの 読みこみ ──

  /** はじめの 読みこみ：一覧、小物・建物・3D VFX、いまの ゾーンに 出る 人と モンスター */
  async boot(): Promise<void> {
    this.manifest = await loadManifest();
    const batch = async <T>(list: T[], size: number, fn: (item: T) => Promise<void>): Promise<void> => {
      for (let i = 0; i < list.length; i += size) await Promise.all(list.slice(i, i + size).map(fn));
    };
    const props = this.manifest.filter((m) => m.kind === 'prop' || m.kind === 'building');
    await batch(props, 8, async (m) => {
      try { this.geos[m.id] = await loadPropGeometry(m.path); } catch (e) { console.warn(`小物を 読めなかった: ${m.path}`, e); }
    });
    this.scene.setProps(this.geos);
    await this.loadZoneModels(true);
    // 3D VFX は バックグラウンドで 6 件ずつ 読みこみ、初回表示を ブロックしない
    const fxs = this.manifest.filter((m) => m.kind === 'fx');
    void batch(fxs, 6, async (m) => {
      try {
        const root = await loadFxModel(m.path, m.id === 'fx_capture_capsule');
        this.scene.vfx.registerModel(m.id, root);
        if (m.id === 'fx_capture_capsule') this.scene.upgradeBalls();
      } catch (e) { console.warn(`FXを 読めなかった: ${m.path}`, e); }
    });
  }

  private ensure(id: string): Promise<void> {
    let p = this.loading.get(id);
    if (p) return p;
    const m = this.manifest.find((e) => e.id === id && (e.kind === 'monster' || e.kind === 'character'));
    if (!m) return Promise.resolve();
    p = (async () => {
      try {
        const mdl = await loadModel(m.path);
        ModelView.registerModel(m.id, mdl.root, mdl.height, mdl.hover, mdl.clips);
        if (m.kind === 'monster') this.scene.dropViews(m.id);
        else this.scene.refreshHumans();
      } catch (e) {
        console.warn(`モデルを 読めなかった: ${m.path}`, e);
      }
    })();
    this.loading.set(id, p);
    return p;
  }

  /** いまの ゾーンで 要る モデルを 読む。人と 手持ちの 先頭は 待ち、ほかは 近い 順に 読みながら 進める */
  private async loadZoneModels(wait: boolean): Promise<void> {
    const w = this.world;
    const humans = new Set<string>(['chr_player']);
    for (const p of this.zone.people) humans.add(p.model);
    const first: string[] = [];
    const lead = w.playerActive();
    if (lead) first.push(lead.species.id);
    const pending = [...humans, ...first].map((id) => this.ensure(id));
    if (wait) await Promise.all(pending);
    // のこり：手持ち → いま 主人公に 近い 順。1 つずつ 読む（いちどに 読むと、描画が 止まる）
    const zone = this.zone;
    void (async () => {
      for (;;) {
        if (this.zone !== zone || this.world !== w) return;
        const tr = w.trainer;
        let next = '', best = Infinity;
        for (const a of w.actors) {
          const id = a.species.id;
          if (this.loading.has(id)) continue;
          const d = a.side === 0 ? -1 : tr ? (a.x - tr.x) * (a.x - tr.x) + (a.z - tr.z) * (a.z - tr.z) : 0;
          if (d < best) { best = d; next = id; }
        }
        if (!next) return;
        await this.ensure(next);
      }
    })();
  }

  // ── セーブ ──

  private loadOptions(): void {
    let s: Partial<Saved> = {};
    try { s = JSON.parse(localStorage.getItem(OPT_KEY) ?? '{}') as Partial<Saved>; } catch { /* こわれていたら 既定に もどす */ }
    const o = this.scene.opts;
    o.quality = s.quality ?? 'auto';
    o.grass = s.grass === 0 || s.grass === 1 || s.grass === 2 ? s.grass : 1;
    o.shadows = s.shadows ?? true;
    o.camAssist = s.camAssist ?? true;
    o.battleCam = s.battleCam === 'standard' ? 'standard' : 'close';
    o.exploreZoom = s.exploreZoom === 'near' || s.exploreZoom === 'far' ? s.exploreZoom : 'normal';
    o.camSens = typeof s.camSens === 'number' && s.camSens >= 0.4 && s.camSens <= 2 ? s.camSens : 1;
    o.invertY = s.invertY ?? false;
    this.hud.opts.hudScale = typeof s.hudScale === 'number' && s.hudScale >= 0.7 && s.hudScale <= 1.4 ? s.hudScale : 1;
    this.hud.opts.preset = s.hudPreset === 'compact' || s.hudPreset === 'minimal' ? s.hudPreset : 'standard';
    this.hud.opts.minimapRotate = !!s.minimapRotate;
    this.hud.opts.colorblind = !!s.colorblind;
    this.input.stickMode = s.stickMode === 'fixed' ? 'fixed' : 'floating';
    this.hapticsOn = s.haptics ?? true;
    this.hud.opts.perf = s.perf ?? false;
    this.hud.opts.swapHint = s.swapHint ?? true;
    this.bgmVol = typeof s.bgmVol === 'number' ? Math.max(0, Math.min(1, s.bgmVol)) : (s.music === false ? 0 : 0.7);
    this.sfxVol = typeof s.sfxVol === 'number' ? Math.max(0, Math.min(1, s.sfxVol)) : (s.sound === false ? 0 : 1);
    this.sfx.setEnabled(this.sfxVol > 0);
    this.sfx.setVolume(this.sfxVol);
    this.bgm.enabled = this.bgmVol > 0;
    this.bgm.setVolume(this.bgmVol);
    this.scene.applyOptions();
    this.hud.layout();
  }

  saveOptions(): void {
    const o = this.scene.opts;
    const s: Saved = {
      quality: o.quality, grass: o.grass, shadows: o.shadows, camAssist: o.camAssist,
      battleCam: o.battleCam,
      exploreZoom: o.exploreZoom ?? 'normal',
      camSens: o.camSens, invertY: o.invertY, hudScale: this.hud.opts.hudScale,
      hudPreset: this.hud.opts.preset ?? 'standard',
      minimapRotate: !!this.hud.opts.minimapRotate,
      colorblind: !!this.hud.opts.colorblind,
      stickMode: this.input.stickMode,
      haptics: this.hapticsOn,
      perf: this.hud.opts.perf, swapHint: this.hud.opts.swapHint,
      sound: this.sfxVol > 0, music: this.bgmVol > 0,
      bgmVol: this.bgmVol, sfxVol: this.sfxVol,
    };
    try { localStorage.setItem(OPT_KEY, JSON.stringify(s)); } catch { /* 保存できなくても 遊べる */ }
  }

  /** ワールドマップのウェイポイントピンを設定・解除する */
  setWaypoint(wp: WaypointSave | null): void {
    this.save.waypoint = wp;
    if (wp && wp.zone === this.zone?.def.id) {
      this.scene.setWaypointBeacon({ x: wp.x, z: wp.z });
    } else {
      this.scene.setWaypointBeacon(null);
    }
    this.persist();
  }

  private bumpStat(key: keyof NonNullable<SaveData['stats']>, delta = 1): void {
    this.save.stats ??= {};
    this.save.stats[key] = (this.save.stats[key] ?? 0) + delta;
  }

  private notifyTutorial(id: TutorialTipDef['id']): void {
    const tip = triggerTutorial(this.save, id);
    if (!tip) return;
    this.sfx.questReady();
    this.hud.say(`💡 ${tip.title}（+${tip.rewardMoney}円）${tip.body}`, 3.8, true);
    this.persist();
  }

  private syncRogueSave(): void {
    this.save.rogueRun = {
      active: this.rogueRun.active,
      floor: this.rogueRun.floor,
      seed: this.rogueRun.seed,
      relics: [...this.rogueRun.relics],
      pendingChoices: [...this.rogueRun.pendingChoices],
    };
  }

  /** 計算の いまの 状態を、セーブの 形に 写す */
  private sync(): void {
    const w = this.world, s = this.save;
    s.party = w.exportParty();
    if (w.boxed.length) s.box.push(...w.boxed.splice(0));
    if (w.trainer) { s.x = w.trainer.x; s.z = w.trainer.z; }
    s.zone = this.zone.def.id;
    s.tod = this.scene.env.tod;
    s.items[s.ball] = w.ballCount;
  }

  /** いまの 状態を 残す */
  persist(): void {
    this.sync();
    if (!this.ephemeral && this.started) storeSave(this.save);
    if (this.started) {
      const claim = totalClaimableCount(this.save);
      if (this.prevClaimable >= 0 && claim > this.prevClaimable) {
        this.sfx.questReady();
        this.hud.say('🏆 クエスト達成！ メニューから報酬を受け取ろう！', 2.8, false);
      }
      this.prevClaimable = claim;
    }
  }

  badges(): number { return BADGE_DEFS.filter((b) => !!this.save.flags[b.flag]).length; }

  badgeList(): { flag: string; name: string; icon: string; got: boolean }[] {
    return BADGE_DEFS.map((b) => ({ ...b, got: !!this.save.flags[b.flag] }));
  }

  objective(): string {
    const f = this.save.flags;
    const dex = this.save.dex;
    const got = Object.values(dex).filter((v) => v >= 2).length;
    const total = Object.keys(SPECIES).length;
    if (this.zone.def.id === 'town' && !f.visited_field) return '東の門から「ワカクサの はら」へ 冒険に出よう';
    if (!f.badge_wakaba) return 'ワカクサのはらで仲間を増やし「わかばの あかし」を目指そう';
    if (!f.story_ev_ch2_harbor && !f.badge_hyousetsu) return 'シオカゼのみなと・海洞を探索し、雪山へ進もう';
    if (!f.badge_hyousetsu) return 'ギンセツの とうげで フブキに挑み「ひょうせつの あかし」を得よう';
    if (!f.badge_kokuen) return 'エンザンと ゆのさとで クロガネを退け「こくえんの あかし」を得よう';
    if (!f.game_cleared) return 'テンキュウの せいどうへ上り、決戦の覇者 ホムラに挑もう！';
    if (!f.npc_ruins_kurogane_rematch) return 'ミハテの秘境（渓谷→霧海→星晶遺跡）を巡り、本気のクロガネと決着をつけよう';
    if (!f.npc_sky_spire_master) return 'てんくうの そらとう の頂上へ！ 天空塔主 アマツに挑もう';
    if (!f.colosseum_clear) return 'テンキュウの せいどうで ホムラの「コロシアム 5連戦」を完全制覇しよう';
    const legendsAll = ['unryu', 'amakakeru', 'kagamimori', 'tsuchinomiya', 'kurageno', 'kakehashi', 'wadatsumi', 'amanoseki', 'hoshiyomi', 'hoshiryu'];
    const legendsGot = legendsAll.filter((id) => (dex[id] ?? 0) >= 2).length;
    if (legendsGot < 7) return `各地の伝説モンスターを仲間にしよう（現在 ${legendsGot}/7 体）`;
    return `全制覇達成！ 全 ${total} 種ずかんコンプリートを目指そう（捕獲 ${got}/${total}）`;
  }

  /** 使う カプセルと 回復薬の 数を 計算・画面へ 伝える */
  syncBalls(): void {
    const s = this.save;
    if (!(s.items[s.ball] > 0)) s.ball = BALLS.find((b) => s.items[b] > 0) ?? 'capsule';
    this.world.ballCount = s.items[s.ball] ?? 0;
    this.world.ballBonus = ITEMS[s.ball].ball ?? 1;
    this.world.stealthBall = !!ITEMS[s.ball].stealthBall;
    this.ctx.balls = this.world.ballCount;
    this.ctx.ballName = ITEMS[s.ball].name;
    this.ctx.heals = HEALS.reduce((sum, id) => sum + (s.items[id] ?? 0), 0);
    this.ctx.wheelBalls = BALLS.filter((id) => (s.items[id] ?? 0) > 0).map((id) => ({ id, label: ITEMS[id].name, count: s.items[id] }));
    const wheelIds = [...HEALS, 'item_bait', 'item_smoke'];
    this.ctx.wheelHeals = wheelIds.filter((id) => (s.items[id] ?? 0) > 0 && ITEMS[id]).map((id) => ({ id, label: ITEMS[id].name, count: s.items[id] }));
    this.ctx.nowSec = s.time;
  }

  // ── ゾーン ──

  private zoneOf(id: string): Zone {
    let z = this.zones.get(id);
    if (!z) { z = buildZone(ZONES[id] ?? ZONES.town); this.zones.set(id, z); }
    return z;
  }

  /** ゾーンと 計算を 作りなおす（at が なければ、その ゾーンの 始まりの 場所） */
  private buildWorld(id: string, at: { x: number; z: number } | null): void {
    this.cancelRace();
    const zone = this.zoneOf(id), s = this.save, zid = zone.def.id;
    s.flags[`visited_${zid}`] = 1;
    const outbreakHere = outbreakHerdsForZone(s, zid);
    const nocturnalHere = nocturnalHerdsForZone(zid, this.scene.env.night);
    const hasOutbreak = outbreakHere.length > 0;
    const field: FieldConfig = {
      ...zone.field,
      start: at ? { x: at.x, z: at.z } : zone.field.start,
      // 捕まえた ヌシは、もう 現れない（倒した だけなら、また 現れる）＋ 異変時は 大量発生の 群れを 注入 ＋ 夜間は希少夜行性
      wild: [
        ...zone.field.wild.filter((w) => !(w.boss && s.flags[`caught_${zid}_${w.species}`])),
        ...outbreakHere,
        ...nocturnalHere,
      ],
      npcs: zone.field.npcs.map((n) => ({ ...n, defeated: !!s.flags[`npc_${zid}_${n.key}`] })),
    };
    this.zone = zone;
    if (s.waypoint && s.waypoint.zone === zid) {
      this.scene.setWaypointBeacon({ x: s.waypoint.x, z: s.waypoint.z });
    } else {
      this.scene.setWaypointBeacon(null);
    }
    this.world = new World({
      seed: this.seed + this.visits++ * 7919,
      ground: zone.ground,
      player: s.party,
      playerCtrl: 'player',
      field,
      weather: zone.def.weather,
      shinyCharm: (s.items.shiny_charm ?? 0) > 0 || hasOutbreak,
      nightFrac: this.scene.env.night,
      relics: undefined,
    });
    const keepIds = new Set<string>(['chr_player']);
    for (const p of zone.people) keepIds.add(p.model);
    for (const m of s.party) keepIds.add(m.species);
    for (const r of s.ranch ?? []) keepIds.add(r);
    for (const a of this.world.actors) keepIds.add(a.species.id);
    for (const evicted of ModelView.evictUnused(keepIds, 48)) {
      this.loading.delete(evicted);
    }
    this.syncBalls();
    this.prev = new Float32Array((this.world.actors.length + 8) * 2);
    this.targetId = -1;
    this.talkTo = null;
    this.nearTreasure = null;
    this.nearGather = null;
    this.nearSpring = null;
    this.nearSwitch = null;
    this.nearGimmick = null;
    this.nearCamp = false;
    this.nearWarp = false;
    this.padFlight = null;
    this.padCd = 0;
    this.thermalCd = 0;
    this.colosseumRound = -1;
    this.colosseumNpcId = -1;
    this.activeRogueNpcId = -1;
    this.activeArenaNpcId = -1;
    this.activeArenaTeamIdx = -1;
    this.activeArenaIsReplay = false;
    this.spectateMode = false;
    this.capture();
    this.scene.setZone(zone, this.world);
    this.sfx.setAmbience(zone.def.biome ?? 'meadow');
    this.scene.syncGathers(s.flags, s.time, GATHER_RESPAWN_SEC);
    this.scene.syncGates(s.flags);
    this.scene.syncGimmicks(s.flags);
    if (zone.ranchCenter) this.scene.syncRanch(s.ranch ?? []);
    if (s.outbreak && s.outbreak.zone === zid && s.outbreak.expiresAt > s.time) {
      const obDef = outbreakByKind(s.outbreak.kind);
      this.scene.setOutbreakBeacon(obDef ? { x: obDef.x, z: obDef.z, color: obDef.color } : null);
    } else {
      this.scene.setOutbreakBeacon(null);
    }
  }

  /** 指定種族の 3D モデルを 先読みする（メニューの ライド選択などから 呼ぶ） */
  ensureSpecies(id: string): Promise<void> { return this.ensure(id); }

  private handleRideToggle(): void {
    const w = this.world;
    if (w.mode !== 'explore') return;
    if (w.rideSpecies) {
      if (!w.dismountRide(false)) {
        this.sfx.deny();
        this.hud.say('安全な 地面（陸地）に 降りてから 下車しよう！', 1.6, true);
        return;
      }
      this.sfx.rideMount(false);
      this.hud.say('ライドから 降りた', 1.2, true);
      return;
    }
    const list = w.rideableSpecies();
    if (list.length === 0) {
      this.sfx.deny();
      this.hud.say('乗れる モンスターが 手持ちに いない（カノコ・ツムジドリ・ナミハシ等を 仲間にしてみよう！）', 2.4, true);
      return;
    }
    if (w.mountRide(list[0].id)) {
      const sp = list[0];
      this.sfx.rideMount(true);
      void this.ensure(sp.id);
      this.hud.say(`${sp.name}に 乗った！（${sp.ride!.feel}）`, 2.0, true);
    }
  }

  private handleRideCycle(): void {
    const w = this.world;
    if (w.mode !== 'explore') return;
    const next = w.cycleRide();
    if (!next) { this.sfx.deny(); return; }
    this.sfx.rideMount(true);
    void this.ensure(next.id);
    this.hud.say(`${next.name}に 乗り換えた！（${next.ride!.feel}）`, 2.0, true);
  }

  private handleQuickHeal(): void {
    const s = this.save, w = this.world;
    const act = w.playerActive();
    if (!act || act.fainted || act.hp >= act.maxHp) { this.sfx.deny(); return; }
    const idx = w.playerSide().party.indexOf(act.id);
    if (idx < 0) return;
    // HP 残量に応じて最適な回復薬を自動選択
    const missing = 1 - act.hp / act.maxHp;
    const order = missing > 0.65 ? ['elixir', 'good_potion', 'potion'] : ['potion', 'good_potion', 'elixir'];
    const id = order.find((k) => (s.items[k] ?? 0) > 0);
    if (!id) { this.sfx.deny(); this.hud.say('回復薬が ない！', 1.2, true); return; }
    const it = ITEMS[id];
    if (!w.useHeal(idx, it.heal ?? 0.4, false)) { this.sfx.deny(); return; }
    s.items[id]--;
    this.sfx.rest();
    this.syncBalls();
    this.persist();
    this.hud.say(`${it.name}で ${act.species.name}を 回復した！`, 1.4, true);
  }

  private handleBallCycle(): void {
    const s = this.save;
    const owned = BALLS.filter((b) => (s.items[b] ?? 0) > 0);
    if (owned.length === 0) { this.sfx.deny(); this.hud.say('カプセルを 持っていない', 1.2, true); return; }
    const cur = owned.indexOf(s.ball);
    s.ball = owned[(cur + 1) % owned.length];
    this.syncBalls();
    this.sfx.select();
    this.hud.say(`${ITEMS[s.ball].name}（×${s.items[s.ball]}）に 切り替えた`, 1.4, true);
  }

  private handleCrouch(): void {
    const w = this.world;
    if (w.mode !== 'explore' || w.rideSpecies) { this.sfx.deny(); return; }
    const on = w.toggleCrouch();
    this.sfx.select();
    this.hud.say(on ? '👁 しのび足モード（気配を消して背後捕獲を狙おう！）' : 'しのび足を 解除した', 1.4, true);
  }

  private handleTacticCycle(): void {
    const t = this.world.cycleTactic();
    this.sfx.select();
    const msg = t === 'aggressive' ? '作戦：ガンガンいこうぜ！（火力重視）' : t === 'defensive' ? '作戦：いのちだいじに！（回避・守り重視）' : '作戦：技を温存（通常攻撃主体）';
    this.hud.say(msg, 1.4, true);
  }

  private async startColosseumRound(roundIdx: number): Promise<void> {
    const rd = COLOSSEUM_ROUNDS[roundIdx];
    if (!rd) return;
    this.colosseumRound = roundIdx;
    for (const m of rd.party) void this.ensure(m.species);
    this.hud.say(`コロシアム ${rd.name}（${roundIdx + 1}/${COLOSSEUM_ROUNDS.length}）！`, 2.4, true);
    this.colosseumNpcId = this.world.challengeCustom(rd.name, rd.party, rd.aiLevel);
    this.sfx.engage();
    this.bgmT = 0;
  }

  private async transition(text: string, fn: () => void | Promise<void>): Promise<void> {
    this.busy++;
    this.hud.setHidden(true);
    this.fade.textContent = text;
    this.fade.classList.add('on');
    await new Promise((r) => setTimeout(r, 330));
    try { await fn(); } finally {
      this.fade.classList.remove('on');
      this.hud.setHidden(false);
      this.busy--;
      this.last = 0; this.acc = 0;
    }
  }

  private announceZone(): void {
    this.zoneName.textContent = this.zone.def.name;
    this.zoneName.classList.add('show');
    this.zoneNameT = 3.2;
    const ch = CHAPTERS.find((c) => c.zones.includes(this.zone.def.id));
    if (ch && !this.save.flags[`ch_${ch.id}`]) {
      this.save.flags[`ch_${ch.id}`] = 1;
      showChapterBanner(ch);
    }
    if (!this.ephemeral) {
      const ev = STORY_EVENTS.find((e) => e.zone === this.zone.def.id && e.id !== 'ev_prologue' && !this.save.flags[`story_${e.id}`]);
      if (ev) void this.script(() => playStoryEvent(this, ev));
    }
  }

  private cancelRace(): void {
    if (!this.activeRace) return;
    this.activeRace = null;
    this.scene.clearRaceRings();
    hideRaceHud();
  }

  /** ライドミニゲーム（3D リングくぐり）を 開始する */
  launchRace(courseId: string): void {
    const course = RACE_COURSES.find((c) => c.id === courseId);
    if (!course || this.busy > 0) return;
    const beginHere = (): void => {
      this.cancelRace();
      this.activeRace = startRaceCourse(this, course);
    };
    if (this.zone.def.id === course.zone) {
      beginHere();
      return;
    }
    const def = ZONES[course.zone];
    if (!def) return;
    this.sfx.swap();
    void this.transition(`${course.name}へ`, async () => {
      this.sync();
      this.buildWorld(course.zone, { x: course.startX, z: course.startZ });
      await this.loadZoneModels(true);
      this.persist();
      this.announceZone();
      this.pickBgm(true);
      beginHere();
    });
  }

  private travel(e: ExitDef): void {
    void this.transition(`${e.label}`, async () => {
      this.sync();
      this.buildWorld(e.to, { x: e.tx, z: e.tz });
      await this.loadZoneModels(true);
      this.persist();
      this.announceZone();
      this.pickBgm(true);
    });
  }

  /** ワールドマップまたは ワープストーンから ゾーンへ ひとっ飛び */
  fastTravel(zoneId: string): void {
    const def = ZONES[zoneId];
    if (!def || this.busy > 0) return;
    const z = this.zoneOf(zoneId);
    const dst = z.warpStone ?? z.field.camp ?? z.field.start!;
    const land = { x: dst.x, z: dst.z + 3.8 };
    z.ground.pushOut(land, 1.2);
    this.sfx.swap();
    void this.transition(`${def.name}へ ワープ`, async () => {
      this.sync();
      this.buildWorld(zoneId, land);
      await this.loadZoneModels(true);
      this.persist();
      this.announceZone();
      this.pickBgm(true);
    });
  }

  /** メニュー（異変レーダーなど）から呼ぶワープ */
  warpTo(zoneId: string): void {
    this.fastTravel(zoneId);
  }

  /** 長押しホイールで選択された回復薬・補助アイテムを使用 */
  private useSpecificHeal(itemId: string): void {
    const s = this.save, w = this.world;
    const it = ITEMS[itemId];
    if (!it || (s.items[itemId] ?? 0) <= 0) { this.sfx.deny(); return; }
    if (it.utility === 'bait') {
      const tr = w.trainer;
      let tid = this.targetId;
      if (tid < 0 || !w.actors[tid] || !w.alive(w.actors[tid]) || w.actors[tid].side === 0) {
        let bestD = 18 * 18;
        tid = -1;
        if (tr) {
          for (const a of w.actors) {
            if (!w.alive(a) || a.side === 0 || w.sides[a.side]?.mode !== 'herd') continue;
            const d = (a.x - tr.x) * (a.x - tr.x) + (a.z - tr.z) * (a.z - tr.z);
            if (d < bestD) { bestD = d; tid = a.id; }
          }
        }
      }
      const ok = tid >= 0 && w.applyBait(tid);
      if (!ok) { this.sfx.deny(); this.hud.say('近くに 野生の モンスターが いない！', 1.5, true); return; }
      s.items[itemId]--;
      this.sfx.select();
      this.syncBalls();
      this.persist();
      this.hud.say('おびきエサで 野生の 警戒を 解き、体勢を 削った！', 1.8, true);
      return;
    }
    if (it.utility === 'smoke') {
      const ok = w.applySmoke();
      if (!ok) { this.sfx.deny(); this.hud.say('今は けむりだまを 使えない（ヌシ戦・トレーナー戦は不可）', 1.8, true); return; }
      s.items[itemId]--;
      this.sfx.dodge(true);
      this.syncBalls();
      this.persist();
      this.hud.say('けむりだま！ 安全に 離脱した！', 1.6, true);
      return;
    }
    const act = w.playerActive();
    if (!act) { this.sfx.deny(); return; }
    const targetIdx = it.revive
      ? w.playerSide().party.findIndex((id) => w.actors[id]?.fainted)
      : w.playerSide().party.indexOf(act.id);
    if (targetIdx < 0 || !w.useHeal(targetIdx, it.heal ?? 0.4, !!it.revive)) {
      this.sfx.deny();
      this.hud.say(it.revive ? '倒れた 仲間が いない' : 'これ以上 回復できない', 1.3, true);
      return;
    }
    s.items[itemId]--;
    this.sfx.rest();
    this.syncBalls();
    this.persist();
    this.hud.say(`${it.name}を 使った！`, 1.4, true);
  }

  /** ローグライク／アリーナ終了時に過密状態を戻す */
  private restoreOverworldBattleState(): void {
    this.world.relics.clear();
    this.world.weather = this.zone.def.weather;
  }

  /** 星晶ローグライク遺跡ハブを開く */
  openRogue(): void {
    const alreadyOpen = !!document.getElementById('rogue-modal');
    if (!alreadyOpen) this.busy++;
    let closed = false;
    const decBusy = (): void => {
      if (closed) return;
      closed = true;
      this.busy = Math.max(0, this.busy - 1);
      this.last = 0; this.acc = 0;
    };
    openRogueHub({
      bestFloor: this.save.rogueBestFloor ?? 0,
      run: this.rogueRun,
      onClose: decBusy,
      onStartFloor: (floor, kind?: RogueNodeKind) => {
        if (kind === 'camp') {
          this.world.healParty();
          this.rogueRun.floor = floor.floor + 1;
          this.syncRogueSave();
          this.sfx.rest();
          this.hud.say('🏕 星灯のキャンプ：手持ち全員を 全回復した！', 2.4, true);
          this.persist();
          decBusy();
          this.openRogue();
          return;
        }
        if (kind === 'merchant') {
          if (this.save.money < 600) {
            this.sfx.deny();
            this.hud.say('お金が 足りない（600円 必要）', 1.8, true);
            decBusy();
            this.openRogue();
            return;
          }
          this.save.money -= 600;
          this.rogueRun.floor = floor.floor + 1;
          this.rogueRun.pendingChoices = pickRelicChoices(this.rogueRun.relics, this.rogueRun.seed + floor.floor * 53);
          this.syncRogueSave();
          this.sfx.select();
          this.hud.say('🪙 旅の星晶商人：レリックを 1 つ選ぼう！', 2.2, true);
          this.persist();
          decBusy();
          this.openRogue();
          return;
        }
        decBusy();
        this.activeRogueFloor = floor;
        this.world.relics = new Set(this.rogueRun.relics);
        this.world.weather = floor.weather;
        this.world.healParty();
        for (const m of floor.enemyParty) void this.ensure(m.species);
        this.hud.say(`${floor.label} 開始！`, 2.2, true);
        this.activeRogueNpcId = this.world.challengeCustom(floor.label, floor.enemyParty, floor.aiLevel);
        this.sfx.engage();
        this.bgmT = 0;
      },
      onPickRelic: (relicId) => {
        if (!this.rogueRun.relics.includes(relicId)) this.rogueRun.relics.push(relicId);
        this.rogueRun.pendingChoices = [];
        this.syncRogueSave();
        this.persist();
        this.sfx.select();
        this.hud.say('レリックを 獲得した！', 1.5, true);
        decBusy();
        this.openRogue();
      },
      onReset: () => {
        this.rogueRun = createRogueRun((this.seed + Math.floor(this.save.time * 13)) | 0);
        this.activeRogueFloor = null;
        this.restoreOverworldBattleState();
        this.syncRogueSave();
        this.persist();
        this.sfx.select();
        decBusy();
        this.openRogue();
      },
    });
  }

  /** AI アリーナ＆リプレイハブを開く */
  openArena(): void {
    const alreadyOpen = !!document.getElementById('arena-modal');
    if (!alreadyOpen) this.busy++;
    let closed = false;
    const decBusy = (): void => {
      if (closed) return;
      closed = true;
      this.busy = Math.max(0, this.busy - 1);
      this.last = 0; this.acc = 0;
    };
    const startLiveBattle = (label: string, foeParty: PartyMember[], aiLevel: number, teamIdx: number, speed: 1 | 2, spectate = true, isReplay = false): void => {
      decBusy();
      this.world.healParty();
      for (const m of foeParty) void this.ensure(m.species);
      this.spectateMode = spectate;
      this.spectateSpeed = speed;
      this.activeArenaTeamIdx = teamIdx;
      this.activeArenaIsReplay = isReplay;
      this.hud.say(spectate ? `AI 観戦：${label}（${speed}×）` : `アリーナ対戦：${label}`, 2.2, true);
      this.activeArenaNpcId = this.world.challengeCustom(label, foeParty, aiLevel);
      this.sfx.engage();
      this.bgmT = 0;
    };
    openArenaHub({
      save: this.save,
      onClose: decBusy,
      onInstant: (teamIdx): ReplayRecord => {
        const seed = (this.seed + Math.floor(this.save.time * 31) + teamIdx * 97) | 0;
        const rec = runInstantArenaMatch(this.save.party, teamIdx, seed);
        recordBattleReplay(this.save, rec);
        const cur = this.save.arenaRating ?? 1000;
        const streak = this.save.arenaStreak ?? 0;
        if (rec.winner === 0) {
          this.save.arenaRating = cur + 24;
          this.save.arenaStreak = streak + 1;
          this.bumpStat('arenaWins');
          this.sfx.win();
        } else {
          this.save.arenaRating = Math.max(800, cur - 14);
          this.save.arenaStreak = 0;
          this.sfx.deny();
        }
        this.persist();
        return rec;
      },
      onPlay: (teamIdx) => {
        const team = ARENA_TEAMS[teamIdx];
        if (!team) return;
        if (team.weather) this.world.weather = team.weather;
        startLiveBattle(team.name, team.party, team.aiLevel, teamIdx, 1, false, false);
      },
      onChallengeCode: (party) => {
        startLiveBattle('共有コード編成', party, 2, -1, 1, false, false);
      },
      onSpectate: (teamIdx, speed) => {
        const team = ARENA_TEAMS[teamIdx];
        if (!team) return;
        if (team.weather) this.world.weather = team.weather;
        startLiveBattle(team.name, team.party, team.aiLevel, teamIdx, speed, true, false);
      },
      onReplay: (rec) => {
        const validWeather = rec.weather === 'sunny' || rec.weather === 'rain' || rec.weather === 'snow'
          || rec.weather === 'sandstorm' || rec.weather === 'wind' || rec.weather === 'fog' ? rec.weather : undefined;
        if (validWeather) this.world.weather = validWeather;
        startLiveBattle(rec.label, rec.foe, rec.aiLevels[1], -1, 1, true, true);
      },
    });
  }

  /** 星晶牧場を開く */
  openRanch(): void {
    const alreadyOpen = !!document.getElementById('ranch-modal');
    if (!alreadyOpen) this.busy++;
    openRanchMenu({
      save: this.save,
      onClose: () => {
        this.busy = Math.max(0, this.busy - 1);
        this.last = 0; this.acc = 0;
      },
      onChange: () => {
        if (this.zone.ranchCenter) this.scene.syncRanch(this.save.ranch ?? []);
        for (const sid of this.save.ranch ?? []) void this.ensure(sid);
        this.persist();
      },
      onCollect: () => {
        this.bumpStat('ranchCollects');
      },
      onNotify: (msg) => {
        this.sfx.rest();
        this.hud.say(msg, 2.2, true);
        this.persist();
      },
    });
  }

  /** フォトアルバムを開く */
  openAlbum(): void {
    const alreadyOpen = !!document.getElementById('album-modal');
    if (!alreadyOpen) this.busy++;
    void openPhotoAlbum({
      save: this.save,
      onChange: () => { this.persist(); },
      onClose: () => {
        this.busy = Math.max(0, this.busy - 1);
        this.last = 0; this.acc = 0;
      },
    });
  }

  /** 3D フォトモードを起動する */
  openPhoto(): void {
    const lead = this.world.playerActive();
    const sid = lead?.species.id ?? this.save.party[0]?.species ?? 'ponha';
    this.busy++;
    this.hud.setHidden(true);
    openPhotoMode({
      canvas: this.scene.renderer.domElement,
      speciesId: sid,
      initialYaw: this.scene.yaw,
      initialPitch: this.scene.pitch,
      onCamera: (cam) => { this.scene.photoCam = cam; },
      onPose: (pose) => {
        if (!lead?.onField) return;
        const clip = pose === 'happy' ? 'happy' : pose === 'roar' ? 'roar' : pose === 'victory' ? 'victory' : 'idle';
        this.scene.triggerMonsterClip(lead.id, clip, 1.4);
      },
      onShutter: () => { this.sfx.shutter(); },
      captureFrame: (filterCss) => {
        this.scene.render(this.world, this.prev, 1, 0, this.targetId);
        const cv = this.scene.renderer.domElement;
        if (!filterCss || filterCss === 'none') return cv.toDataURL('image/jpeg', 0.82);
        const off = document.createElement('canvas');
        off.width = cv.width;
        off.height = cv.height;
        const g2 = off.getContext('2d');
        if (!g2) return cv.toDataURL('image/jpeg', 0.82);
        g2.filter = filterCss;
        g2.drawImage(cv, 0, 0);
        return off.toDataURL('image/jpeg', 0.82);
      },
      onSaved: () => {
        this.bumpStat('photosTaken');
        this.persist();
        this.hud.say('📸 アルバムに 写真を 保存しました！', 1.8, true);
      },
      onClose: () => {
        this.busy = Math.max(0, this.busy - 1);
        this.hud.setHidden(false);
        this.last = 0; this.acc = 0;
      },
    });
  }

  // ── はじまり ──

  /** つづきから（セーブが なければ、はじめから と 同じ） */
  start(fresh: boolean): void {
    this.sfx.unlock();
    this.sfx.setAmbience(this.zone.def.biome ?? 'meadow');
    this.bgm.attach(this.sfx.context());
    if (this.ephemeral) { this.begin(); return; }
    if (!fresh) {
      this.reloadActiveSave();
      if (loadSave()) { this.begin(); return; }
    }
    openStarter(this, (species) => {
      clearSave();
      this.save = newSave(species, STARTER_LEVEL, 'town', -1, -1);
      void this.transition('', async () => {
        this.buildWorld('town', null);
        this.scene.env.tod = this.save.tod;
        await this.loadZoneModels(true);
        this.begin();
        const prologue = STORY_EVENTS.find((e) => e.id === 'ev_prologue');
        if (prologue) {
          void this.script(async () => {
            await this.dlg.say('ハカセ', [
              `${SPECIES[species].name}を えらんだね。きっと いい 相棒に なる。`,
              '仲間が 増えたら、相手の 攻撃の 直前に 交代して ごらん。相性が よければ「ジャスト交代」で 反撃できる。ジャスト回避からは「カウンター」も 狙えるぞ！',
            ], portraitUrl('chr_professor'));
            await playStoryEvent(this, prologue);
          });
        }
      });
    });
  }

  private begin(): void {
    this.started = true;
    this.paused = false;
    this.scene.cinematicCam = null;
    this.last = 0;
    this.persist();
    this.announceZone();
    this.pickBgm(true);
  }

  /** 計算を 止めて 進める 場面（会話など）を 1 つ 走らせる */
  async script(fn: () => Promise<void>): Promise<void> {
    this.busy++;
    this.hud.setHidden(true);
    try { await fn(); } finally {
      this.busy--;
      if (this.busy === 0) this.hud.setHidden(false);
      this.last = 0; this.acc = 0;
      this.lastButtons = this.input.buttons;
    }
  }

  // ── 人と 話す ──

  private face(p: Person): string | undefined { return FACES.has(p.model) && !p.tint ? portraitUrl(p.model) : undefined; }

  private talk(p: Person): void {
    const s = this.save, w = this.world, dlg = this.dlg, zid = this.zone.def.id;
    const pic = this.face(p);
    if (this.talkIdx >= 0) this.scene.triggerNpcClip(this.talkIdx, 'talk', 1.4);
    void this.script(async () => {
      switch (p.role) {
        case 'heal': {
          const lines = s.flags.npc_sky_spire_master
            ? ['おお、天空の 頂点まで 制覇されたのですね！ おつかれさま、いつでも 休んで いってくださいね。']
            : s.flags.game_cleared
              ? ['殿堂入り おめでとうございます！ 今日も みんなを 元気に しますね。']
              : p.lines ?? ['おつかれさま。モンスターを 休ませて いきますか？'];
          await dlg.say(p.name, lines, pic);
          w.healParty();
          this.sfx.rest();
          if (w.trainer) this.scene.vfx.onHeal(w.trainer.x, this.zone.heightAt(w.trainer.x, w.trainer.z), w.trainer.z);
          await dlg.say(p.name, ['……はい、みんな すっかり 元気に なりましたよ。'], pic);
          this.persist();
          break;
        }
        case 'shop':
          await dlg.say(p.name, p.lines ?? ['いらっしゃい。なにを 買って いく？'], pic);
          openShop(this);
          break;
        case 'box':
          await dlg.say(p.name, p.lines ?? ['モンスターの 預かり所です。連れて 歩けるのは 6 匹まで。'], pic);
          openBox(this);
          break;
        case 'prof': {
          const seen = Object.keys(s.dex).length, got = Object.values(s.dex).filter((v) => v >= 2).length;
          const total = Object.keys(SPECIES).length;
          await dlg.say(p.name, [`ずかんは、見つけた ${seen} 種類、捕まえた ${got} / ${total} 種類だね。`], pic);
          if (got >= 5 && !s.flags.prof_gift) {
            s.flags.prof_gift = 1;
            s.items.good_capsule = (s.items.good_capsule ?? 0) + 3;
            this.sfx.buy();
            await dlg.say(p.name, ['5 種類も 捕まえたのか。ごほうびに「グッドカプセル」を 3 つ あげよう。'], pic);
            this.syncBalls();
          } else if (got >= 20 && !s.flags.prof_gift2) {
            s.flags.prof_gift2 = 1;
            s.items.ultra_capsule = (s.items.ultra_capsule ?? 0) + 5;
            this.sfx.buy();
            await dlg.say(p.name, ['20 種類とは おどろいた！ ごほうびに「ウルトラカプセル」を 5 つ あげよう！'], pic);
            this.syncBalls();
          } else if (got >= 50 && !s.flags.prof_gift3) {
            s.flags.prof_gift3 = 1;
            s.items.ultra_capsule = (s.items.ultra_capsule ?? 0) + 8;
            s.items.elixir = (s.items.elixir ?? 0) + 4;
            this.sfx.buy();
            await dlg.say(p.name, ['50 種類突破とは 歴史的快挙じゃ！ 「ウルトラカプセル」8 こ と「まんたんのくすり」4 こを 贈ろう！'], pic);
            this.syncBalls();
          } else if (s.flags.npc_sky_spire_master && s.flags.colosseum_clear) {
            await dlg.say(p.name, ['天空螺旋塔も コロシアム 5 連戦も 制覇するとは……きみは この 11 の大地の 真の英雄じゃ！ あとは 294 種コンプリートじゃな！'], pic);
          } else if (s.flags.game_cleared) {
            await dlg.say(p.name, [`殿堂入り おめでとう！ つぎは「${this.objective()}」に 挑んで ごらん！`], pic);
          } else if (this.badges() >= 3) {
            await dlg.say(p.name, ['3 つの あかしを すべて 集めたか！ 「テンキュウの せいどう」で 決戦の覇者 ホムラと 3 体の 伝説に 挑むのじゃ！'], pic);
          } else if (this.badges() > 0) {
            await dlg.say(p.name, [`あかしを ${this.badges()} つ 集めたな！ つぎの 目標は「${this.objective()}」じゃ。`], pic);
          } else {
            await dlg.say(p.name, [
              got < 5 ? `5 種類 捕まえたら、いい 物を あげよう（あと ${5 - got} 種類）。` : 'その 調子だ。',
              'ヌシは 手ごわい。体勢を くずした ときだけ、カプセルに 入るぞ。',
            ], pic);
          }
          this.persist();
          break;
        }
        case 'leader':
        case 'trainer': {
          const n = w.npcs[p.npc];
          if (!n || n.defeated) {
            if (p.key === 'champion_homura') {
              const c = await dlg.choose(p.name, '天穹コロシアム「5 連戦ボスラッシュ」に 挑むか？（戦いの 合間に 全回復するぞ！）', ['5連戦に いどむ！', '殿堂入りを見る', 'やめておく'], pic);
              if (c === 0) {
                w.healParty();
                void this.startColosseumRound(0);
              } else if (c === 1) {
                openEnding(this);
              }
              break;
            }
            if (p.key === 'sky_spire_master') {
              const c = await dlg.choose(p.name, '大地も 海も 大空も 制した 者よ……いつでも 旅の 記録を 眺めよ。', ['殿堂入り・記録を見る', 'とじる'], pic);
              if (c === 0) openEnding(this);
              break;
            }
            await dlg.say(p.name, p.after ?? ['いい 勝負だった。'], pic);
            break;
          }
          await dlg.say(p.name, p.lines ?? ['勝負だ！'], pic);
          if (p.role === 'leader') {
            const c = await dlg.choose(p.name, '試練に いどみますか？（手持ちは 回復されません）', ['いどむ', 'やめておく'], pic);
            if (c !== 0) break;
          }
          const isMajor = p.role === 'leader' || !!p.key?.startsWith('rival_') || !!p.key?.includes('kurogane');
          if (isMajor) {
            const roleLabel = p.key === 'champion_homura' ? 'CHAMPION BATTLE'
              : p.key === 'sky_spire_master' ? 'APEX MASTER TRIAL'
                : p.key?.includes('kurogane') ? 'COMMANDER BATTLE'
                  : p.key?.startsWith('rival_') ? 'RIVAL BATTLE'
                    : 'TRIAL LEADER';
            await playLeaderIntroCutscene(this, { name: p.name, roleLabel, partyCount: w.sides[n.side].party.length, x: p.x, z: p.z }, pic);
          }
          if (w.challenge(p.npc)) this.sfx.engage();
          break;
        }
        default: {
          const lines = s.flags.game_cleared && zid === 'town' && Math.random() < 0.45
            ? ['あっ、殿堂入りした ヒーローだ！ ぼくも いつか 相棒と 大冒険したいな！']
            : (p.lines ?? ['……']);
          await dlg.say(p.name, lines, pic);
        }
      }
      void zid;
    });
  }

  /** 勝負に 勝った あとの 処理（賞金・しるし・あかし・殿堂入り・コロシアム連戦・エピローグ・ローグライク・アリーナ） */
  private onNpcWin(npc: number): void {
    const s = this.save, zid = this.zone.def.id;
    // 星晶ローグライク遺跡の 階層クリア
    if (this.activeRogueFloor && npc === this.activeRogueNpcId) {
      const fl = this.activeRogueFloor;
      this.activeRogueFloor = null;
      this.activeRogueNpcId = -1;
      this.restoreOverworldBattleState();
      const goldMult = this.rogueRun.relics.includes('relic_gold') ? 1.5 : 1;
      const prize = Math.round(fl.rewardGold * goldMult);
      s.money += prize;
      if (fl.floor > (s.rogueBestFloor ?? 0)) s.rogueBestFloor = fl.floor;
      this.rogueRun.floor = fl.floor + 1;
      this.rogueRun.pendingChoices = pickRelicChoices(this.rogueRun.relics, this.rogueRun.seed + fl.floor * 31);
      this.syncRogueSave();
      this.sfx.win();
      if (fl.isBoss) this.sfx.badgeFanfare();
      this.hud.say(`🏆 ${fl.label} 踏破！ 賞金 ${prize}円・レリック3択を獲得！`, 2.8, true);
      this.persist();
      window.setTimeout(() => this.openRogue(), 550);
      return;
    }
    // AI アリーナ観戦・リプレイ終了
    if (npc === this.activeArenaNpcId) {
      const tIdx = this.activeArenaTeamIdx;
      const wasSpectate = this.spectateMode;
      const wasReplay = this.activeArenaIsReplay;
      this.activeArenaNpcId = -1;
      this.activeArenaTeamIdx = -1;
      this.activeArenaIsReplay = false;
      this.spectateMode = false;
      this.restoreOverworldBattleState();
      if (wasReplay) {
        this.sfx.win();
        this.hud.say('リプレイ再生 終了！', 2.0, true);
        return;
      }
      this.bumpStat('arenaWins');
      this.sfx.win();
      if (tIdx >= 0 && ARENA_TEAMS[tIdx]) {
        const team = ARENA_TEAMS[tIdx];
        s.arenaRating = (s.arenaRating ?? 1000) + (wasSpectate ? 18 : 26);
        s.arenaStreak = (s.arenaStreak ?? 0) + 1;
        recordBattleReplay(s, {
          id: `rp_live_${Math.floor(s.time)}_${team.id}`,
          label: `${wasSpectate ? '観戦' : '対戦'} vs ${team.name}`,
          date: new Date().toISOString().slice(0, 10),
          seed: this.seed,
          weather: team.weather,
          player: s.party.slice(0, 3).map((m) => ({ ...m, hpFrac: 1 })),
          foe: team.party.map((m) => ({ ...m, hpFrac: 1 })),
          aiLevels: [2, team.aiLevel],
          winner: 0,
          durationSec: Math.round(this.world.frame / 60),
          hash: this.world.hash(),
        });
      }
      this.hud.say(wasSpectate ? 'AI アリーナ観戦 勝利！' : 'AI アリーナ対戦 勝利！', 2.2, true);
      this.persist();
      return;
    }
    // コロシアム 5 連戦の 進行
    if (this.colosseumRound >= 0 && npc === this.colosseumNpcId) {
      const finished = this.colosseumRound;
      this.sfx.win();
      this.scene.triggerPlayerClip('cheer', 1.1);
      if (finished + 1 < COLOSSEUM_ROUNDS.length) {
        this.world.healParty();
        void this.script(async () => {
          await this.dlg.say('決戦の覇者 ホムラ', [`第 ${finished + 1} 戦 突破！ 手持ちを 全回復したぞ。つぎの 強敵が やって来る！`], portraitUrl('chr_trial_leader'));
          void this.startColosseumRound(finished + 1);
        });
      } else {
        this.colosseumRound = -1;
        this.colosseumNpcId = -1;
        s.flags.colosseum_clear = 1;
        s.money += 10000;
        s.items.ultra_capsule = (s.items.ultra_capsule ?? 0) + 5;
        this.syncBalls();
        this.sfx.badgeFanfare();
        void this.script(async () => {
          await this.dlg.say('決戦の覇者 ホムラ', ['みごとだ……！ コロシアム 5 連戦を 完全制覇したな！\n優勝賞金 10,000円と ウルトラカプセル 5こを 受け取ってくれ！'], portraitUrl('chr_trial_leader'));
          this.persist();
        });
      }
      return;
    }

    const def = this.zone.def.npcs[npc];
    const person = this.zone.people.find((p) => p.npc === npc);
    if (!def) return;
    const firstNpcWin = !s.flags[`npc_${zid}_${def.key ?? npc}`];
    s.flags[`npc_${zid}_${def.key ?? npc}`] = 1;
    const hasCoin = this.party().some((a) => a.heldItem === 'amulet_coin');
    const prize = Math.round(def.prize * (hasCoin ? 1.3 : 1));
    s.money += prize;
    this.sfx.win();
    this.scene.triggerPlayerClip('cheer', 1.1);
    this.hud.say(`${def.name}に 勝った！　賞金 ${prize}円${hasCoin ? '（おまもりこばんボーナス！）' : ''}`, 2.6);
    if (def.role === 'leader' && person) {
      const badgeFlag = def.badge;
      const badgeName = def.badgeName;
      const first = badgeFlag ? !s.flags[badgeFlag] : false;
      const isChamp = def.key === 'champion_homura';
      const isKurogane = def.key === 'boss_kurogane';
      const isKuroganeRematch = def.key === 'kurogane_rematch';
      const isSkyMaster = def.key === 'sky_spire_master';
      const firstClear = isChamp && !s.flags.game_cleared;
      if (badgeFlag) s.flags[badgeFlag] = 1;
      if (isChamp) s.flags.game_cleared = 1;
      void this.script(async () => {
        await this.dlg.say(def.name, def.after ?? ['みごとだ。'], this.face(person));
        if (first && badgeName) {
          this.sfx.badgeFanfare();
          const bDef = BADGE_DEFS.find((b) => b.flag === badgeFlag);
          if (bDef) showBadgeBanner(badgeName, iconUrl(bDef.icon));
          await this.dlg.say('', [`「${badgeName}」を 手に 入れた！\n店に 新しい 品が 並ぶ ように なった。`]);
        }
        if (firstNpcWin && isKurogane) {
          s.items.ultra_capsule = (s.items.ultra_capsule ?? 0) + 3;
          this.syncBalls();
          await this.dlg.say('黒煙の統帥 クロガネ', ['……きみの 絆なら、太古の 星晶石が 目覚めても 恐れずに 立ち向かえる だろう。\nいつか ミハテの 星晶遺跡で、本気の 勝負を しよう。'], portraitUrl('chr_antagonist_boss'));
        }
        if (firstNpcWin && isKuroganeRematch) {
          s.items.life_orb = (s.items.life_orb ?? 0) + 1;
          await this.dlg.say('星晶の統帥 クロガネ', ['……完敗だ。見事な 絆だったな。\nこの「いのちのしずく」を 託そう。天空螺旋塔の 頂上で待つ アマツを 越えてみせろ！'], portraitUrl('chr_antagonist_boss'));
        }
        if (firstNpcWin && isSkyMaster) {
          s.items.elixir = (s.items.elixir ?? 0) + 5;
          this.sfx.badgeFanfare();
          await this.dlg.say('天空塔主 アマツ', ['星晶と 11 の大地の すべてが、今 きみの 絆に 応えている。\n「まんたんのくすり」5 こ を 授けよう。この 世界の 新たな 伝説は、きみが 紡いで いくのだ！'], portraitUrl('chr_trial_leader'));
        }
        this.persist();
        if (firstClear) {
          this.bgm.play('ending');
          openEnding(this);
        } else if (firstNpcWin && isSkyMaster) {
          const c = await this.dlg.choose('', '天空の 頂点制覇を 記念して、旅の 記録を 振り返りますか？', ['殿堂入り・記録を見る', 'このまま探索をつづける']);
          if (c === 0) { this.bgm.play('ending'); openEnding(this); }
        }
      });
    } else this.persist();
  }

  // ── 曲（バイオーム別・昼夜別・強敵別 BGM） ──

  private pickBgm(force = false): void {
    const w = this.world;
    let id = this.zone.def.bgm ?? '';
    // 夜間専用アレンジがあるバイオームは夜に切り替え
    if (this.scene.env.night > 0.55) {
      if (this.zone.def.id === 'field') id = 'mh_plains_night';
      else if (this.zone.def.id === 'mist') id = 'mh_fogsea_night';
    }
    if (this.colosseumRound >= 0) {
      id = 'champion_battle';
    } else if (w.npcBattle >= 0) {
      const def = this.zone.def.npcs[w.npcBattle];
      const key = def?.key ?? '';
      if (key === 'champion_homura' || key === 'sky_spire_master') id = 'champion_battle';
      else if (key.includes('kurogane')) id = 'villain_battle';
      else if (key.startsWith('rival_')) id = 'rival_battle';
      else id = def?.role === 'leader' ? 'leader_battle' : 'trainer_battle';
    } else if (w.mode === 'battle' && w.engagedCount() > 0) {
      id = w.actors.some((a) => a.boss && w.isEngaged(a) && w.alive(a)) ? 'legend_battle' : 'wild_battle';
    }
    if (force || id) this.bgm.play(id);
  }

  // ── 1 ステップ ──

  private capture(): void {
    const w = this.world;
    // 捕まえる・預かり所から 出す と、モンスターが 増える
    if (this.prev.length < (w.actors.length + 1) * 2) this.prev = new Float32Array((w.actors.length + 16) * 2);
    const p = this.prev;
    for (const a of w.actors) { p[a.id * 2] = a.x; p[a.id * 2 + 1] = a.z; }
    if (w.trainer) { const i = w.actors.length * 2; p[i] = w.trainer.x; p[i + 1] = w.trainer.z; }
  }

  private candidates(act: Actor): Actor[] {
    const w = this.world;
    const out: Actor[] = [];
    for (const a of w.actors) {
      if (!w.alive(a) || !w.hostile(act, a)) continue;
      const d = Math.hypot(a.x - act.x, a.z - act.z);
      if (w.isEngaged(a) ? d < 38 : w.manual && d < 16) out.push(a);
    }
    return out.sort((p, q) => Math.hypot(p.x - act.x, p.z - act.z) - Math.hypot(q.x - act.x, q.z - act.z));
  }

  private updateTarget(cycle: boolean): void {
    const w = this.world, act = w.playerActive();
    if (!act || w.mode !== 'battle') { this.targetId = -1; return; }
    const c = this.candidates(act);
    if (this.hud.pickedTarget >= 0) {
      const a = w.actors[this.hud.pickedTarget];
      this.hud.pickedTarget = -1;
      if (a && w.alive(a) && w.hostile(act, a)) { this.targetId = a.id; return; }
    }
    const i = c.findIndex((a) => a.id === this.targetId);
    if (cycle && c.length > 0) {
      const b = this.scene.basis();
      const sorted = [...c].sort((p, q) => {
        const dp = Math.hypot(p.x - act.x, p.z - act.z) || 1;
        const dq = Math.hypot(q.x - act.x, q.z - act.z) || 1;
        const dotP = ((p.x - act.x) * b.fx + (p.z - act.z) * b.fz) / dp;
        const dotQ = ((q.x - act.x) * b.fx + (q.z - act.z) * b.fz) / dq;
        return dotQ - dotP;
      });
      const si = sorted.findIndex((a) => a.id === this.targetId);
      this.targetId = sorted[(si + 1) % sorted.length].id;
      return;
    }
    if (i < 0) this.targetId = c.length > 0 ? c[0].id : -1;
  }

  private see(species: string, level: 1 | 2): void {
    const d = this.save.dex;
    if ((d[species] ?? 0) < level) d[species] = level;
  }

  private stepOnce(): void {
    const w = this.world, inp = this.input, f = this.frame;
    const b = this.scene.basis();
    f.mx = b.rx * inp.stickX + b.fx * inp.stickY;
    f.mz = b.rz * inp.stickX + b.fz * inp.stickY;
    f.buttons = inp.buttons;
    f.target = this.targetId;
    this.capture();

    // ジャンプ台での 大ジャンプ飛行中
    if (this.padFlight && w.trainer && w.mode === 'explore') {
      const pf = this.padFlight;
      pf.t += STEP;
      const k = Math.min(1, pf.t / pf.dur);
      const tr = w.trainer;
      tr.x = pf.sx + (pf.tx - pf.sx) * k;
      tr.z = pf.sz + (pf.tz - pf.sz) * k;
      tr.alt = Math.sin(k * Math.PI) * 9.5;
      tr.vy = Math.cos(k * Math.PI) * 14;
      tr.moving = 1;
      const dx = pf.tx - pf.sx, dz = pf.tz - pf.sz, l = Math.hypot(dx, dz) || 1;
      tr.fx = dx / l; tr.fz = dz / l;
      if (k >= 1) {
        tr.alt = 0; tr.vy = 0;
        this.padFlight = null;
        this.padCd = 1.1;
      }
      return;
    }
    if (this.padCd > 0) this.padCd = Math.max(0, this.padCd - STEP);

    w.step(f);
    const ev = w.events;
    if (ev.length > 0) {
      this.scene.onEvents(w, ev);
      this.hud.onEvents(w, this.scene, ev);
      for (const e of ev) {
        switch (e.t) {
          case 'attack': {
            const a = w.actors[e.id];
            if (a && Math.abs(a.x - this.scene.camera.position.x) < 40) {
              const sp = this.scene.spatialHint(a.x, a.z);
              this.sfx.swing(a.attack?.move.type, sp);
              if (a.attack && (a.attack.move.power >= 55 || a.attack.move.startup >= 18)) {
                this.sfx.charge(a.attack.move.type, sp);
              }
            }
            break;
          }
          case 'hit':
            if (w.actors[e.to].side === 0) {
              this.sfx.hurt();
              hapticPulse('heavy', this.hapticsOn);
              this.hud.flashEdge('hit');
            } else {
              const sp = this.scene.spatialHint(e.x, e.z);
              this.sfx.hit(e.eff, e.crit, e.type, sp);
              const fromA = w.actors[e.from];
              const mv = fromA?.attack?.move;
              if (e.crit) { this.hitstopT = Math.max(this.hitstopT, 0.062); hapticPulse('medium', this.hapticsOn); }
              else if (e.eff > 1) { this.hitstopT = Math.max(this.hitstopT, 0.038); hapticPulse('medium', this.hapticsOn); }
              else {
                if (mv && (mv.power >= 65 || mv.combo === 3)) this.hitstopT = Math.max(this.hitstopT, 0.024);
                hapticPulse('light', this.hapticsOn);
              }
              if (e.combo) this.notifyTutorial('elem_combo');
            }
            break;
          case 'dodge':
            if (w.actors[e.id].side === 0) {
              this.sfx.dodge(e.just);
              if (e.just) {
                hapticPulse('medium', this.hapticsOn);
                this.notifyTutorial('just_dodge');
              }
            }
            break;
          case 'guard':
            this.sfx.guard(e.just);
            if (e.just) {
              this.hitstopT = Math.max(this.hitstopT, 0.055);
              if (w.actors[e.id]?.side === 0) {
                hapticPulse('medium', this.hapticsOn);
                this.hud.flashEdge('guard');
                this.bumpStat('justGuards');
                this.notifyTutorial('just_guard');
              }
            }
            break;
          case 'partBreak':
            this.sfx.partBreak();
            this.hitstopT = Math.max(this.hitstopT, 0.075);
            hapticPulse('heavy', this.hapticsOn);
            this.hud.flashEdge('burst');
            this.bumpStat('partBreaks');
            this.save.items.mat_crystal = (this.save.items.mat_crystal ?? 0) + 2;
            this.hud.say('💎 部位破壊報酬：星晶の欠片 ×2！', 2.2, true);
            break;
          case 'linkBurst':
            this.sfx.linkBurst();
            this.hitstopT = Math.max(this.hitstopT, 0.095);
            this.slowMoT = Math.max(this.slowMoT, 0.3);
            this.slowMoScale = 0.25;
            if (e.side === 0) {
              hapticPulse('heavy', this.hapticsOn);
              this.hud.flashEdge('burst');
              this.bumpStat('linkBursts');
            }
            break;
          case 'rideCharge':
            this.sfx.hit(1.1, true, 'normal');
            break;
          case 'assist': {
            this.sfx.swap();
            const aa = w.actors[e.id];
            if (aa) {
              void this.ensure(aa.species.id);
              this.hud.say(`🤝 ${aa.species.name} が 駆けつけた！`, 1.8, true);
            }
            break;
          }
          case 'swap':
            if (e.side === 0) {
              if (e.just) {
                this.sfx.justSwap();
                hapticPulse('medium', this.hapticsOn);
                this.notifyTutorial('just_swap');
              } else if (e.misread) this.sfx.misread();
              else this.sfx.swap();
            }
            break;
          case 'break':
            this.sfx.breakPoise();
            this.hitstopT = Math.max(this.hitstopT, 0.085);
            this.slowMoT = Math.max(this.slowMoT, 0.26);
            this.slowMoScale = 0.28;
            hapticPulse('heavy', this.hapticsOn);
            break;
          case 'enrage': {
            const ea = w.actors[e.id];
            this.sfx.enrage();
            if (ea) this.sfx.cry(ea.species.size, ea.types[0], true, ea.species.id, this.scene.spatialHint(ea.x, ea.z));
            this.hitstopT = Math.max(this.hitstopT, 0.09);
            this.slowMoT = Math.max(this.slowMoT, 0.28);
            this.slowMoScale = 0.3;
            hapticPulse('heavy', this.hapticsOn);
            break;
          }
          case 'rideJump':
            if (e.kind === 'water') this.sfx.rideSplash();
            else if (e.kind === 'glide' || e.kind === 'fly') this.sfx.rideGlide();
            else this.sfx.jump();
            break;
          case 'faint': {
            this.sfx.faint();
            const fa = w.actors[e.id];
            if (fa && fa.side !== 0 && w.sides[fa.side].mode === 'herd') {
              const ob = this.save.outbreak;
              if (ob && ob.zone === this.zone.def.id && ob.expiresAt > this.save.time && ob.species.includes(fa.species.id)) {
                this.bumpStat('outbreakWins');
              }
              const dropChance = fa.boss ? 1 : 0.35;
              const roll = ((fa.id * 37 + w.frame * 17 + this.seed) >>> 0) % 100;
              if (roll < dropChance * 100) {
                const biome = this.zone.def.biome ?? 'meadow';
                const pool = biome === 'volcano' || biome === 'canyon' ? ['mat_ore', 'mat_crystal']
                  : biome === 'harbor' || biome === 'sea_cave' ? ['mat_shell', 'mat_crystal']
                  : biome === 'snow' || biome === 'ruins' ? ['mat_crystal', 'mat_ore']
                  : biome === 'sanctum' || biome === 'sky_spire' ? ['mat_feather', 'mat_crystal']
                  : biome === 'mist' ? ['mat_herb', 'mat_crystal']
                  : ['mat_herb', 'mat_berry'];
                const matId = pool[(roll >> 2) % pool.length];
                const cnt = fa.boss ? 2 : 1;
                this.save.items[matId] = (this.save.items[matId] ?? 0) + cnt;
                const def = ITEMS[matId];
                if (def) this.hud.say(`✨ 素材ドロップ：${def.name} ×${cnt}`, 1.7, false);
              }
            }
            if (fa && (fa.boss || (fa.side !== 0 && w.engagedCount() === 0))) {
              this.slowMoT = Math.max(this.slowMoT, 0.34);
              this.slowMoScale = 0.22;
              const lead = w.playerActive();
              this.scene.playPlayerVictory(lead?.id);
            }
            break;
          }
          case 'engage': {
            this.sfx.engage();
            this.notifyTutorial('first_battle');
            const ea = w.actors[e.id];
            if (ea) this.sfx.cry(ea.species.size, ea.types[0], ea.boss, ea.species.id, this.scene.spatialHint(ea.x, ea.z));
            this.see(ea.species.id, 1);
            this.bgmT = 0;
            if (ea?.boss) {
              const introKey = `${this.zone.def.id}_${ea.species.id}`;
              if (!this.seenBossIntros.has(introKey)) {
                this.seenBossIntros.add(introKey);
                this.sfx.enrage();
                void this.script(() => playBossIntroCutscene(this, ea));
              }
            }
            break;
          }
          case 'npcBattle': {
            this.sfx.engage();
            const def = this.zone.def.npcs[e.npc];
            if (def) this.hud.say(def.role === 'leader' ? `${def.name}との 試練が 始まった！` : `${def.name}「${def.lines?.[0] ?? '勝負だ！'}」`, 2.6);
            for (const id of w.sides[w.npcs[e.npc].side].party) this.see(w.actors[id].species.id, 1);
            this.bgmT = 0;
            break;
          }
          case 'npcWin':
            this.scene.playPlayerVictory(w.playerActive()?.id);
            this.onNpcWin(e.npc);
            this.bgmT = 0.4;
            break;
          case 'whiteout':
            this.colosseumRound = -1;
            this.colosseumNpcId = -1;
            this.activeRogueFloor = null;
            this.activeRogueNpcId = -1;
            if (this.activeArenaNpcId >= 0 && !this.activeArenaIsReplay && this.activeArenaTeamIdx >= 0) {
              this.save.arenaRating = Math.max(800, (this.save.arenaRating ?? 1000) - 14);
              this.save.arenaStreak = 0;
              this.persist();
            }
            this.activeArenaNpcId = -1;
            this.activeArenaTeamIdx = -1;
            this.activeArenaIsReplay = false;
            this.spectateMode = false;
            this.restoreOverworldBattleState();
            this.hud.say(this.zone.def.kind === 'town' ? '手持ちが 全滅… いやしの 家の 前へ もどった' : '手持ちが 全滅… たき火へ もどった', 2.8, true);
            this.bgmT = 0.4;
            break;
          case 'rest': this.sfx.rest(); this.persist(); break;
          case 'levelup':
            this.sfx.levelUp();
            hapticPulse('success', this.hapticsOn);
            this.scene.playPlayerVictory(e.id);
            break;
          case 'evolve': {
            this.sfx.evolve();
            this.see(e.to, 2);
            void this.ensure(e.to);
            const evA = w.actors[e.id];
            if (evA) {
              void this.script(() => playEvolutionCutscene(this, evA, e.from, e.to));
            }
            break;
          }
          case 'bond': this.sfx.pet(); break;
          case 'ballThrow': this.sfx.ballThrow(); this.ctx.balls = w.ballCount; break;
          case 'ballIn': this.sfx.ballIn(); break;
          case 'ballShake': this.sfx.ballShake(); break;
          case 'ballBreak': this.sfx.ballBreak(); break;
          case 'ballRefuse': this.sfx.deny(); break;
          case 'caught': {
            this.sfx.caught();
            hapticPulse('success', this.hapticsOn);
            this.slowMoT = Math.max(this.slowMoT, 0.24);
            this.slowMoScale = 0.3;
            this.see(e.species, 2);
            if (e.shiny) this.save.flags[`shiny_${e.species}`] = 1;
            if (e.boss) this.save.flags[`caught_${this.zone.def.id}_${e.species}`] = 1;
            void this.ensure(e.species);
            this.persist();
            this.syncBalls();
            break;
          }
          default: break;
        }
      }
    }
    // 出入口 & 封印障壁 & ジャンプ台 & 上昇気流リング & 採集オート回収
    if (this.thermalCd > 0) this.thermalCd = Math.max(0, this.thermalCd - STEP);
    if (this.gateToastCd > 0) this.gateToastCd = Math.max(0, this.gateToastCd - STEP);
    const tr = w.trainer;
    if (tr && w.mode === 'explore' && this.busy === 0) {
      // 未起動クリスタルスイッチの 紫エネルギー障壁を 物理ブロック
      if (tr.alt < 3.0) {
        for (const sw of this.zone.switches) {
          if (this.save.flags[`sw_${sw.key}`]) continue;
          const dx = tr.x - sw.gateX, dz = tr.z - sw.gateZ;
          const d = Math.hypot(dx, dz);
          const blockR = 2.6;
          if (d < blockR) {
            const nx = d > 1e-4 ? dx / d : 0, nz = d > 1e-4 ? dz / d : 1;
            tr.x = sw.gateX + nx * (blockR + 0.08);
            tr.z = sw.gateZ + nz * (blockR + 0.08);
            if (this.gateToastCd <= 0) {
              this.gateToastCd = 2.0;
              this.sfx.deny();
              this.hud.say('🔮 封印の 障壁に 阻まれた！ 近くの クリスタルスイッチを 起動しよう', 2.0, true);
            }
          }
        }
      }
      if (tr.alt < 2.2) {
        for (const e of this.zone.exits) {
          if ((tr.x - e.x) * (tr.x - e.x) + (tr.z - e.z) * (tr.z - e.z) < e.r * e.r) { this.travel(e); return; }
        }
      }
      if (this.padCd <= 0 && tr.alt < 0.8) {
        for (const jp of this.zone.jumpPads) {
          if ((tr.x - jp.x) * (tr.x - jp.x) + (tr.z - jp.z) * (tr.z - jp.z) < 2.1 * 2.1) {
            this.padFlight = { sx: tr.x, sz: tr.z, tx: jp.tx, tz: jp.tz, t: 0, dur: 0.68 };
            this.sfx.jump();
            this.scene.vfx.onRideJump(jp.x, jp.y, jp.z, 'fly');
            break;
          }
        }
      }
      // 上昇気流リング（滑空・飛行ライドで大上昇！）
      for (const th of this.zone.thermals) {
        const dx = tr.x - th.x, dz = tr.z - th.z;
        if (dx * dx + dz * dz < th.r * th.r && tr.alt < th.boostAlt) {
          const rp = w.rideProfile();
          tr.alt = Math.min(th.boostAlt, tr.alt + 14 * STEP);
          tr.vy = Math.max(tr.vy, rp?.kind === 'fly' ? 9.5 : 11.5);
          if (rp?.kind === 'glide') tr.gliding = true;
          else if (rp?.kind === 'fly') tr.flying = true;
          if (this.thermalCd <= 0) {
            this.thermalCd = 1.6;
            this.sfx.rideGlide();
            this.scene.vfx.onRideJump(th.x, th.y + tr.alt * 0.4, th.z, 'fly');
            this.hud.say(`🌪 ${th.label}に 乗った！`, 1.4, true);
          }
          break;
        }
      }
      // 採集ポイントに すぐ近づいたらワンタッチ自動採集（180秒で復活）
      if (tr.alt < 1.5) {
        for (const gn of this.zone.gatherables) {
          if (!isGatherAvailable(this.save.flags, gn.key, this.save.time)) continue;
          const dx = tr.x - gn.x, dz = tr.z - gn.z;
          if (dx * dx + dz * dz < 1.8 * 1.8) {
            this.harvestGather(gn);
            break;
          }
        }
      }
    }
  }

  private harvestGather(gn: GatherNode): void {
    const s = this.save;
    s.flags[`gather_${gn.key}`] = Math.max(2, Math.floor(s.time));
    s.items[gn.mat] = (s.items[gn.mat] ?? 0) + gn.count;
    this.scene.syncGathers(s.flags, s.time, GATHER_RESPAWN_SEC);
    this.sfx.select();
    this.scene.vfx.onHeal(gn.x, gn.y, gn.z);
    this.hud.say(`✨ 採集！ ${gn.label} ×${gn.count} を 手に入れた！`, 1.8, true);
    this.persist();
  }

  /** 話しかけられる 相手・宝箱・採集・クリスタルスイッチ・属性ギミック・いやしの泉・たき火キャンプ・ワープストーンを 探す */
  private findTalk(): void {
    const w = this.world, tr = w.trainer;
    this.talkTo = null; this.talkIdx = -1;
    this.nearTreasure = null; this.nearGather = null; this.nearSpring = null; this.nearSwitch = null; this.nearGimmick = null; this.nearCamp = false; this.nearWarp = false;
    if (!tr || w.mode !== 'explore' || tr.alt > 2.2) {
      this.scene.hintAt = null; this.ctx.talk = null; this.ctx.talkAction = undefined; return;
    }
    let best = TALK_RANGE * TALK_RANGE;
    let found: Person | null = null;
    for (let idx = 0; idx < this.zone.people.length; idx++) {
      const p = this.zone.people[idx];
      const d = (p.x - tr.x) * (p.x - tr.x) + (p.z - tr.z) * (p.z - tr.z);
      if (d < best) { best = d; found = p; this.talkIdx = idx; }
    }
    this.talkTo = found;
    if (found) {
      this.ctx.talk = found.name;
      this.ctx.talkAction = 'はなす';
      this.scene.hintAt = { x: found.x, y: found.y + 2.05, z: found.z };
      return;
    }
    for (const gm of this.zone.gimmicks) {
      if (this.save.flags[`gimmick_${gm.id}`]) continue;
      const d = (gm.x - tr.x) * (gm.x - tr.x) + (gm.z - tr.z) * (gm.z - tr.z);
      if (d < (TALK_RANGE + 0.8) * (TALK_RANGE + 0.8)) {
        this.nearGimmick = gm;
        this.ctx.talk = gm.label;
        this.ctx.talkAction = '突破';
        this.scene.hintAt = { x: gm.x, y: gm.y + 1.8, z: gm.z };
        return;
      }
    }
    for (const sw of this.zone.switches) {
      if (this.save.flags[`sw_${sw.key}`]) continue;
      const d = (sw.x - tr.x) * (sw.x - tr.x) + (sw.z - tr.z) * (sw.z - tr.z);
      if (d < (TALK_RANGE + 0.5) * (TALK_RANGE + 0.5)) {
        this.nearSwitch = sw;
        this.ctx.talk = 'クリスタルスイッチ';
        this.ctx.talkAction = '起動';
        this.scene.hintAt = { x: sw.x, y: sw.y + 1.8, z: sw.z };
        return;
      }
    }
    for (const t of this.zone.treasures) {
      if (this.save.flags[`chest_${t.key}`]) continue;
      const d = (t.x - tr.x) * (t.x - tr.x) + (t.z - tr.z) * (t.z - tr.z);
      if (d < TALK_RANGE * TALK_RANGE) {
        this.nearTreasure = t;
        this.ctx.talk = 'たからばこ';
        this.ctx.talkAction = 'あける';
        this.scene.hintAt = { x: t.x, y: t.y + 1.35, z: t.z };
        return;
      }
    }
    for (const gn of this.zone.gatherables) {
      if (!isGatherAvailable(this.save.flags, gn.key, this.save.time)) continue;
      const d = (gn.x - tr.x) * (gn.x - tr.x) + (gn.z - tr.z) * (gn.z - tr.z);
      if (d < TALK_RANGE * TALK_RANGE) {
        this.nearGather = gn;
        this.ctx.talk = gn.label;
        this.ctx.talkAction = '採集';
        this.scene.hintAt = { x: gn.x, y: gn.y + 1.4, z: gn.z };
        return;
      }
    }
    for (const sp of this.zone.springs) {
      const d = (sp.x - tr.x) * (sp.x - tr.x) + (sp.z - tr.z) * (sp.z - tr.z);
      if (d < (TALK_RANGE + 0.8) * (TALK_RANGE + 0.8)) {
        this.nearSpring = sp;
        this.ctx.talk = 'いやしの 泉';
        this.ctx.talkAction = '回復';
        this.scene.hintAt = { x: sp.x, y: sp.y + 1.6, z: sp.z };
        return;
      }
    }
    const camp = this.zone.field.camp;
    if (camp && (camp.x - tr.x) * (camp.x - tr.x) + (camp.z - tr.z) * (camp.z - tr.z) < (TALK_RANGE + 0.6) * (TALK_RANGE + 0.6)) {
      this.nearCamp = true;
      this.ctx.talk = 'たき火キャンプ';
      this.ctx.talkAction = 'ふれあう';
      this.scene.hintAt = { x: camp.x, y: this.zone.heightAt(camp.x, camp.z) + 1.6, z: camp.z };
      return;
    }
    const ws = this.zone.warpStone;
    if (ws && (ws.x - tr.x) * (ws.x - tr.x) + (ws.z - tr.z) * (ws.z - tr.z) < (TALK_RANGE + 0.6) * (TALK_RANGE + 0.6)) {
      this.nearWarp = true;
      this.ctx.talk = 'ワープストーン';
      this.ctx.talkAction = 'ちず';
      this.scene.hintAt = { x: ws.x, y: ws.y + 2.2, z: ws.z };
      return;
    }
    this.ctx.talk = null;
    this.ctx.talkAction = undefined;
    this.scene.hintAt = null;
  }

  private interact(): void {
    if (this.talkTo) { this.talk(this.talkTo); return; }
    if (this.nearGimmick) {
      const gm = this.nearGimmick;
      const party = this.party();
      const canBreak = party.some((a) => !a.fainted && a.types.some((t) => gm.reqTypes.includes(t)));
      if (!canBreak) {
        const reqNames = gm.reqTypes.map((t) => TYPE_NAMES[t as TypeId] ?? t).join('・');
        this.sfx.deny();
        this.hud.say(`「${gm.label}」には ${reqNames} タイプの仲間が必要だ！`, 2.2, true);
        return;
      }
      const s = this.save;
      s.flags[`gimmick_${gm.id}`] = 1;
      this.bumpStat('gimmicksSolved');
      if (gm.rewardItem && gm.rewardQty > 0) s.items[gm.rewardItem] = (s.items[gm.rewardItem] ?? 0) + gm.rewardQty;
      if (gm.rewardGold) s.money += gm.rewardGold;
      this.syncBalls();
      this.scene.syncGimmicks(s.flags);
      this.sfx.gimmickOpen();
      this.scene.triggerPlayerClip('cheer', 0.9);
      this.scene.vfx.onGimmickOpen(gm.x, gm.y, gm.z);
      const rewardName = ITEMS[gm.rewardItem]?.name ?? gm.rewardItem;
      this.hud.say(`✨ ${gm.label}を 突破！ ${rewardName} ×${gm.rewardQty}${gm.rewardGold ? ` ＋ ${gm.rewardGold}円` : ''}`, 2.6, true);
      this.persist();
      return;
    }
    if (this.nearSwitch) {
      const sw = this.nearSwitch;
      const s = this.save;
      s.flags[`sw_${sw.key}`] = 1;
      if (sw.rewardItem && sw.rewardCount) s.items[sw.rewardItem] = (s.items[sw.rewardItem] ?? 0) + sw.rewardCount;
      if (sw.rewardMoney) s.money += sw.rewardMoney;
      this.syncBalls();
      this.scene.syncGates(s.flags);
      this.sfx.switchOpen();
      this.scene.triggerPlayerClip('cheer', 0.9);
      this.scene.vfx.onEvolve(sw.x, sw.y, sw.z);
      this.scene.vfx.onEvolve(sw.gateX, sw.gateY, sw.gateZ);
      void this.script(async () => {
        await this.dlg.say('', [`クリスタルが まばゆく 共鳴した！\n${sw.label}`]);
        this.persist();
      });
      return;
    }
    if (this.nearTreasure) {
      const t = this.nearTreasure;
      const s = this.save;
      s.flags[`chest_${t.key}`] = 1;
      if (t.item && t.count) s.items[t.item] = (s.items[t.item] ?? 0) + t.count;
      if (t.money) s.money += t.money;
      this.syncBalls();
      this.sfx.caught();
      this.scene.triggerPlayerClip('cheer', 0.9);
      this.scene.vfx.onCaught(t.x, t.y, t.z);
      void this.script(async () => {
        await this.dlg.say('', [`たからばこを 開けた！\n「${t.label}」を 手に入れた！`]);
        this.persist();
      });
      return;
    }
    if (this.nearGather) {
      this.harvestGather(this.nearGather);
      return;
    }
    if (this.nearSpring) {
      const sp = this.nearSpring;
      this.world.healParty();
      this.sfx.rest();
      this.scene.vfx.onHeal(sp.x, sp.y, sp.z);
      this.hud.say('いやしの 泉で みんな 全回復した！', 2.0, true);
      this.persist();
      return;
    }
    if (this.nearCamp) {
      this.sfx.select();
      openCampBonding(this, 0);
      return;
    }
    if (this.nearWarp) {
      this.sfx.select();
      openMainMenu(this, 'map');
    }
  }

  private loop(ts: number): void {
    requestAnimationFrame((t) => this.loop(t));
    const rawMs = this.last ? ts - this.last : 16.7;
    this.last = ts;
    const dt = Math.min(rawMs / 1000, 0.1);
    this.fps += (1000 / Math.max(rawMs, 1) - this.fps) * 0.08;
    if (rawMs > this.worst) this.worst = rawMs;
    if ((this.worstT += dt) > 3) { this.worstT = 0; this.worst = rawMs; }

    const inp = this.input;
    inp.poll();
    const pressed = inp.buttons & ~this.lastButtons;
    this.lastButtons = inp.buttons;
    const talkKey = inp.talkPressed || !!(pressed & BTN.ATTACK);
    inp.talkPressed = false;
    const rideKey = inp.ridePressed;
    inp.ridePressed = false;
    const rideCycleKey = inp.rideCyclePressed;
    inp.rideCyclePressed = false;
    const healKey = inp.quickHealPressed;
    inp.quickHealPressed = false;
    const ballCycleKey = inp.ballCyclePressed;
    inp.ballCyclePressed = false;
    const crouchKey = inp.crouchPressed;
    inp.crouchPressed = false;
    const tacticKey = inp.tacticPressed;
    inp.tacticPressed = false;
    const photoKey = inp.photoPressed;
    inp.photoPressed = false;
    if (inp.camResetPressed) {
      inp.camResetPressed = false;
      this.scene.resetCamera(this.world);
      this.sfx.select();
    }
    if (inp.zoomDelta !== 0) {
      this.scene.adjustZoom(inp.zoomDelta);
      inp.zoomDelta = 0;
    }
    if (inp.pausePressed) {
      inp.pausePressed = false;
      if (this.hud.menuOpen) this.hud.toggleMenu(false);
      else if (this.busy === 0 && this.started) openMainMenu(this);
    }
    this.scene.rotate(inp.camDX, inp.camDY);
    inp.camDX = 0; inp.camDY = 0;
    const cycle = inp.lockPressed;
    inp.lockPressed = false;

    if (this.dlg.open) { if (talkKey) this.dlg.advance(); }
    // タイトル画面では 3D ワールドを ゆっくり周回する ライブデモカメラを 動かす
    if (!this.started) {
      this.demoT += dt;
      const focus = this.world.trainer ?? this.zone.field.start ?? { x: 0, z: 0 };
      const fy = this.zone.heightAt(focus.x, focus.z);
      this.scene.cinematicCam = {
        x: focus.x,
        y: fy + 1.8,
        z: focus.z,
        yaw: this.demoT * 0.14,
        pitch: 0.30,
        dist: 13.5,
      };
    }
    const running = this.started && !this.paused && this.busy === 0 && !this.hud.menuOpen;
    if (running) {
      if (photoKey) { this.openPhoto(); }
      if (rideKey && this.world.mode === 'explore') this.handleRideToggle();
      if (rideCycleKey && this.world.mode === 'explore') this.handleRideCycle();
      if (healKey) this.handleQuickHeal();
      if (ballCycleKey) this.handleBallCycle();
      if (crouchKey && this.world.mode === 'explore') this.handleCrouch();
      if (tacticKey && this.world.mode === 'battle') this.handleTacticCycle();
      this.findTalk();
      if (talkKey && this.world.mode === 'explore' && (this.talkTo || this.nearGimmick || this.nearSwitch || this.nearTreasure || this.nearGather || this.nearSpring || this.nearCamp || this.nearWarp)) this.interact();
    }
    let timeScale = 1;
    if (running && this.slowMoT > 0) {
      this.slowMoT = Math.max(0, this.slowMoT - dt);
      timeScale = this.slowMoScale;
    }
    if (running && this.busy === 0) {
      this.world.nightFrac = this.scene.env.night;
      this.world.sides[0].ctrl = this.spectateMode ? 'ai' : 'player';
      this.updateTarget(cycle);
      if (this.hitstopT > 0) {
        this.hitstopT = Math.max(0, this.hitstopT - dt);
      } else {
        const speedMult = this.spectateMode ? this.spectateSpeed : 1;
        this.acc += dt * timeScale * speedMult;
        const t0 = performance.now();
        let n = 0;
        while (this.acc >= STEP) {
          if (n++ >= 4 * speedMult) { this.dropped += Math.floor(this.acc / STEP); this.acc = 0; break; }
          this.stepOnce();
          this.acc -= STEP;
          if (this.busy > 0 || this.hitstopT > 0) { this.acc = 0; break; }
        }
        this.simMs += (performance.now() - t0 - this.simMs) * 0.1;
      }
      if (this.spectateMode && this.world.mode !== 'battle') {
        this.spectateMode = false;
        this.activeArenaIsReplay = false;
        this.world.sides[0].ctrl = 'player';
        this.restoreOverworldBattleState();
      }
      if (this.activeRace) {
        if (stepActiveRace(this, this.activeRace, dt, () => this.cancelRace())) {
          this.activeRace = null;
        }
      }
      this.scene.adapt(rawMs, dt);
      this.save.time += dt;
      if ((this.outbreakTickT += dt) >= 10) {
        this.outbreakTickT = 0;
        this.scene.syncGathers(this.save.flags, this.save.time, GATHER_RESPAWN_SEC);
        const obDef = maybeSpawnOutbreak(this.save);
        const obId = this.save.outbreak?.id ?? '';
        if (obId !== this.lastOutbreakId) {
          this.lastOutbreakId = obId;
          if (obDef) {
            this.hud.say(`📡 星晶異変「${obDef.title}」が ${ZONES[obDef.zone]?.name ?? obDef.zone} に発生！`, 3.2, true);
          }
          if (this.save.outbreak && this.save.outbreak.zone === this.zone.def.id && obDef) {
            this.scene.setOutbreakBeacon({ x: obDef.x, z: obDef.z, color: obDef.color });
          } else {
            this.scene.setOutbreakBeacon(null);
          }
        }
      }
      if ((this.bgmT -= dt) <= 0) { this.bgmT = 0.6; this.pickBgm(); }
      this.bgm.setDucked(this.hud.menuOpen || this.busy > 0);
      if (this.world.mode === 'battle') {
        const lead = this.world.playerActive();
        const lowHp = lead && lead.maxHp > 0 ? 1 - lead.hp / lead.maxHp : 0;
        const bossHot = this.world.actors.some((a) => a.side !== 0 && a.onField && a.boss && (a.enraged || a.hp / a.maxHp < 0.4));
        this.bgm.setIntensity(bossHot ? 1 : Math.max(0.25, lowHp));
      } else {
        this.bgm.setIntensity(0);
      }
      // ウェイポイント自動到達クリア（<6m）
      const wp = this.save.waypoint;
      const trNow = this.world.trainer;
      if (wp && wp.zone === this.zone.def.id && trNow) {
        if (Math.hypot(trNow.x - wp.x, trNow.z - wp.z) < 6) {
          this.setWaypoint(null);
          this.sfx.questReady();
          this.hud.say('📍 目的地に到着！', 1.8, true);
        }
      }
      // 捕獲軌道プレビュー（捕獲率に応じた色）
      let prevWild: Actor | null = null;
      if (this.world.mode === 'battle' && this.targetId >= 0) {
        const t = this.world.actors[this.targetId];
        if (t && t.side !== 0 && t.onField && !t.fainted && this.world.sides[t.side]?.mode === 'herd') prevWild = t;
      } else if (this.world.mode === 'explore' && trNow) {
        let bestD = 18;
        const bs = this.scene.basis();
        for (const a of this.world.actors) {
          if (a.side === 0 || !a.onField || a.fainted || this.world.sides[a.side]?.mode !== 'herd') continue;
          const dx = a.x - trNow.x, dz = a.z - trNow.z, d = Math.hypot(dx, dz);
          if (d < bestD && (dx * bs.fx + dz * bs.fz) / Math.max(0.01, d) > 0.65) {
            bestD = d; prevWild = a;
          }
        }
      }
      if (prevWild && trNow) {
        const est = this.world.estimateCaptureChance(prevWild.id);
        if (!est.canThrow) {
          if (est.reason === 'far') {
            const fy = this.zone.heightAt(trNow.x, trNow.z) + 1.1;
            const ty = this.zone.heightAt(prevWild.x, prevWild.z) + 0.8;
            this.scene.setCapturePreview({ x: trNow.x, y: fy, z: trNow.z }, { x: prevWild.x, y: ty, z: prevWild.z }, 0x8899aa);
          } else {
            this.scene.setCapturePreview(null, null);
          }
        } else {
          const prob = est.chance;
          const hex = prob >= 0.65 ? 0x58ff9a : prob >= 0.35 ? 0xffd24a : 0xff5a6a;
          const fy = this.zone.heightAt(trNow.x, trNow.z) + 1.1;
          const ty = this.zone.heightAt(prevWild.x, prevWild.z) + 0.8;
          this.scene.setCapturePreview({ x: trNow.x, y: fy, z: trNow.z }, { x: prevWild.x, y: ty, z: prevWild.z }, hex);
        }
      } else {
        this.scene.setCapturePreview(null, null);
      }
      if ((this.saveT += dt) > 30 && this.world.mode === 'explore') { this.saveT = 0; this.persist(); }
    } else {
      this.bgm.setDucked(this.hud.menuOpen || this.busy > 0);
      this.scene.setCapturePreview(null, null);
    }
    if (this.zoneNameT > 0 && (this.zoneNameT -= dt) <= 0) this.zoneName.classList.remove('show');
    const live = running && this.busy === 0 && this.hitstopT <= 0;
    const alpha = live ? this.acc / STEP : 1;
    // 止まって いる あいだも、空と 草は 動かす（会話の うしろが 固まって 見えない ように）
    const renderDt = this.hud.menuOpen ? 0 : dt * Math.max(0.35, timeScale);
    this.scene.render(this.world, this.prev, alpha, renderDt, this.targetId);
    this.ctx.zone = this.zone;
    this.ctx.objective = this.objective();
    this.ctx.flags = this.save.flags;
    this.ctx.nowSec = this.save.time;
    this.ctx.waypoint = this.save.waypoint ?? null;
    const obActive = this.save.outbreak && this.save.outbreak.expiresAt > this.save.time ? outbreakByKind(this.save.outbreak.kind) : undefined;
    this.ctx.outbreak = obActive ? { zone: obActive.zone, x: obActive.x, z: obActive.z } : null;
    this.hud.update(this.world, this.scene, this.targetId, dt, () => {
      const s = this.scene.stats();
      return `${this.fps.toFixed(0)} fps  ${s.ms.toFixed(1)} ms  最大 ${this.worst.toFixed(0)} ms\n描画 ${s.calls} 回  ${(s.tris / 1000).toFixed(0)}k 三角形\n解像度 ×${s.scale.toFixed(2)}  計算 ${this.simMs.toFixed(2)} ms  落とした ${this.dropped}`;
    }, this.ctx);
  }

  /** メニューから 呼ぶ：手持ちの 状態を そろえる */
  party(): Actor[] { return this.world.sides[0].party.map((id) => this.world.actors[id]); }
  /** メニューで 手持ちを 変えた あと */
  partyChanged(): void {
    this.sync();
    const lead = this.world.playerActive();
    if (lead) void this.ensure(lead.species.id);
    this.capture();
  }
  boxMember(m: PartyMember): void { void this.ensure(m.species); }
  /** さいしょから やりなおす */
  wipe(): void { this.ephemeral = true; clearSave(); location.reload(); }
}
