// "Suggested structures" panel (End Cities, Nether bastions + fortresses, and Overworld villages, outposts,
// monuments, mansions and temples):
// evidence from your finds, confidence, layer toggles and the nearest places
// to look.

import { h, fmtNum } from '../dom';
import { glyph, headingGlyph, KIND_GLYPH } from './glyphs';
/** A section heading with its glyph. */
const sec = (text: string) => h('h3', { class: 'sec' }, h('span', { class: 'sec-ico', html: glyph(headingGlyph(text), 15) }), text);
import { netherToOverworld } from '../coords';
import type { Assessment } from '../structures/bedrock';
import { KINDS, KINDS_BY_DIM, TYPE_LABEL, structureFinds, suggestions, type EndCityState, type StructMiss, type StructureKind, type Suggestion } from '../structures/endCities';
import { DIM_LABEL } from '../coords';
import type { Store } from '../store';
import type { Marker } from '../model';

export interface StructuresHost {
  store: Store;
  state(): EndCityState;
  origin(): { x: number; z: number; label: string; here?: boolean };
  /** the map centre (block) */
  centre(): { x: number; z: number };
  /** pick your location by tapping the map (then confirm) */
  pickHere(): void;
  /** a suggested spot checked: not found (unsure) or not here (certain) / put back */
  markMissed(s: Suggestion, sure: boolean): void;
  unmarkMissed(id: string): void;
  /** your location in this kind's dimension (null: none, sort by the map centre) */
  setHere(here: { x: number; z: number } | null): void;
  flyTo(x: number, z: number): void;
  addPlanned(s: Suggestion): void;
  editMarker(m: Marker): void;
  /** switch the panel (and map) to another structure kind */
  switchKind(kind: StructureKind): void;
  /** the Overworld biome id at a point (async, from the worker) */
  biomeAt(x: number, z: number): Promise<number>;
}

const CONF_LABEL: Record<Assessment['confidence'], string> = {
  none: 'No finds yet',
  possible: 'Possible',
  likely: 'Likely',
  confirmed: 'Confirmed',
  mismatch: 'No match',
};

function odds(p: number): string {
  if (p >= 0.5) return 'easily a coincidence';
  return `about 1 in ${fmtNum(Math.round(1 / p), 0)} chance of coincidence`;
}

function categoryNames(kind: StructureKind, store: Store): string {
  return Object.values(kind.categories)
    .map((id) => `“${store.category(id)?.name ?? id}”`)
    .join(' or ');
}

