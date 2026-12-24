import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  SPECIES_LIST,
  SPECIES as SG_SPECIES,
} from '../../../../Samplegame/src/data/species';
import { MIHATE_SPECIES_LIST } from '../../../../Samplegame/src/data/speciesMihate';
import { TSUWAMONO_SPECIES_LIST } from '../../../../Samplegame/src/data/speciesTsuwamono';
import { TSUWAMONO2_SPECIES_LIST } from '../../../../Samplegame/src/data/speciesTsuwamono2';
import { NEW_ERA_SPECIES_LIST } from '../../../../Samplegame/src/data/speciesNewEra';
import { learnsetOf } from '../../../../Samplegame/src/data/learnsets';
import { MOVES as SG_MOVES } from '../../../../Samplegame/src/data/moves';
import { SPECIES as CUR_SPECIES, MOVES as CUR_MOVES } from '../../../src/sim/defs';
import type { SpeciesData } from '../../../../Samplegame/src/data/schema';

const SPRITE_DIR = '/home/antigravity/dolphin23-jp/Samplegame/public/sprites/monsters';

type Region = 'base' | 'tsuwamono' | 'newera' | 'mihate';
type BodyShape = 'biped' | 'quadruped' | 'bird' | 'serpent' | 'floater' | 'blob';
type SizeClass = 'S' | 'M' | 'L' | 'XL';

interface RegionEntry {
  region: Region;
  data: SpeciesData;
}

const allNonTokoharu: RegionEntry[] = [
  ...SPECIES_LIST.map((data) => ({ region: 'base' as const, data })),
  ...TSUWAMONO_SPECIES_LIST.map((data) => ({ region: 'tsuwamono' as const, data })),
  ...TSUWAMONO2_SPECIES_LIST.map((data) => ({ region: 'tsuwamono' as const, data })),
  ...NEW_ERA_SPECIES_LIST.map((data) => ({ region: 'newera' as const, data })),
  ...MIHATE_SPECIES_LIST.map((data) => ({ region: 'mihate' as const, data })),
];

const nonTokoharuIds = new Set(allNonTokoharu.map((e) => e.data.id));
const existingIds = new Set(Object.keys(CUR_SPECIES));

// Deduplicate just in case
const seen = new Set<string>();
const missing: RegionEntry[] = [];
for (const entry of allNonTokoharu) {
  if (existingIds.has(entry.data.id) || seen.has(entry.data.id)) continue;
  seen.add(entry.data.id);
  missing.push(entry);
}

