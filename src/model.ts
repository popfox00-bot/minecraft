import type { Dimension } from './coords';
import type { IconName } from './icons';

export type Status = 'planned' | 'fresh' | 'found' | 'looted' | 'built';
export const STATUSES: Status[] = ['planned', 'fresh', 'found', 'looted', 'built'];
/** What each status means, as shown (Fresh: found and untouched; Looted: its chests taken). */
export const STATUS_LABEL: Record<Status, string> = { planned: 'Planned', fresh: 'Fresh (untouched)', found: 'Found', looted: 'Looted', built: 'Built' };

/**
 * A structure's variants, per category: which kind of it this one is (an End City with a ship or without, a bastion's
 * layout, a village's biome…). Optional on a marker; none for categories without variants.
 */
export const VARIANTS: Record<string, [string, string][]> = {
  'end-city': [['plain', 'End City'], ['ship', 'End City with ship']],
  spawner: [['zombie', 'Zombie spawner'], ['skeleton', 'Skeleton spawner'], ['spider', 'Spider spawner'], ['cave-spider', 'Cave spider spawner'], ['silverfish', 'Silverfish spawner'], ['trial', 'Trial spawner'], ['blaze', 'Blaze spawner'], ['magma-cube', 'Magma cube spawner']],
  bastion: [['bridge', 'Bridge'], ['hoglin-stables', 'Hoglin stables'], ['housing', 'Housing units'], ['treasure', 'Treasure room']],
  'nether-fortress': [['plain', 'Nether fortress'], ['blaze', 'With blaze spawner'], ['wart', 'With nether wart']],
  village: [['plains', 'Plains village'], ['desert', 'Desert village'], ['savanna', 'Savanna village'], ['taiga', 'Taiga village'], ['snowy', 'Snowy village'], ['abandoned', 'Abandoned (zombie) village']],
  temple: [['desert-pyramid', 'Desert pyramid'], ['jungle-temple', 'Jungle temple'], ['witch-hut', 'Witch hut'], ['igloo', 'Igloo'], ['igloo-basement', 'Igloo with basement']],
  'pillager-outpost': [['plain', 'Pillager outpost'], ['iron-golem', 'With caged iron golem']],
  monument: [['plain', 'Ocean monument']],
  mansion: [['plain', 'Woodland mansion']],
  'ancient-city': [['plain', 'Ancient city']],
  'trial-chamber': [['plain', 'Trial chamber'], ['ominous', 'With ominous vaults']],
  stronghold: [['plain', 'Stronghold'], ['portal', 'Portal room found'], ['library', 'Library found']],
  shipwreck: [['sunk', 'Sunk (underwater)'], ['beached', 'Beached'], ['upright', 'Upright'], ['sideways', 'On its side'], ['upside-down', 'Upside down']],
  'ruined-portal': [['standard', 'Standard'], ['giant', 'Giant'], ['buried', 'Buried'], ['underwater', 'Underwater'], ['jungle', 'Jungle'], ['desert', 'Desert'], ['mountain', 'Mountain'], ['nether', 'In the Nether']],
  'ocean-ruins': [['warm', 'Warm (sandstone)'], ['cold', 'Cold (stone brick)'], ['large', 'Large']],
  'trail-ruins': [['plain', 'Trail ruins']],
  mineshaft: [['normal', 'Mineshaft'], ['badlands', 'Badlands (mesa) mineshaft']],
  'buried-treasure': [['plain', 'Buried treasure']],
};
/**
 * Which dimensions each built-in category belongs in (where that thing can be): the category lists show only those
 * for the dimension at hand. Categories you make yourself (and Base, Portal, Farm, Point of Interest) are in all three.
 */
export const CATEGORY_DIMS: Record<string, Dimension[]> = {
  spawner: ['overworld', 'nether'],
  village: ['overworld'], 'trial-chamber': ['overworld'], 'ancient-city': ['overworld'], stronghold: ['overworld'],
  monument: ['overworld'], mansion: ['overworld'], 'pillager-outpost': ['overworld'], temple: ['overworld'],
  shipwreck: ['overworld'], 'ocean-ruins': ['overworld'], 'trail-ruins': ['overworld'], mineshaft: ['overworld'], 'buried-treasure': ['overworld'],
  'ruined-portal': ['overworld', 'nether'],
  bastion: ['nether'], 'nether-fortress': ['nether'],
  'end-city': ['end'],
};
/** Whether a category belongs in a dimension. */
export const categoryInDim = (categoryId: string, dim: Dimension) => !CATEGORY_DIMS[categoryId] || CATEGORY_DIMS[categoryId].includes(dim);