export function structuresPanel(host: StructuresHost): HTMLElement {
  const { store } = host;
  const s = store.settings;
  const st = host.state();
  const { kind } = st;
  const a = st.assessment;
  const finds = structureFinds(kind, store.markers);
  const isNether = kind.id === 'nether';
  const cfg = st.cfg;

  // ---- kind switch: each dimension's ----
  const tabs = h('div', { class: 'struct-tab-groups' },
    (['overworld', 'nether', 'end'] as const).map((d) => h('div', { class: 'tabs struct-tabs', role: 'tablist', 'aria-label': DIM_LABEL[d] },
      KINDS_BY_DIM[d].map((k) => h('button', {
        role: 'tab', class: 'tab' + (k.id === kind.id ? ' on' : ''), 'aria-selected': String(k.id === kind.id),
        onclick: () => k.id !== kind.id && host.switchKind(k),
      }, h('span', { class: 'tab-ico', html: glyph(KIND_GLYPH[k.id] ?? 'bastion', 16) }), k.tab)))));

  // ---- status card ----
  const card = h('div', { class: 'struct-card' + (a.confidence === 'mismatch' || !a.gridOk ? ' warn' : '') });
  card.append(h('div', {}, h('span', { class: `conf conf-${a.confidence}` }, CONF_LABEL[a.confidence])));
  if (a.confidence === 'none') {
    card.append(
      h('p', { class: 'big' }, 'Showing search boxes only'),
      h('p', { class: 'hint' }, kind.boxHint),
    );
  } else if (a.confidence === 'mismatch') {
    card.append(
      h('p', { class: 'big' }, `No formula matches all ${a.finds} finds`),
      h('p', { class: 'hint' }, `Exact predictions are hidden. Search boxes still show. Check the finds below: the marker should be ${kind.markHint}${isNether ? ', with the right category (bastion vs fortress)' : ''}.`),
    );
  } else if (a.best) {
    card.append(
      h('p', { class: 'big' }, `Formula matches ${a.best.matches} of ${a.finds} finds`),
      h('p', { class: 'hint' }, `Seed reduction: ${a.best.variant.label}${kind.cfgs && kind.cfgs.length > 1 ? ` · grid: ${cfg.label}` : ''} · ${odds(a.coincidence)}.`),
    );
    if (a.confidence === 'possible') card.append(h('p', { class: 'hint' }, 'One match can be luck. Predictions are shown dashed until more finds agree.'));
  }
  if (!a.gridOk) {
    card.append(h('p', { class: 'error' },
      `${a.outsideGrid.length} find(s) lie outside every possible spawn box. The grid itself may be wrong for Bedrock — treat all suggestions with caution.`));
  }
  if (st.learned) card.append(h('p', { class: 'hint' }, `Seed formula learned from your ${st.learned.from.tab.toLowerCase()}: ${st.learned.variant.label}. It's the same for every structure, so only the grid is left to match here.`));
  if (a.ruledOut) card.append(h('p', { class: 'hint' }, `${a.ruledOut} seed formula${a.ruledOut === 1 ? '' : 's'} ruled out by spots you checked and found empty.`));
  if (st.unverified) card.append(h('p', { class: 'hint' }, `Unverified predictions are on: pins use the low-32-bit formula${kind.cfgs && kind.cfgs.length > 1 ? ` and the first grid (${cfg.label})` : ''} and have matched nothing yet.`));

  // ---- finds ----
  const findList = h('div', {});
  if (finds.length && a.best) {
    for (const c of a.best.checks) {
      const m = finds.find((f) => f.id === c.id)!.marker;
      const typeNote = c.type && c.predicted.type && c.type !== c.predicted.type ? ` (predicted a ${TYPE_LABEL[c.predicted.type].toLowerCase()} there)` : '';
      findList.append(h('button', { class: 'find-row' + (c.match ? '' : ' miss'), title: 'Edit this find', onclick: () => host.editMarker(m) },
        h('span', { class: 'find-mark' }, c.match ? '✓' : '✗'),
        h('span', {},
          h('strong', {}, m.name), ` ${m.x}, ${m.z} — `,
          c.match ? `${fmtNum(c.dist, 0)} blocks from prediction` : `nearest prediction ${c.predicted.x}, ${c.predicted.z} is ${fmtNum(c.dist, 0)} blocks away${typeNote}`,
          !c.inGrid ? ' · outside grid' : '')));
    }
  }

  // ---- toggles ----
  const toggle = (label: string, key: 'structBoxes' | 'structPins' | 'structUnverified') => {
    const cb = h('input', { type: 'checkbox', checked: s[key], onchange: () => store.updateSettings({ [key]: cb.checked }) });
    return h('label', { class: 'check' }, cb, h('span', {}, label));
  };

  // ---- suggestions ----
  const o = host.origin();
  const list = h('ul', { class: 'hits struct-hits' });
  // (Overworld: more are worked out, then only those whose biome allows the structure are listed.)
  const want = 10;
  const raw = suggestions(st, o, kind.biomes ? 40 : want, kind.biomes ? 24 : 12);
  const fill = (sugg: Suggestion[]) => { list.innerHTML = ''; if (!sugg.length) list.append(h('li', { class: 'hint' }, 'No suggestions in range.')); sugg.forEach((sg, i) => {
    const extra = h('span', {});
    if (isNether) {
      const ow = netherToOverworld(sg.x, sg.z);
      extra.textContent = ` · Overworld portal ≈ ${ow.x}, ${ow.z}`;
    }
    const what = sg.kind === 'box' ? 'Centre of search box' : sg.type ? `Predicted ${(TYPE_LABEL[sg.type] ?? sg.type).toLowerCase()}` : kind.id === 'end' ? 'Predicted city' : `Predicted ${kind.noun}`;
    const numColor = sg.type === 'bastion' || sg.type === 'fortress' ? `var(--${sg.type})` : 'var(--struct)';
    list.append(h('li', {},
      h('button', { class: 'mitem', onclick: () => host.flyTo(sg.x, sg.z) },
        h('span', { class: 'hit-num', style: `--c:${numColor}` }, String(i + 1)),
        h('span', { class: 'mitem-main' },
          h('span', { class: 'mitem-name' }, `${sg.x}, ${sg.z}`),
          h('span', { class: 'mitem-sub' }, `${what} · ${fmtNum(sg.dist, 0)} blocks`, extra))),
      h('span', { class: 'hit-btns' },
        h('button', { class: 'small', title: `Add a planned ${kind.noun} marker here`, onclick: () => host.addPlanned(sg) }, '+ Marker'),
        h('button', { class: 'small ghost', title: 'Looked, didn\'t find it (not sure): off the list, but it doesn\'t count against a formula', onclick: () => host.markMissed(sg, false) }, 'Not found'),
        h('button', { class: 'small ghost', title: kind.strictMisses ? 'Certain there\'s none here: off the list, and it rules out the formulas that put one here' : 'Certain there\'s none here: off the list', onclick: () => host.markMissed(sg, true) }, 'Not here'))));
  }); };
  if (!kind.biomes) fill(raw.slice(0, want));
  else {
    list.append(h('li', { class: 'hint' }, 'Checking biomes…'));
    const biomes = kind.biomes;
    void Promise.all(raw.map((sg) => host.biomeAt(sg.x, sg.z).catch(() => -1))).then((ids) => {
      // (A search box's middle isn't where it would be: those are kept, with no type.)
      fill(raw.map((sg, i) => ({ sg, id: ids[i] }))
        .filter(({ sg, id }) => sg.kind === 'box' || id in biomes)
        .map(({ sg, id }) => (sg.kind === 'box' ? sg : { ...sg, type: biomes[id] || null }))
        .slice(0, want));
    });
  }

  return h('div', { class: 'structs' },
    tabs,
    h('p', { class: 'hint' }, `Experimental Bedrock ${isNether ? 'bastion and fortress' : kind.noun} placement (ported from public research${kind.cfgs && kind.cfgs.length > 1 ? `; ${kind.cfgs.length} possible grids, the finds pick one` : ''}). It is only trusted as far as it matches what you find.${kind.biomes ? ' Biomes are checked with the Overworld map, which matches Bedrock.' : ''}`),
    card,
    findList,
    isNether && st.pinVariant && h('p', { class: 'legend-types' },
      h('span', { class: 'swatch', style: 'background:var(--bastion)' }), 'Bastion ',
      h('span', { class: 'swatch', style: 'background:var(--fortress)' }), 'Fortress'),
    hereBox(host, kind, o),
    sec(`Nearest to ${o.label}`),
    list,
    missedBox(host, kind, o),
    isNether
      ? h('p', { class: 'hint' }, 'A pin is where the structure starts; bastions and fortresses spread 50–100+ blocks from it.')
      : kind.id === 'end' ? h('p', { class: 'hint' }, 'A pin is where a city could start; whether there\'s an island under it isn\'t known here (the End terrain doesn\'t match Bedrock).')
      : h('p', { class: 'hint' }, `A pin is where a ${kind.noun} would start, if the grid is right and the region gets one; pins only show where the biome allows it.`),
    sec('How to make it smarter'),
    h('p', { class: 'hint' },
      `Add each one you find with category ${categoryNames(kind, store)}, status Found, in the ${DIM_LABEL[kind.dim]}, ${kind.markHint} (within ${cfg.tolerance} blocks). ` +
      'More matching finds raise the confidence; any miss hides the exact pins.'),
    sec(`Map layers (${DIM_LABEL[kind.dim]} tab)`),
    toggle('Search boxes (grid regions)', 'structBoxes'),
    toggle(isNether ? 'Predicted bastions & fortresses' : kind.id === 'end' ? 'Predicted cities' : `Predicted ${kind.tab.toLowerCase()}`, 'structPins'),
    toggle('Show unverified predictions', 'structUnverified'),
  );
}