function classifyShape(s: SpeciesData): { shape: BodyShape; rigArch: string; hoverM: number } {
  const art = (s.art || '').toLowerCase();
  const cat = (s.dex?.category || '') + ' ' + (s.dex?.text || '');
  const types = new Set(s.types);
  const bst = s.base.reduce((a, b) => a + b, 0);

  // Explicit serpentine / eel / worm / oriental dragon / fish / whale / manta
  if (
    /\b(serpent|snake|eel|wyrm|oriental dragon|long sinuous|coiled|caterpillar|centipede|worm|dragonfish|sea dragon|ribbon-like|noodle|river dragon|oarfish|leviathan)\b/.test(art) ||
    /へび|ウナギ|ムカデ|竜|リュウ|龍/.test(cat) && /\b(long|sinuous|serpent|coiled|slither)\b/.test(art)
  ) {
    const hover = types.has('flying') || types.has('ghost') || types.has('psychic') || /\b(float|hover|cloud|sky)\b/.test(art) ? 0.22 : 0.0;
    return { shape: 'serpent', rigArch: 'serpent_dragon', hoverM: hover };
  }

  // Winged dragon / bird / bat / manta / pterosaur / owl / hawk / crane / butterfly / moth / dragonfly
  if (
    /\b(bird|sparrow|hawk|eagle|falcon|owl|crane|crow|raven|swallow|seagull|albatross|swan|duck|goose|chicken|rooster|phoenix|bat|pterosaur|manta ray|flying fish|peacock|kingfisher|heron|pelican|penguin|stork|lark|jay|chick)\b/.test(art) ||
    (types.has('flying') && /\b(wing|feathered|beak|talon|soar|glide)\b/.test(art))
  ) {
    if (types.has('dragon') || /\b(dragon|wyvern)\b/.test(art)) {
      return { shape: 'bird', rigArch: 'winged_dragon', hoverM: 0.24 };
    }
    if (/\b(penguin|chick|plump|chubby)\b/.test(art) && bst < 350) {
      return { shape: 'bird', rigArch: 'bird', hoverM: 0.0 };
    }
    return { shape: 'bird', rigArch: 'bird', hoverM: 0.16 };
  }

  // Winged insect / fairy / butterfly / moth / bee / dragonfly / firefly
  if (
    /\b(butterfly|moth|bee|wasp|hornet|dragonfly|firefly|mosquito|cicada|fairy|pixie|sprite)\b/.test(art) &&
    /\b(wing|wings|hover|flutter|float)\b/.test(art)
  ) {
    return { shape: 'floater', rigArch: 'insect_fairy', hoverM: 0.26 };
  }

  // Floaters: jellyfish, ghost, lantern, spirit, cloud, star, crystal, mask, bell, orb, fish, squid, octopus, umbrella, balloon, mirror
  if (
    /\b(floating|hovering|levitating|jellyfish|lantern|wisp|ghost|phantom|spirit|bell|orb|sphere|cloud|balloon|star-shaped|crystal cluster|mask|mirror|compass|sun|moon|comet|fish|carp|koi|shark|whale|dolphin|ray|squid|octopus|nautilus|seahorse|anglerfish|flying|drifting)\b/.test(art) &&
    !/\b(standing on two legs|bipedal|four legs|on all fours|quadruped|wolf|fox|dog|cat|deer|horse|bear|boar|lion|tiger|ox|bull|goat|ram|stag)\b/.test(art)
  ) {
    const hover = /\b(fish|carp|koi|shark|whale|dolphin|squid|octopus|seahorse|jellyfish|floating|hovering|levitating|ghost|spirit|cloud|wisp|lantern|bell|orb|star|comet)\b/.test(art) || types.has('ghost') || types.has('psychic') || types.has('water')
      ? 0.24
      : 0.14;
    return { shape: 'floater', rigArch: 'spirit_floater', hoverM: hover };
  }

  // Quadrupeds: dog, wolf, fox, cat, lion, tiger, deer, horse, boar, pig, bear, cow, ox, bull, goat, sheep, ram, elephant, rhino, turtle, tortoise, lizard, crocodile, hippo, badger, weasel, stoat, otter, ferret, crab, spider, beetle, stag
  if (
    /\b(quadruped|four-legged|on all fours|four legs|dog|puppy|shiba|hound|wolf|fox|kitsune|cat|kitten|lynx|panther|lion|tiger|leopard|deer|fawn|stag|elk|horse|pony|colt|stallion|unicorn|boar|pig|hog|ox|bull|cow|buffalo|yak|bison|goat|sheep|lamb|ram|rhino|hippo|elephant|mammoth|turtle|tortoise|crocodile|alligator|lizard|salamander|gecko|chameleon|badger|weasel|otter|ferret|beaver|capybara|tapir|camel|alpaca|llama|antelope|gazelle|beetle|stag beetle|crab|lobster|scorpion|spider|ant|hound|behemoth|kirin|shisa)\b/.test(art) &&
    !/\b(standing on two legs|bipedal|humanoid|upright on two|knight|samurai|warrior|monk|dancer)\b/.test(art)
  ) {
    const heavy = bst >= 480 || (s.dex?.weight ?? 20) >= 80 || /\b(heavy|massive|armored|giant|colossal|behemoth|rhino|ox|bull|boar|bear|turtle|tortoise|elephant|mammoth|hippo|bison)\b/.test(art);
    return { shape: 'quadruped', rigArch: heavy ? 'quadruped_heavy' : 'quadruped_agile', hoverM: 0.0 };
  }

  // Blobs / round small creatures / snails / slugs / clams / rocks / acorns / mushrooms / slimes / frogs / toads / dumplings / pots
  if (
    /\b(blob|slime|goo|puddle|ball|round|chubby|plump|dumpling|acorn|seed|bulb|sprout|bud|mushroom|snail|slug|clam|shell|oyster|urchin|pebble|boulder|rock|pot|jar|vase|egg|cocoon|chrysalis|larva|grub|frog|toad|tadpole|mole|hedgehog|porcupine)\b/.test(art) &&
    !/\b(tall|knight|warrior|samurai|humanoid|standing on two legs|muscular|slender)\b/.test(art)
  ) {
    if (types.has('ghost') || types.has('psychic')) {
      return { shape: 'floater', rigArch: 'spirit_floater', hoverM: 0.18 };
    }
    return { shape: 'blob', rigArch: 'hopper_blob', hoverM: 0.0 };
  }

  // Default: Biped (agile vs heavy vs cute)
  const heavy = bst >= 490 && (s.base[0] + s.base[2] >= 185 || (s.dex?.weight ?? 30) >= 90 || /\b(giant|colossal|massive|armored|golem|titan|heavy|bulky|muscular|sumo|oni|yeti|gorilla|bear)\b/.test(art));
  const agile = /\b(warrior|samurai|knight|ninja|martial|blade|sword|sleek|slender|agile|swift|tall|cool|hunter|assassin|archer|spear|dancer|monk|kitsune|fox)\b/.test(art) || s.base[5] >= 90;
  const cute = bst < 380 || /\b(cute|baby|cub|tiny|chubby|round|plump|small|playful|childlike)\b/.test(art);
  if (heavy) return { shape: 'biped', rigArch: 'biped_heavy', hoverM: 0.0 };
  if (agile) return { shape: 'biped', rigArch: 'biped_agile', hoverM: 0.0 };
  return { shape: 'biped', rigArch: cute ? 'biped_cute' : 'biped_agile', hoverM: 0.0 };
}

