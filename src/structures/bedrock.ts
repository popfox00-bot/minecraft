// Experimental Bedrock structure placement (End Cities first).
//
// Sources (both public reverse-engineering projects):
//  * bedrock-dev/MCBEStructureFinder (structure.h, be_finder.cpp, be_random.cpp):
//    region seed, MT19937 first-n outputs, END_CITY = {spacing 20, range 9,
//    salt 10387313, 4 draws => triangular offset}. Its README marks End City
//    as unfinished, and it predates 64-bit seeds.
//  * Earthcomputer/bedrockified (BedrockRandom, SharedSeedRandom): Bedrock's
//    RNG is MT19937 with 32-bit seeds; nextInt(n) = unsigned % n.
//
// Nothing here is trusted until it matches the user's own found markers:
// see verify(). Several 64-bit -> 32-bit seed reductions are offered as
// hypotheses because which one current Bedrock uses is unknown.

/** First `n` outputs of MT19937 seeded with init_genrand(seed) (same as C++ std::mt19937). */
export function mtFirst(seed: number, n: number): number[] {
  // Only the first n+1 state words and words 397..397+n are needed for the
  // first n outputs (same shortcut as MCBEStructureFinder's mt_n_get).
  const init = (prev: number, i: number) => (Math.imul(0x6c078965, (prev ^ (prev >>> 30)) >>> 0) + i) >>> 0;
  const head = new Array<number>(n + 1);
  head[0] = seed >>> 0;
  for (let i = 1; i <= n; i++) head[i] = init(head[i - 1], i);
  let t = head[n];
  for (let i = n; i < 397; i++) t = init(t, i + 1);
  const tail = new Array<number>(n + 1);
  tail[0] = t;
  for (let i = 1; i <= n; i++) tail[i] = init(tail[i - 1], i + 397);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const y0 = ((head[i] & 0x80000000) | (head[i + 1] & 0x7fffffff)) >>> 0;
    let y = (y0 >>> 1) ^ tail[i];
    if (y0 & 1) y ^= 0x9908b0df;
    y >>>= 0;
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    y ^= y >>> 18;
    out.push(y >>> 0);
  }
  return out;
}

export interface PlacementConfig {
  id: string;
  label: string;
  /** region size in chunks */
  spacing: number;
  /** offsets are 0..range-1 chunks */
  range: number;
  salt: number;
  /** average two draws per axis (centre-weighted) */
  triangular: boolean;
  /** placement point inside the start chunk */
  blockOffset: number;
  /** blocks between a found marker and a prediction that still count as a match */
  tolerance: number;
  /** structure type from the region's RNG draws (structures sharing one grid) */
  typeOf?: (mt: number[]) => string;
  /** how often each type is chosen (for the coincidence maths) */
  typeProb?: Record<string, number>;
}

export const END_CITY: PlacementConfig = {
  id: 'end-city',
  label: 'End City',
  spacing: 20,
  range: 9,
  salt: 10387313,
  triangular: true,
  blockOffset: 8,
  tolerance: 20,
};

/**
 * Bastions and Nether Fortresses share one grid. MCBEStructureFinder lists
 * {spacing 30, range 26, salt 430084232} with a third draw choosing the type
 * (mt % 6 >= 2 => bastion); its Nether code is commented out. Tested against
 * real finds on this seed, the Java salt 30084232 with uniform offsets is the
 * variant that matches (430084232 looks like a typo), so that is used here.
 */
export const NETHER_COMPLEX: PlacementConfig = {
  id: 'nether',
  label: 'Nether structure',
  spacing: 30,
  range: 26,
  salt: 30084232,
  triangular: false,
  blockOffset: 8,
  // fortresses sprawl: a blaze spawner room can be far from the start piece
  tolerance: 48,
  typeOf: (mt) => (mt[2] % 6 >= 2 ? 'bastion' : 'fortress'),
  typeProb: { bastion: 4 / 6, fortress: 2 / 6 },
};

/** Java's 64-bit region seed formula, truncated to 32 bits (identical constants in Bedrock). */
export function regionSeed(seed32: number, salt: number, rx: number, rz: number): number {
  // 341873128712 mod 2^32 = -1724254968, 132897987541 mod 2^32 = -245998635
  return (Math.imul(rx, -1724254968) + Math.imul(rz, -245998635) + seed32 + salt) >>> 0;
}

export interface SeedVariant {
  id: string;
  label: string;
  seed32: number;
}

