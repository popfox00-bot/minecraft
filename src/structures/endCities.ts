// App-side structure suggestions (End Cities, Nether bastions/fortresses):
// which markers count as finds, the current assessment, and the nearest
// suggested places to look.

import type { Dimension } from '../coords';
import type { Marker } from '../model';
import {
  END_CITY,
  END_INNER_RADIUS,
  inEndMiddle,
  NETHER_COMPLEX,
  VILLAGE_CFGS,
  OUTPOST_CFGS,
  MONUMENT_CFGS,
  MANSION_CFGS,
  TEMPLE_CFGS,
  assess,
  candidate,
  coreBox,
  regionOfBlock,
  seedVariants,
  spawnBox,
  type Assessment,
  type Find,
  type PlacementConfig,
  type SeedVariant,
} from './bedrock';

export const END_CITY_CATEGORY = 'end-city';
export const BASTION_CATEGORY = 'bastion';
export const FORTRESS_CATEGORY = 'nether-fortress';

export type KindId = 'end' | 'nether' | 'village' | 'outpost' | 'monument' | 'mansion' | 'temple';

export interface StructureKind {
  id: KindId;
  dim: Dimension;
  /** its grid (the first of `cfgs` where there are hypotheses) */
  cfg: PlacementConfig;
  /** grids to choose between by the finds (Overworld); the one matching every find is used */
  cfgs?: PlacementConfig[];
  /** short name for its tab */
  tab: string;
  /** biome ids (Overworld) where it can be → its type ('' when one kind), or none: it can't be there */
  biomes?: Record<number, string>;
  /** what a search box means */
  boxHint: string;
  /** panel title */
  title: string;
  /** what one structure is called */
  noun: string;
  /** marker category per structure type ('' = untyped) */
  categories: Record<string, string>;
  /** no structures closer than this to 0,0 (End: main island + void ring) */
  innerRadius: number;
  /** where to put the marker for best matching */
  markHint: string;
  /**
   * Whether a spot checked and found empty rules a formula out: yes where every region gets one if the biome allows
   * (villages, monuments, mansions, temples, the Nether); no where a region can be skipped anyway (outposts are rare;
   * an End City needs an island, which isn't known here): there it only comes off the list.
   */
  strictMisses?: boolean;
}

/**
 * A suggested spot checked (kept in Settings, per world): Not found (looked, didn't find it: unsure, so only off the
 * list) or Not here (certain there's none: also evidence against the formulas that put one there).
 */
export interface StructMiss {
  id: string;
  kind: KindId;
  x: number;
  z: number;
  /** when it was checked */
  at: string;
  /** certain there's none here (Not here); unsure (Not found) when false or missing */
  sure?: boolean;
}

const set = (ids: number[], type = '') => Object.fromEntries(ids.map((i) => [i, type])) as Record<number, string>;
// (Overworld biome ids, Java numbering as cubiomes uses: generous, so a real spot isn't ruled out.)
const VILLAGE_BIOMES = [1, 129, 177, 2, 35, 36, 5, 12, 30];
const OUTPOST_BIOMES = [...VILLAGE_BIOMES, 178, 179, 185, 180, 181, 182];