function classifySize(s: SpeciesData): { size: SizeClass; heightM: number } {
  const h = s.dex?.height ?? 1.0;
  const bst = s.base.reduce((a, b) => a + b, 0);
  if (h >= 2.2 || bst >= 580) {
    return { size: 'XL', heightM: Math.min(2.65, Math.max(2.05, Number((h * 0.65 + 0.9).toFixed(2)))) };
  }
  if (h >= 1.35 || bst >= 495) {
    return { size: 'L', heightM: Math.min(2.05, Math.max(1.50, Number(Math.min(h, 2.0).toFixed(2)))) };
  }
  if (h >= 0.72 || bst >= 360) {
    return { size: 'M', heightM: Math.min(1.45, Math.max(0.92, Number(h.toFixed(2)))) };
  }
  return { size: 'S', heightM: Math.min(0.88, Math.max(0.55, Number(Math.max(h, 0.55).toFixed(2)))) };
}

// Type-based fallback move pools from existing 3d-action-game MOVES
const TYPE_MOVES: Record<string, { phys: string[]; spec: string[]; status: string[] }> = {
  normal:   { phys: ['zutsuki_dash', 'kiba_age', 'moushin'], spec: ['zutsuki_dash', 'hikari_no_wa', 'moushin'], status: ['isami_mai', 'mamori_kamae'] },
  grass:    { phys: ['tsuno_tsuki', 'tsuru_nagi', 'nekko_tsuki'], spec: ['happa_tobashi', 'nekko_tsuki', 'hana_fubuki'], status: ['komorebi', 'mamori_kamae'] },
  fire:     { phys: ['hibana_tsubute', 'hidaruma_tackle', 'kaen_kobushi'], spec: ['hinoko_bashiri', 'hi_no_tama', 'honoo_no_wa'], status: ['nukunuku', 'isami_mai'] },
  water:    { phys: ['awa_dama', 'mizukiri_yaiba', 'oonami_zabun'], spec: ['mizu_haji', 'awa_dama', 'uzumaki_hadou', 'suiryuu_hou'], status: ['mamori_kamae', 'komorebi'] },
  electric: { phys: ['pachipachi_inazuma', 'biribiri_punch', 'rakurai'], spec: ['pachipachi_inazuma', 'ikazuchi_ya', 'rakurai'], status: ['isami_mai'] },
  ice:      { phys: ['kouri_tsubute', 'tsurara_otoshi', 'fubuki_arashi'], spec: ['kouri_tsubute', 'kogoeru_kaze', 'reitou_kousen', 'fubuki_arashi'], status: ['mamori_kamae'] },
  fighting: { phys: ['shunkan_jab', 'chonchon_geri', 'oshidashi'], spec: ['shunkan_jab', 'chonchon_geri', 'oshidashi'], status: ['isami_mai', 'mamori_kamae'] },
  poison:   { phys: ['doku_hari', 'doku_kiri', 'hedoro_dama'], spec: ['doku_hari', 'doku_kiri', 'hedoro_dama'], status: ['mamori_kamae'] },
  ground:   { phys: ['doronko_tackle', 'jinari_dama', 'doshin_doshin', 'daichi_unari'], spec: ['doronko_tackle', 'jinari_dama', 'daichi_unari'], status: ['mamori_kamae'] },
  flying:   { phys: ['kaze_kiri', 'kogarashi_yaiba', 'ryuu_tosshin'], spec: ['kaze_kiri', 'kogarashi_yaiba', 'hikari_no_wa'], status: ['isami_mai'] },
  psychic:  { phys: ['nen_dama', 'yuragi_nenpa', 'rune_hikari'], spec: ['nen_dama', 'yuragi_nenpa', 'rune_hikari'], status: ['mamori_kamae', 'komorebi'] },
  bug:      { phys: ['kama_giri', 'shunkan_jab', 'kaze_kiri'], spec: ['kama_giri', 'doku_hari', 'hikari_no_wa'], status: ['isami_mai'] },
  rock:     { phys: ['ishikoro_nage', 'iwa_otoshi', 'doshin_doshin', 'ganseki_hou'], spec: ['ishikoro_nage', 'iwa_otoshi', 'ganseki_hou'], status: ['mamori_kamae'] },
  ghost:    { phys: ['onibi_mai', 'reikon_giri', 'kage_dama', 'yomi_no_kane'], spec: ['onibi_mai', 'kage_dama', 'yomi_no_kane'], status: ['mamori_kamae'] },
  dragon:   { phys: ['ryuu_no_tsume', 'ryuu_no_ibuki', 'ryuu_tosshin', 'hoshi_ryuusei'], spec: ['ryuu_no_ibuki', 'ryuu_tosshin', 'hoshi_ryuusei'], status: ['isami_mai'] },
  dark:     { phys: ['gabutto_hitokami', 'yami_uchi', 'kuro_hadou'], spec: ['gabutto_hitokami', 'kuro_hadou', 'yami_uchi'], status: ['isami_mai'] },
  steel:    { phys: ['kurogane_tsume', 'hagane_issen', 'kagami_kousen'], spec: ['kurogane_tsume', 'kagami_kousen', 'hagane_issen'], status: ['mamori_kamae'] },
  fairy:    { phys: ['hohoemi_kaze', 'hikari_no_wa', 'hana_fubuki'], spec: ['hohoemi_kaze', 'hikari_no_wa', 'hana_fubuki'], status: ['komorebi', 'mamori_kamae'] },
};