/** Ways a 64-bit world seed could be reduced to Bedrock's 32-bit structure seed. */
export function seedVariants(seed: string): SeedVariant[] {
  const v = BigInt.asUintN(64, BigInt(seed));
  const lo = Number(v & 0xffffffffn);
  const hi = Number(v >> 32n);
  return [
    { id: 'low32', label: 'low 32 bits of the seed', seed32: lo },
    { id: 'high32', label: 'high 32 bits of the seed', seed32: hi },
    { id: 'xor32', label: 'high XOR low 32 bits', seed32: (hi ^ lo) >>> 0 },
  ];
}

const floorDiv = (a: number, b: number) => Math.floor(a / b);

/** Start chunk (and type, for shared grids) of the structure attempt in region (rx, rz). */
export function candidateChunk(cfg: PlacementConfig, seed32: number, rx: number, rz: number): { cx: number; cz: number; type: string | null } {
  const offsetDraws = cfg.triangular ? 4 : 2;
  const mt = mtFirst(regionSeed(seed32, cfg.salt, rx, rz), offsetDraws + (cfg.typeOf ? 1 : 0));
  const r = mt.map((x) => x % cfg.range);
  const ox = cfg.triangular ? Math.floor((r[0] + r[1]) / 2) : r[0];
  const oz = cfg.triangular ? Math.floor((r[2] + r[3]) / 2) : r[1];
  const type = cfg.typeOf ? cfg.typeOf(cfg.triangular ? [mt[0], mt[1], mt[4]] : mt) : null;
  return { cx: rx * cfg.spacing + ox, cz: rz * cfg.spacing + oz, type };
}

export function candidate(cfg: PlacementConfig, seed32: number, rx: number, rz: number): { x: number; z: number; type: string | null } {
  const { cx, cz, type } = candidateChunk(cfg, seed32, rx, rz);
  return { x: cx * 16 + cfg.blockOffset, z: cz * 16 + cfg.blockOffset, type };
}

export function candidateBlock(cfg: PlacementConfig, seed32: number, rx: number, rz: number): { x: number; z: number } {
  const { x, z } = candidate(cfg, seed32, rx, rz);
  return { x, z };
}

export function regionOfBlock(cfg: PlacementConfig, x: number, z: number): { rx: number; rz: number } {
  return { rx: floorDiv(floorDiv(x, 16), cfg.spacing), rz: floorDiv(floorDiv(z, 16), cfg.spacing) };
}

/** Block-space box where region (rx, rz)'s structure can start (independent of the RNG). */
export function spawnBox(cfg: PlacementConfig, rx: number, rz: number, inset = 0): { x0: number; z0: number; x1: number; z1: number } {
  const x0 = (rx * cfg.spacing + inset) * 16;
  const z0 = (rz * cfg.spacing + inset) * 16;
  const size = (cfg.range - 2 * inset) * 16;
  return { x0, z0, x1: x0 + size, z1: z0 + size };
}

/**
 * The "most likely" inner box: with two averaged draws, offsets 2..range-3
 * hold most of the probability. Returns the inset and the probability that a
 * structure lands inside it.
 */
export function coreBox(cfg: PlacementConfig): { inset: number; probability: number } {
  if (!cfg.triangular) return { inset: 0, probability: 1 };
  const inset = 2;
  let p = 0;
  for (let a = 0; a < cfg.range; a++)
    for (let b = 0; b < cfg.range; b++) {
      const o = Math.floor((a + b) / 2);
      if (o >= inset && o <= cfg.range - 1 - inset) p++;
    }
  const axis = p / (cfg.range * cfg.range);
  return { inset, probability: axis * axis };
}

// ---- verification against the user's finds ------------------------------------

/** End City match tolerance (marker at the base of the entrance tower). */
export const MATCH_TOLERANCE = END_CITY.tolerance;

export interface Find {
  id: string;
  x: number;
  z: number;
  /** structure type for shared grids (bastion / fortress) */
  type?: string;
}

export interface FindCheck {
  id: string;
  x: number;
  z: number;
  type?: string;
  /** nearest prediction under this variant, and distance to it */
  predicted: { x: number; z: number; type: string | null };
  dist: number;
  /** close enough, and the right type where types apply */
  match: boolean;
  /** inside (or within tolerance of) a region's possible spawn box */
  inGrid: boolean;
}

export interface VariantResult {
  variant: SeedVariant;
  checks: FindCheck[];
  matches: number;
  /** spots checked and found empty where this formula predicts a structure */
  against: number;
}