export const KINDS: Record<KindId, StructureKind> = {
  end: {
    id: 'end',
    dim: 'end',
    tab: 'End Cities',
    boxHint: 'Each box is one region of the End City grid. A region holds at most one city, and only inside its box; the shaded core holds it about two times in three. Exact predicted spots unlock once a formula matches a city you have found.',
    cfg: END_CITY,
    title: 'Suggested End Cities',
    noun: 'End City',
    categories: { '': END_CITY_CATEGORY },
    innerRadius: END_INNER_RADIUS,
    markHint: 'at the base of the entrance tower',
  },
  nether: {
    id: 'nether', strictMisses: true,
    dim: 'nether',
    tab: 'Bastions & Fortresses',
    boxHint: 'Each box is one region of the Nether structure grid (480 blocks). A region holds one bastion or fortress, starting inside its box. Exact predicted spots and types unlock once the formula matches a structure you have found.',
    cfg: NETHER_COMPLEX,
    title: 'Suggested Nether structures',
    noun: 'Nether structure',
    categories: { bastion: BASTION_CATEGORY, fortress: FORTRESS_CATEGORY },
    innerRadius: 0,
    markHint: 'near the middle of the bastion, or on a fortress bridge or spawner',
  },
  village: {
    id: 'village', dim: 'overworld', strictMisses: true, tab: 'Villages', cfg: VILLAGE_CFGS[0], cfgs: VILLAGE_CFGS,
    title: 'Suggested villages', noun: 'village', categories: { village: 'village' }, innerRadius: 0,
    biomes: set(VILLAGE_BIOMES, 'village'),
    boxHint: 'Each box is one region of the village grid (544 blocks). A region holds at most one village, starting inside its box, and only where the biome allows one (plains, meadow, desert, savanna, taiga, snowy plains or taiga). Exact spots unlock once a grid matches the villages you have found.',
    markHint: 'at the bell, or the middle of the village',
  },
  outpost: {
    id: 'outpost', dim: 'overworld', tab: 'Outposts', cfg: OUTPOST_CFGS[0], cfgs: OUTPOST_CFGS,
    title: 'Suggested pillager outposts', noun: 'pillager outpost', categories: { outpost: 'pillager-outpost' }, innerRadius: 0,
    biomes: set(OUTPOST_BIOMES, 'outpost'),
    boxHint: 'Each box is one region of a possible outpost grid. Not every region has one (outposts are rare, and stay away from villages); where the biome can\'t have one, the region is skipped. Exact spots unlock once a grid matches the outposts you have found.',
    markHint: 'at the foot of the watchtower',
  },
  monument: {
    id: 'monument', dim: 'overworld', strictMisses: true, tab: 'Monuments', cfg: MONUMENT_CFGS[0], cfgs: MONUMENT_CFGS,
    title: 'Suggested ocean monuments', noun: 'ocean monument', categories: { monument: 'monument' }, innerRadius: 0,
    biomes: set([24, 47, 48, 49, 50], 'monument'),
    boxHint: 'Each box is one region of the monument grid (512 blocks). A region holds at most one monument, in deep ocean only. Exact spots unlock once a grid matches the monuments you have found.',
    markHint: 'at the middle of the monument (its top)',
  },
  mansion: {
    id: 'mansion', dim: 'overworld', strictMisses: true, tab: 'Mansions', cfg: MANSION_CFGS[0], cfgs: MANSION_CFGS,
    title: 'Suggested woodland mansions', noun: 'woodland mansion', categories: { mansion: 'mansion' }, innerRadius: 0,
    biomes: set([29, 186], 'mansion'),
    boxHint: 'Each box is one region of the mansion grid (1280 blocks). A region holds at most one mansion, in a dark forest (or pale garden). Exact spots unlock once a grid matches the mansions you have found.',
    markHint: 'at the front door',
  },
  temple: {
    id: 'temple', dim: 'overworld', strictMisses: true, tab: 'Temples', cfg: TEMPLE_CFGS[0], cfgs: TEMPLE_CFGS,
    title: 'Suggested temples', noun: 'temple', categories: { temple: 'temple' }, innerRadius: 0,
    biomes: { ...set([2], 'desert_pyramid'), ...set([21, 168], 'jungle_temple'), ...set([6, 184], 'witch_hut'), ...set([12, 30, 179], 'igloo') },
    boxHint: 'Each box is one region of the temple grid (512 blocks). A region holds at most one, and the biome there picks which: a desert pyramid in desert, a jungle temple in jungle, a witch hut in swamp, an igloo in snowy plains or taiga. Exact spots unlock once a grid matches the temples you have found.',
    markHint: 'at its middle (for a pyramid, the top of the middle)',
  },
};

/** Kinds shown on a dimension's tab (the first is the default). */
export const KINDS_BY_DIM: Record<Dimension, StructureKind[]> = {
  overworld: [KINDS.village, KINDS.outpost, KINDS.monument, KINDS.mansion, KINDS.temple],
  nether: [KINDS.nether],
  end: [KINDS.end],
};

/** The kind for a dimension: `prev` if it belongs there, else the dimension's first. */
export function kindForDim(dim: Dimension, prev?: StructureKind): StructureKind {
  return prev && prev.dim === dim ? prev : KINDS_BY_DIM[dim][0];
}

export const TYPE_LABEL: Record<string, string> = {
  bastion: 'Bastion', fortress: 'Fortress', '': 'End City', village: 'Village', outpost: 'Pillager outpost', monument: 'Ocean monument',
  mansion: 'Woodland mansion', temple: 'Temple', desert_pyramid: 'Desert pyramid', jungle_temple: 'Jungle temple', witch_hut: 'Witch hut', igloo: 'Igloo',
};