// Map Samplegame moves -> existing 3d-action-game moves (or exact id if already in CUR_MOVES)
function buildLearnset(s: SpeciesData): [number, string][] {
  const sgLearn = learnsetOf(s);
  const phys = s.style === 'physical' || (s.style !== 'special' && s.base[1] >= s.base[3]);
  const kind = phys ? 'phys' : 'spec';
  const t1 = s.types[0];
  const t2 = s.types[1];
  const cov = (s.coverage ?? []).find((c) => c !== t1 && c !== t2 && TYPE_MOVES[c]);

  const pool1 = TYPE_MOVES[t1] ?? TYPE_MOVES.normal;
  const pool2 = t2 ? (TYPE_MOVES[t2] ?? pool1) : (cov ? TYPE_MOVES[cov] : TYPE_MOVES.normal);

  const out: [number, string][] = [];
  const used = new Set<string>();
  const add = (lv: number, mid: string) => {
    if (!CUR_MOVES[mid] || used.has(mid)) return;
    used.add(mid);
    out.push([lv, mid]);
  };

  // Preserve any exact move IDs already present in 3d-action-game
  for (const [lv, mid] of sgLearn) {
    if (CUR_MOVES[mid] && out.length < 2) {
      add(Math.min(lv, 36), mid);
    }
  }

  // Ensure smooth progression from Lv 1 to Lv 38
  add(1, pool1[kind][0]);
  add(7, pool2[kind][0]);
  add(14, pool1[kind][1] ?? pool1[kind][0]);
  add(20, pool1.status[0] ?? 'isami_mai');
  add(26, pool2[kind][1] ?? pool2[kind][0]);
  add(32, pool1[kind][2] ?? pool1[kind][pool1[kind].length - 1]);
  if (pool1[kind][3]) add(38, pool1[kind][3]);
  else if (pool2[kind][2]) add(38, pool2[kind][2]);

  out.sort((a, b) => a[0] - b[0]);
  return out;
}