export function checkFind(cfg: PlacementConfig, seed32: number, f: Find): FindCheck {
  const { rx, rz } = regionOfBlock(cfg, f.x, f.z);
  let best: FindCheck['predicted'] = { x: 0, z: 0, type: null };
  let dist = Infinity;
  let inGrid = false;
  const tol = cfg.tolerance;
  for (let dz = -1; dz <= 1; dz++)
    for (let dx = -1; dx <= 1; dx++) {
      const p = candidate(cfg, seed32, rx + dx, rz + dz);
      const d = Math.hypot(p.x - f.x, p.z - f.z);
      if (d < dist) {
        dist = d;
        best = p;
      }
      const b = spawnBox(cfg, rx + dx, rz + dz);
      if (f.x >= b.x0 - tol && f.x < b.x1 + tol && f.z >= b.z0 - tol && f.z < b.z1 + tol) inGrid = true;
    }
  const typeOk = !cfg.typeOf || !f.type || best.type === f.type;
  return { id: f.id, x: f.x, z: f.z, type: f.type, predicted: best, dist, match: dist <= tol && typeOk, inGrid };
}

export function verify(cfg: PlacementConfig, seed: string, finds: Find[], variants = seedVariants(seed), misses: Find[] = []): VariantResult[] {
  return variants
    .map((variant) => {
      const checks = finds.map((f) => checkFind(cfg, variant.seed32, f));
      // (A spot checked and found empty, where this formula puts a structure: against it.)
      const against = misses.filter((m) => { const c = checkFind(cfg, variant.seed32, { ...m, type: undefined }); return c.dist <= cfg.tolerance; }).length;
      return { variant, checks, matches: checks.filter((c) => c.match).length, against };
    })
    .sort((a, b) => b.matches - a.matches || a.against - b.against);
}

export type Confidence = 'none' | 'possible' | 'likely' | 'confirmed' | 'mismatch';

/** Distribution of a placement offset along one axis (index = chunks). */
function offsetDist(cfg: PlacementConfig): number[] {
  const d = new Array<number>(cfg.range).fill(0);
  if (!cfg.triangular) return d.map(() => 1 / cfg.range);
  for (let a = 0; a < cfg.range; a++) for (let b = 0; b < cfg.range; b++) d[Math.floor((a + b) / 2)] += 1 / (cfg.range * cfg.range);
  return d;
}

/**
 * Probability that a wrong formula still "matches" one find by luck: the
 * chance that two independent placements in the same region land within
 * MATCH_TOLERANCE of each other.
 */
export function chanceMatch(cfg: PlacementConfig, tol = cfg.tolerance): number {
  const d = offsetDist(cfg);
  const diff = new Map<number, number>();
  for (let a = 0; a < d.length; a++) for (let b = 0; b < d.length; b++) diff.set(a - b, (diff.get(a - b) ?? 0) + d[a] * d[b]);
  let p = 0;
  for (const [dx, px] of diff) for (const [dz, pz] of diff) if (16 * Math.hypot(dx, dz) <= tol) p += px * pz;
  return p;
}

export interface Assessment {
  finds: number;
  /** variant whose predictions are shown, if any */
  best: VariantResult | null;
  confidence: Confidence;
  /** chance that the matches are a coincidence (all variants considered) */
  coincidence: number;
  /** every find sits in the predicted grid boxes */
  gridOk: boolean;
  outsideGrid: FindCheck[];
  /** seed formulas ruled out by spots found empty */
  ruledOut?: number;
  /** (no finds yet) the formulas still in play */
  left?: SeedVariant[];
}

/**
 * Exact predictions are trusted only when one seed variant matches every
 * find. Confidence comes from how unlikely that is by chance:
 * possible > 1 in 20, likely > 1 in 1000, confirmed below that.
 */
export interface AssessOptions {
  /** the seed formulas still in play (one, once another structure kind has settled it) */
  variants?: SeedVariant[];
  /** spots checked and found empty */
  misses?: Find[];
  /** whether an empty spot rules a formula out (every region gets one where the biome allows), or only counts */
  strictMisses?: boolean;
}