/** Variants found only in some dimensions (spawners: the Overworld's mobs, the Nether's blaze and magma cube). */
export const VARIANT_DIMS: Record<string, Record<string, Dimension[]>> = {
  spawner: { zombie: ['overworld'], skeleton: ['overworld'], spider: ['overworld'], 'cave-spider': ['overworld'], silverfish: ['overworld'], trial: ['overworld'], blaze: ['nether'], 'magma-cube': ['nether'] },
};
/** A category's variants in a dimension. */
export const variantsIn = (categoryId: string, dim: Dimension) => (VARIANTS[categoryId] ?? []).filter(([v]) => !VARIANT_DIMS[categoryId]?.[v] || VARIANT_DIMS[categoryId][v].includes(dim));
/** The variant chosen at first (a Nether spawner: blaze, the most common there), or ''. */
export const defaultVariant = (categoryId: string, dim: Dimension) => (categoryId === 'spawner' && dim === 'nether' ? 'blaze' : '');

/** An End City's houses (towers with rooms), as counted in game. */
export const HOUSE_COUNTS = [1, 2, 3, 4, 5];
const housesLabel = (n: number) => `${n >= 5 ? '5+' : n} House${n === 1 ? '' : 's'}`;

/** A marker's details in words: its variant, or for an End City its houses and ship ('' when none). */
export function markerDetail(m: Pick<Marker, 'categoryId' | 'variant' | 'houses'>): string {
  if (m.categoryId === 'end-city') return [m.houses ? housesLabel(m.houses) : '', m.variant === 'ship' ? 'with Ship' : ''].filter(Boolean).join(' · ');
  return variantLabel(m.categoryId, m.variant);
}
/**
 * A name made from what was entered: "Zombie Spawner", "Desert Village", "Bastion · Bridge", "End City · 2 Houses ·
 * with Ship"; the category's name when nothing more is known.
 */