function buildRide(s: SpeciesData, shape: BodyShape, size: SizeClass): Record<string, unknown> | undefined {
  const bst = s.base.reduce((a, b) => a + b, 0);
  const types = new Set(s.types);
  const art = (s.art || '').toLowerCase();
  const isFinal = !s.evo || s.evo.every((e) => !nonTokoharuIds.has(e.to));
  const explicitlyRide = Boolean(s.ride);

  // Only rideable if Samplegame marks ride:true OR it is a L/XL mountable creature (quadruped/bird/winged_dragon/serpent/water swimmer)
  if (!explicitlyRide && !(isFinal && (size === 'L' || size === 'XL') && bst >= 470)) {
    return undefined;
  }
  if (!explicitlyRide && shape === 'blob') return undefined;
  if (!explicitlyRide && shape === 'biped' && !/\b(horse|centaur|bear|gorilla|yeti|golem|oni|giant)\b/.test(art)) {
    return undefined;
  }

  const spe = s.base[5];
  const spdMult = Number(Math.min(2.35, Math.max(1.50, 1.45 + spe / 160)).toFixed(2));
  const handling = Number(Math.min(0.28, Math.max(0.11, 0.12 + spe / 800)).toFixed(2));
  const seatY = size === 'XL' ? 1.62 : size === 'L' ? 1.32 : 0.98;

  if ((types.has('flying') || (types.has('dragon') && /\b(wing|sky|cloud|soar|fly)\b/.test(art))) && (size === 'L' || size === 'XL' || bst >= 500)) {
    return {
      kind: 'fly',
      speed: spdMult,
      handling,
      jumpVel: 10.0,
      glideFall: 1.0,
      airSpeed: Number((1.28 + spe / 400).toFixed(2)),
      maxAlt: size === 'XL' ? 19 : 15,
      climbSpeed: size === 'XL' ? 7.8 : 6.6,
      water: true,
      seatY,
      seatZ: -0.10,
      feel: `${s.name}の翼で自由に大空を翔ける飛行ライド`,
    };
  }
  if (types.has('flying') || (shape === 'bird' && size === 'M')) {
    return {
      kind: 'glide',
      speed: spdMult,
      handling,
      jumpVel: 10.2,
      glideFall: 1.4,
      airSpeed: 1.32,
      seatY,
      seatZ: -0.08,
      feel: `${s.name}と風に乗って滑空する軽快グライド`,
    };
  }
  if (types.has('water')) {
    return {
      kind: 'water',
      speed: spdMult,
      handling,
      jumpVel: 8.4,
      water: true,
      seatY,
      seatZ: -0.08,
      feel: `${s.name}に乗って水面を自在に渡る水上ライド`,
    };
  }
  return {
    kind: 'land',
    speed: spdMult,
    handling,
    jumpVel: Number(Math.min(11.0, Math.max(7.2, 7.2 + spe / 35)).toFixed(1)),
    seatY,
    seatZ: -0.10,
    feel: `${s.name}の力強い足取りで駆ける陸上ライド`,
  };
}