/** Your location (this dimension): the lists sort by nearest to it; or the map centre. */
function hereBox(host: StructuresHost, kind: StructureKind, o: { x: number; z: number; here?: boolean }): HTMLElement {
  const x = h('input', { type: 'number', inputmode: 'numeric', placeholder: 'X', 'aria-label': 'Your X', value: o.here ? String(o.x) : '' }) as HTMLInputElement;
  const z = h('input', { type: 'number', inputmode: 'numeric', placeholder: 'Z', 'aria-label': 'Your Z', value: o.here ? String(o.z) : '' }) as HTMLInputElement;
  const set = () => { const xv = Number(x.value); const zv = Number(z.value); if (x.value.trim() === '' || z.value.trim() === '' || !Number.isFinite(xv) || !Number.isFinite(zv)) return; host.setHere({ x: Math.round(xv), z: Math.round(zv) }); };
  for (const i of [x, z]) i.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') set(); });
  return h('div', { class: 'struct-here' },
    sec(`Current location (${DIM_LABEL[kind.dim]})`),
    h('p', { class: 'hint' }, o.here ? 'The list below is sorted by nearest to here.' : 'Pick it on the map (tap, then confirm) or type your coordinates (F3 or Show Coordinates) to sort the list by nearest to you; until then it uses the map centre.'),
    h('div', { class: 'struct-here-row' }, x, z,
      h('button', { class: 'small primary', title: 'Tap the map where you are, then confirm', onclick: () => host.pickHere() }, '📍 Pick on map'),
      h('button', { class: 'small', onclick: set }, 'Set'),
      h('button', { class: 'small ghost', title: 'Use the map centre as your location', onclick: () => { const c = host.centre(); host.setHere({ x: c.x, z: c.z }); } }, 'Map centre'),
      o.here ? h('button', { class: 'small ghost', onclick: () => host.setHere(null) }, 'Clear') : null));
}