export function autoMarkerName(categoryName: string, m: Pick<Marker, 'categoryId' | 'variant' | 'houses'>): string {
  const title = (t: string) => t.replace(/\b\p{Ll}/gu, (c) => c.toUpperCase());
  if (m.categoryId === 'end-city') { const d = markerDetail(m); return d ? `End City · ${d}` : 'End City'; }
  const v = variantLabel(m.categoryId, m.variant);
  if (!v) return categoryName;
  const head = categoryName.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
  return head.some((w) => v.toLowerCase().includes(w)) ? title(v) : `${categoryName} · ${v}`;
}
/** `base`, or "base (1)", "base (2)"… the first not already taken by another marker. */
export function uniqueName(base: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map((n) => n.trim().toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  for (let i = 1; ; i++) if (!used.has(`${base} (${i})`.toLowerCase())) return `${base} (${i})`;
}

/** A marker's variant shown (or ''). */
export const variantLabel = (categoryId: string, variant?: string) => (variant && VARIANTS[categoryId]?.find(([v]) => v === variant)?.[1]) || '';

export interface Marker {
  id: string;
  name: string;
  categoryId: string;
  x: number;
  y: number | null;
  z: number;
  dim: Dimension;
  notes: string;
  status: Status;
  /** which kind of the structure it is (VARIANTS), if chosen */
  variant?: string;
  /** an End City's houses, as counted (5: five or more) */
  houses?: number;
  /** its name made from its details (it follows them until you type your own) */
  autoName?: boolean;
  /** ISO timestamp */
  createdAt: string;
  /** Show this marker's linked portal position in the other dimension. */
  showLinked: boolean;
  /** ISO timestamp of the last edit (sync metadata; absent in export files) */
  updatedAt?: string;
}

export interface Category {
  id: string;
  name: string;
  color: string;
  icon: IconName;
  visible: boolean;
  order: number;
  /** ISO timestamp of the last edit (sync metadata; absent in export files) */
  updatedAt?: string;
}

export interface MeasurePoint {
  x: number;
  z: number;
  y?: number | null;
}

export interface Measure {
  dim: Dimension;
  a: MeasurePoint;
  b: MeasurePoint;
}

export interface Settings {
  seed: string;
  /** cubiomes MCVersion enum value; 0 = newest supported */
  mc: number;
  theme: 'light' | 'dark' | 'system';
  chunkGrid: boolean;
  regionGrid: boolean;
  /** marker id used as distance reference; null = first Base marker */
  referenceId: string | null;
  dim: Dimension;
  measure: Measure | null;
  view: { x: number; z: number; zoom: number } | null;
  /** when seed/version last changed (they sync across devices) */
  sharedUpdatedAt: string;
  /** structure prediction layers (End tab) */
  structBoxes: boolean;
  structPins: boolean;
  /** show exact predictions even before they match any find */
  structUnverified: boolean;
  /** shade Bedrock slime chunks on the Overworld map */
  slimeChunks: boolean;
  /** suggested structure spots checked and found empty (evidence against a formula; off the list) */
  structMisses: { id: string; kind: string; x: number; z: number; at: string; sure?: boolean }[];
  /** where you are, per dimension: the structure lists sort by nearest to it (else the map centre) */
  structHere: Partial<Record<Dimension, { x: number; z: number }>>;
}

export const DEFAULT_SEED = '-2829401596156382806';

export const DEFAULT_SETTINGS: Settings = {
  seed: DEFAULT_SEED,
  mc: 0,
  theme: 'system',
  chunkGrid: true,
  regionGrid: true,
  referenceId: null,
  dim: 'overworld',
  measure: null,
  view: null,
  sharedUpdatedAt: '',
  structBoxes: true,
  structPins: true,
  structUnverified: false,
  slimeChunks: false,
  structMisses: [],
  structHere: {},
};

/** cubiomes MCVersion values for the 1.18+ (noise-based, Bedrock-parity) generators. */
export const VERSIONS: { mc: number; label: string }[] = [
  { mc: 0, label: 'Newest supported (Java 1.21.4+ / Winter Drop)' },
  { mc: 27, label: 'Java 1.21.2–1.21.3' },
  { mc: 26, label: 'Java 1.21–1.21.1' },
  { mc: 25, label: 'Java 1.20' },
  { mc: 24, label: 'Java 1.19.3–1.19.4' },
  { mc: 23, label: 'Java 1.19–1.19.2' },
  { mc: 22, label: 'Java 1.18' },
];

const DEFAULT_CATS: [string, string, IconName][] = [
  ['Base', '#d1495b', 'house'],
  ['Spawner', '#7a5c99', 'cage'],
  ['Village', '#c8963e', 'bell'],
  ['Portal', '#8e44ad', 'portal'],
  ['Trial Chamber', '#c06c34', 'key'],
  ['Ancient City', '#2f6f73', 'skull'],
  ['Stronghold', '#5b6770', 'eye'],
  ['Monument', '#2e86ab', 'trident'],
  ['Mansion', '#6b4f3a', 'tower'],
  ['Farm', '#5c946e', 'wheat'],
  ['Point of Interest', '#e0a100', 'star'],
  ['End City', '#9b6fb0', 'ship'],
  ['Bastion', '#a0701c', 'chest'],
  ['Nether Fortress', '#8e2f2f', 'sword'],
  ['Pillager Outpost', '#59614f', 'flag'],
  ['Temple', '#b8913a', 'pick'],
  ['Shipwreck', '#7a5230', 'ship'],
  ['Ruined Portal', '#6d3fa0', 'portal'],
  ['Ocean Ruins', '#3b8ea5', 'trident'],
  ['Trail Ruins', '#a46a4a', 'pick'],
  ['Mineshaft', '#8a6d3b', 'pick'],
  ['Buried Treasure', '#d4a017', 'chest'],
];

export function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'cat';
}

export function defaultCategories(): Category[] {
  return DEFAULT_CATS.map(([name, color, icon], order) => ({
    id: slug(name),
    name,
    color,
    icon,
    visible: true,
    order,
  }));
}

export function newId(): string {
  return crypto.randomUUID();
}

/** Fixed ids/timestamps so every device's first-run markers are the same records (sync merges them). */
const SEED_STAMP = '2026-11-05T00:00:00.000Z';

export function seedMarkers(): Marker[] {
  const base = { categoryId: 'spawner', dim: 'overworld' as const, notes: '', status: 'found' as const, createdAt: SEED_STAMP, updatedAt: SEED_STAMP, showLinked: false };
  return [
    { ...base, id: 'seed-dungeon-a', name: 'Dungeon A', x: 1180, y: -5, z: -2808 },
    { ...base, id: 'seed-dungeon-b', name: 'Dungeon B', x: 1204, y: -1, z: -2807 },
  ];
}

export function seedMeasure(): Measure {
  return { dim: 'overworld', a: { x: 1180, y: -5, z: -2808 }, b: { x: 1204, y: -1, z: -2807 } };
}