function typeOfCategory(kind: StructureKind, categoryId: string): string | null {
  for (const [type, cat] of Object.entries(kind.categories)) if (cat === categoryId) return type;
  return null;
}

/** Found/looted/built markers of this kind's categories, in its dimension, are evidence; planned ones are not. */
export function structureFinds(kind: StructureKind, markers: Marker[]): (Find & { marker: Marker })[] {
  const out: (Find & { marker: Marker })[] = [];
  for (const m of markers) {
    if (m.dim !== kind.dim || m.status === 'planned') continue;
    const type = typeOfCategory(kind, m.categoryId);
    if (type === null) continue;
    out.push({ id: m.id, x: m.x, z: m.z, type: type || undefined, marker: m });
  }
  return out;
}

/** @deprecated kept for the End-only callers */
export function endCityFinds(markers: Marker[]): Marker[] {
  return structureFinds(KINDS.end, markers).map((f) => f.marker);
}

export interface Suggestion {
  kind: 'predicted' | 'box';
  rx: number;
  rz: number;
  x: number;
  z: number;
  dist: number;
  /** bastion / fortress for shared grids (exact predictions only) */
  type: string | null;
}

export interface EndCityState {
  kind: StructureKind;
  /** the grid in use (of the kind's hypotheses: the one matching the finds, else the first) */
  cfg: PlacementConfig;
  assessment: Assessment;
  /** variant used for exact pins, or null when pins are hidden */
  pinVariant: SeedVariant | null;
  /** pins shown although they have not matched anything yet */
  unverified: boolean;
  /** regions that already contain a marked structure (found or planned) */
  marked: Set<string>;
  /** spots of this kind checked and found empty */
  misses: StructMiss[];
  /** the seed formula another kind has settled (used here too), with which kind settled it */
  learned: { variant: SeedVariant; from: StructureKind } | null;
}

export const regionKey = (rx: number, rz: number) => `${rx},${rz}`;

/**
 * The seed formula (how the 64-bit seed becomes Bedrock's 32-bit one) is the same for every structure: once one kind
 * has settled it (likely or confirmed by its finds), the others use it too. → that formula and the kind, or null.
 */
export function learnedFormula(seed: string, markers: Marker[], misses: StructMiss[] = [], except?: StructureKind): { variant: SeedVariant; from: StructureKind } | null {
  let best: { variant: SeedVariant; from: StructureKind; coincidence: number } | null = null;
  for (const k of Object.values(KINDS)) {
    if (k === except) continue;
    const finds = structureFinds(k, markers); if (!finds.length) continue;
    const km = misses.filter((m) => m.kind === k.id && m.sure);
    for (const cfg of k.cfgs ?? [k.cfg]) {
      const a = assess(cfg, seed, finds, { misses: km, strictMisses: k.strictMisses });
      const c = Math.min(1, a.coincidence * (k.cfgs?.length ?? 1));
      if (a.best && a.best.matches === finds.length && c <= 1 / 20 && (!best || c < best.coincidence)) best = { variant: a.best.variant, from: k, coincidence: c };
    }
  }
  return best ? { variant: best.variant, from: best.from } : null;
}

export function structureState(kind: StructureKind, seed: string, markers: Marker[], showUnverified: boolean, allMisses: StructMiss[] = []): EndCityState {
  const finds = structureFinds(kind, markers);
  const misses = allMisses.filter((m) => m.kind === kind.id);
  const learned = learnedFormula(seed, markers, allMisses, kind);
  // (Only a spot you're sure has none counts against a formula; one just not found only comes off the list.)
  const opts = { variants: learned ? [learned.variant] : undefined, misses: misses.filter((m) => m.sure), strictMisses: kind.strictMisses };
  // (Several grids to choose from: the one that matches every find, the least likely by chance; the chance
  // of a coincidence counts every grid tried.)
  const cfgs = kind.cfgs ?? [kind.cfg];
  const tried = cfgs.map((cfg) => ({ cfg, a: assess(cfg, seed, finds, opts) }));
  const ok = tried.filter((t) => t.a.best && t.a.best.matches === finds.length && finds.length > 0).sort((x, y) => x.a.coincidence - y.a.coincidence);
  const pick = ok[0] ?? tried[0];
  const cfg = pick.cfg;
  let assessment = pick.a;
  if (ok.length && cfgs.length > 1) {
    const coincidence = Math.min(1, assessment.coincidence * cfgs.length);
    assessment = { ...assessment, coincidence, confidence: coincidence > 1 / 20 ? 'possible' : coincidence > 1 / 1000 ? 'likely' : 'confirmed' };
  }
  const trusted = assessment.confidence === 'possible' || assessment.confidence === 'likely' || assessment.confidence === 'confirmed';
  let pinVariant: SeedVariant | null = null;
  let unverified = false;
  if (trusted && assessment.best) pinVariant = assessment.best.variant;
  else if (showUnverified && assessment.confidence !== 'mismatch') {
    // (The formula another kind settled; else the first not ruled out by a spot found empty.)
    pinVariant = learned?.variant ?? assessment.left?.[0] ?? seedVariants(seed)[0];
    unverified = true;
  }
  const marked = new Set<string>();
  const cats = new Set(Object.values(kind.categories));
  for (const m of markers) {
    if (!cats.has(m.categoryId) || m.dim !== kind.dim) continue;
    const r = regionOfBlock(cfg, m.x, m.z);
    marked.add(regionKey(r.rx, r.rz));
  }
  return { kind, cfg, assessment, pinVariant, unverified, marked, misses, learned };
}