/** Spots checked and found empty: greyed, filterable (this kind or all), each to put back or fly to. */
function missedBox(host: StructuresHost, kind: StructureKind, o: { x: number; z: number }): HTMLElement | null {
  const all = (host.store.settings.structMisses ?? []) as StructMiss[];
  const inDim = all.filter((m) => KINDS[m.kind as keyof typeof KINDS]?.dim === kind.dim);
  if (!inDim.length) return null;
  const list = h('ul', { class: 'hits struct-missed' });
  let which: 'kind' | 'all' = 'kind'; let result: 'any' | 'here' | 'found' = 'any';
  const draw = () => {
    const shown = (which === 'kind' ? inDim.filter((m) => m.kind === kind.id) : inDim).filter((m) => result === 'any' || (result === 'here') === !!m.sure).map((m) => ({ m, d: Math.hypot(m.x - o.x, m.z - o.z) })).sort((a, b) => a.d - b.d);
    list.innerHTML = '';
    if (!shown.length) list.append(h('li', { class: 'hint' }, 'None of this kind.'));
    for (const { m, d } of shown) {
      const k = KINDS[m.kind as keyof typeof KINDS];
      list.append(h('li', { class: `missed${m.sure ? ' sure' : ''}` },
        h('button', { class: 'mitem', onclick: () => host.flyTo(m.x, m.z) },
          h('span', { class: 'hit-num miss-mark' }, m.sure ? '✗' : '?'),
          h('span', { class: 'mitem-main' }, h('span', { class: 'mitem-name' }, `${m.x}, ${m.z}`),
            h('span', { class: 'mitem-sub' }, `${k ? k.noun : m.kind}: ${m.sure ? 'not here (certain)' : 'not found (unsure)'} · ${fmtNum(d, 0)} blocks · ${new Date(m.at).toLocaleDateString()}`))),
        h('button', { class: 'small ghost', title: 'Put it back on the list', onclick: () => host.unmarkMissed(m.id) }, 'Undo')));
    }
  };
  const filter = h('select', { 'aria-label': 'Which kinds', onchange: (e: Event) => { which = (e.target as HTMLSelectElement).value as 'kind' | 'all'; draw(); } },
    h('option', { value: 'kind' }, `${kind.tab} only`), h('option', { value: 'all' }, `Every kind (${DIM_LABEL[kind.dim]})`));
  const results = h('select', { 'aria-label': 'Which results', onchange: (e: Event) => { result = (e.target as HTMLSelectElement).value as 'any' | 'here' | 'found'; draw(); } },
    h('option', { value: 'any' }, 'Not here and not found'), h('option', { value: 'here' }, 'Not here (certain)'), h('option', { value: 'found' }, 'Not found (unsure)'));
  draw();
  const mine = inDim.filter((m) => m.kind === kind.id).length;
  return h('details', { class: 'struct-missed-box' },
    h('summary', {}, `Checked (${mine}${inDim.length > mine ? ` of ${inDim.length}` : ''})`),
    h('p', { class: 'hint' }, `Not found (?): you looked and didn't find it, so it's only off the list. Not here (✗): you're certain there's none${kind.strictMisses ? ', which also rules out the seed formulas that put one there' : '; it\'s off the list (a region can be empty anyway, so it doesn\'t rule a formula out)'}.`),
    h('div', { class: 'struct-missed-filters' }, filter, results), list);
}