export function assess(cfg: PlacementConfig, seed: string, finds: Find[], opts: AssessOptions = {}): Assessment {
  const strict = opts.strictMisses ?? false;
  const all = verify(cfg, seed, finds, opts.variants ?? seedVariants(seed), opts.misses ?? []);
  // (Ruled out by a spot found empty: not in play at all.)
  const results = strict ? all.filter((r) => r.against === 0) : all;
  if (!results.length) return { finds: finds.length, best: all[0] ?? null, confidence: finds.length ? 'mismatch' : 'none', coincidence: 1, gridOk: true, outsideGrid: [], ruledOut: all.length };
  const gridChecks = results[0]?.checks ?? [];
  const outsideGrid = gridChecks.filter((c) => !c.inGrid);
  const ruledOut = all.length - results.length;
  if (!finds.length) return { finds: 0, best: null, confidence: 'none', coincidence: 1, gridOk: true, outsideGrid: [], ruledOut, left: results.map((r) => r.variant) };
  const perfect = results.filter((r) => r.matches === finds.length);
  if (!perfect.length) {
    return { finds: finds.length, best: results[0], confidence: 'mismatch', coincidence: 1, gridOk: !outsideGrid.length, outsideGrid, ruledOut };
  }
  // per find: landing within tolerance by luck, times guessing its type by luck
  const pDist = chanceMatch(cfg);
  const perFind = finds.map((f) => pDist * (cfg.typeProb && f.type ? cfg.typeProb[f.type] ?? 1 : 1));
  const coincidence = Math.min(1, results.length * perFind.reduce((a, b) => a * b, 1));
  const confidence: Confidence = coincidence > 1 / 20 ? 'possible' : coincidence > 1 / 1000 ? 'likely' : 'confirmed';
  return { finds: finds.length, best: perfect[0], confidence, coincidence, gridOk: !outsideGrid.length, outsideGrid, ruledOut };
}

/** Regions (rx, rz) whose spawn box intersects a block-space rectangle. */
export function regionsIn(cfg: PlacementConfig, x0: number, z0: number, x1: number, z1: number): { rx: number; rz: number }[] {
  const w = cfg.spacing * 16;
  const out: { rx: number; rz: number }[] = [];
  for (let rz = floorDiv(z0, w); rz <= floorDiv(z1, w); rz++)
    for (let rx = floorDiv(x0, w); rx <= floorDiv(x1, w); rx++) out.push({ rx, rz });
  return out;
}

/** End Cities never generate on or near the main island: nothing inside the 1,000 × 1,000-block square round 0, 0
 * (from −1,000 to 1,000 on both axes; the void and the main island). */
export const END_INNER_RADIUS = 1000;
/** Whether a point is inside the End's empty middle square. */
export const inEndMiddle = (x: number, z: number, half = END_INNER_RADIUS) => Math.abs(x) < half && Math.abs(z) < half;

// ---- Overworld structures -------------------------------------------------------
//
// Bedrock's Overworld grids, as hypotheses. Each structure gets the region sizes reported for Bedrock by
// MCBEStructureFinder (and Java's where Bedrock's are unknown), with both offset kinds (uniform, or the
// average of two draws). The user's finds decide which, if any, holds (see structureState): until one matches
// every find, only the search boxes show. Biomes are checked too: the Overworld biome map matches Bedrock.

const ow = (id: string, label: string, spacing: number, range: number, salt: number, triangular: boolean, tolerance: number): PlacementConfig =>
  ({ id: `${id}-${spacing}-${triangular ? 'tri' : 'uni'}`, label: `${label} (${spacing}-chunk regions, ${triangular ? 'centre-weighted' : 'uniform'})`, spacing, range, salt, triangular, blockOffset: 8, tolerance });
const both = (id: string, label: string, spacing: number, range: number, salt: number, tolerance: number) =>
  [ow(id, label, spacing, range, salt, true, tolerance), ow(id, label, spacing, range, salt, false, tolerance)];

/** Villages: Bedrock 34-chunk regions, offsets 0–25. Mark the bell (or the middle). */
export const VILLAGE_CFGS = both('village', 'Village', 34, 26, 10387312, 64);
/** Pillager outposts: Bedrock's rarer 80-chunk grid, or Java's 32. */
export const OUTPOST_CFGS = [...both('outpost', 'Pillager outpost', 80, 56, 165745296, 24), ...both('outpost', 'Pillager outpost', 32, 24, 165745296, 24)];
/** Ocean monuments: 32-chunk regions, offsets 0–26. */
export const MONUMENT_CFGS = both('monument', 'Ocean monument', 32, 27, 10387313, 32);
/** Woodland mansions: 80-chunk regions, offsets 0–59. */
export const MANSION_CFGS = both('mansion', 'Woodland mansion', 80, 60, 10387319, 40);
/** Temples (desert pyramid, jungle temple, witch hut, igloo): one shared grid, the biome picks which. */
export const TEMPLE_CFGS = both('temple', 'Temple', 32, 24, 14357617, 16);