function resolveEvo(s: SpeciesData): [string, number] | undefined {
  if (!s.evo || s.evo.length === 0) return undefined;
  // Pick first evolution whose target exists in our 294 species roster
  for (const e of s.evo) {
    if (!nonTokoharuIds.has(e.to) && !existingIds.has(e.to)) continue;
    const lv = e.level ?? (e.item ? 28 : e.friendship ? 24 : 30);
    return [e.to, lv];
  }
  return undefined;
}

const catalog = [];
let missingSprites = 0;

for (const { region, data: s } of missing) {
  const frontPath = join(SPRITE_DIR, `${s.id}_front.png`);
  const backPath = join(SPRITE_DIR, `${s.id}_back.png`);
  const hasFront = existsSync(frontPath);
  const hasBack = existsSync(backPath);
  if (!hasFront || !hasBack) missingSprites++;

  const { shape, rigArch, hoverM } = classifyShape(s);
  const { size, heightM } = classifySize(s);
  const attackStyle: 'melee' | 'ranged' =
    s.style === 'special' || (s.style !== 'physical' && s.base[3] > s.base[1]) ? 'ranged' : 'melee';
  const evo = resolveEvo(s);
  const learn = buildLearnset(s);
  const ride = buildRide(s, shape, size);

  catalog.push({
    id: s.id,
    num: s.num,
    name: s.name,
    region,
    types: s.types,
    base: s.base,
    size,
    height_m: heightM,
    shape,
    rig_arch: rigArch,
    hover_m: hoverM,
    attackStyle,
    catchRate: Math.max(12, Math.min(255, s.catchRate)),
    expYield: s.expYield,
    growth: s.growth,
    evo: evo ?? null,
    prevo: s.prevo ?? null,
    learn,
    ride: ride ?? null,
    habitat: s.habitat ?? [],
    rarity: s.rarity ?? 'uncommon',
    dex: s.dex,
    art: s.art,
    frontSprite: frontPath,
    backSprite: backPath,
  });
}

mkdirSync('art/src/phase2', { recursive: true });
writeFileSync('art/src/phase2/catalog_233.json', JSON.stringify(catalog, null, 2) + '\n');

const byRegion: Record<string, number> = {};
const byShape: Record<string, number> = {};
const byArch: Record<string, number> = {};
let rideCount = 0;
for (const c of catalog) {
  byRegion[c.region] = (byRegion[c.region] ?? 0) + 1;
  byShape[c.shape] = (byShape[c.shape] ?? 0) + 1;
  byArch[c.rig_arch] = (byArch[c.rig_arch] ?? 0) + 1;
  if (c.ride) rideCount++;
}

console.log(`Extracted ${catalog.length} missing non-Tokoharu species (missingSprites=${missingSprites})`);
console.log('By region:', byRegion);
console.log('By shape:', byShape);
console.log('By rig_arch:', byArch);
console.log('New rideable species:', rideCount);
console.log('Existing species:', existingIds.size, '-> Total after Phase 2:', existingIds.size + catalog.length);