/** End-only convenience (used by older callers/tests). */
export function endCityState(seed: string, markers: Marker[], showUnverified: boolean): EndCityState {
  return structureState(KINDS.end, seed, markers, showUnverified, []);
}

/** Regions that cannot hold a structure (End: main island and the empty ring around it). */
export function regionTooClose(kind: StructureKind, rx: number, rz: number, cfg = kind.cfg): boolean {
  if (!kind.innerRadius) return false;
  // (The whole box inside the empty middle square.)
  const b = spawnBox(cfg, rx, rz);
  return inEndMiddle(b.x0, b.z0, kind.innerRadius) && inEndMiddle(b.x1, b.z1, kind.innerRadius);
}

/** Whether a spot (region rx, rz) was checked and found empty: the same spot, or anywhere in a search box's region. */
export function isMissed(state: Pick<EndCityState, 'cfg' | 'misses'>, rx: number, rz: number, x: number, z: number, sk: Suggestion['kind']): boolean {
  const near = Math.max(state.cfg.tolerance * 2, 32);
  return state.misses.some((m) => { const r = regionOfBlock(state.cfg, m.x, m.z); return r.rx === rx && r.rz === rz && (sk === 'box' || Math.hypot(m.x - x, m.z - z) <= near); });
}

/** Nearest places to look, skipping regions that already have a marked structure. */
export function suggestions(state: EndCityState, origin: { x: number; z: number }, count = 10, maxRings = 12): Suggestion[] {
  const { kind, cfg } = state;
  const w = cfg.spacing * 16;
  const o = regionOfBlock(cfg, origin.x, origin.z);
  const core = coreBox(cfg);
  const out: Suggestion[] = [];
  for (let r = 0; r <= maxRings; r++) {
    for (let rz = o.rz - r; rz <= o.rz + r; rz++)
      for (let rx = o.rx - r; rx <= o.rx + r; rx++) {
        if (Math.max(Math.abs(rx - o.rx), Math.abs(rz - o.rz)) !== r) continue;
        if (regionTooClose(kind, rx, rz, cfg) || state.marked.has(regionKey(rx, rz))) continue;
        let p: { x: number; z: number; type: string | null };
        let sk: Suggestion['kind'];
        if (state.pinVariant) {
          p = candidate(cfg, state.pinVariant.seed32, rx, rz);
          sk = 'predicted';
        } else {
          const b = spawnBox(cfg, rx, rz, core.inset);
          p = { x: Math.round((b.x0 + b.x1) / 2), z: Math.round((b.z0 + b.z1) / 2), type: null };
          sk = 'box';
        }
        // End: nothing inside the empty middle square (1,000 × 1,000 round the main island)
        if (kind.innerRadius && inEndMiddle(p.x, p.z, kind.innerRadius)) continue;
        // (Checked and found empty: off the list.)
        if (isMissed(state, rx, rz, p.x, p.z, sk)) continue;
        out.push({ kind: sk, rx, rz, x: p.x, z: p.z, type: p.type, dist: Math.hypot(p.x - origin.x, p.z - origin.z) });
      }
    const ringEdge = r * w;
    const sorted = [...out].sort((a, b) => a.dist - b.dist);
    if (sorted.length >= count && sorted[count - 1].dist <= ringEdge) return sorted.slice(0, count);
  }
  return out.sort((a, b) => a.dist - b.dist).slice(0, count);
}
