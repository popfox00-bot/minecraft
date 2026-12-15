// Sheet panels: list, marker form, categories, settings, tools.

import { h, fmtNum } from '../dom';
import { glyph, headingGlyph } from './glyphs';
/** A section heading with its glyph. */
const sec = (text: string) => h('h3', { class: 'sec' }, h('span', { class: 'sec-ico', html: glyph(headingGlyph(text), 15) }), text);
import {
  distance2D,
  formatXZ,
  netherToOverworld,
  overworldToNether,
  parseCoords,
  toOtherDimension,
  DIM_LABEL,
  DIMENSIONS,
  type Dimension,
} from '../coords';
import { ICON_NAMES, iconSvg, type IconName } from '../icons';
import { autoMarkerName, categoryInDim, defaultVariant, HOUSE_COUNTS, markerDetail, newId, slug, STATUSES, STATUS_LABEL, uniqueName, variantsIn, VERSIONS, type Category, type Marker, type Measure, type Status } from '../model';
import { measures } from '../measures';
import { normalizeSeed } from '../seed';
import type { Store } from '../store';
import { formatMeasure } from '../map/mapView';
import { planPortal, SEARCH_RADIUS } from '../portals';
import { isSlimeChunk, nearestSlimeChunks } from '../structures/slime';
import { BIOMES_BY_DIM, BIOME_COLORS, CAVE_BIOME_Y, prettyBiome } from '../biomes';
import type { SearchHit, SearchResult } from '../gen/search';
import type { Syncer, SyncStatus } from '../sync/syncer';

export interface PanelHost {
  store: Store;
  close(): void;
  open(title: string, body: HTMLElement): void;
  flyToMarker(m: Marker): void;
  center(): { x: number; z: number };
  clearTileCache(): Promise<void>;
  toast(msg: string): void;
  startMeasure(): void;
  /** the Measure menu, Convert, a saved measurement shown on the map */
  openMeasure(): void;
  openConvert(): void;
  showMeasure(m: Measure): void;
  /** go to a spot (switching dimension), with it pinned */
  goTo(dim: Dimension, x: number, z: number): void;
}

const dimLabel = (d: Dimension) => DIM_LABEL[d];

export function catDot(color: string, icon: IconName, size = 22): HTMLElement {
  return h('span', { class: 'cat-dot', style: `--c:${color};width:${size}px;height:${size}px`, html: iconSvg(icon, Math.round(size * 0.55)) });
}

function field(label: string, input: HTMLElement, extra?: string): HTMLElement {
  return h('label', { class: 'field ' + (extra ?? '') }, h('span', {}, label), input);
}

// ---- list -------------------------------------------------------------------

export interface ListState {
  q: string;
  cat: string;
  status: string;
  dim: string;
  ref: string;
}

export const listState: ListState = { q: '', cat: '', status: '', dim: 'current', ref: '' };

export function listPanel(host: PanelHost): HTMLElement {
  const { store } = host;
  const root = h('div', { class: 'list-panel' });
  const results = h('ul', { class: 'mlist' });

  const refSel = h('select', { 'aria-label': 'Distance reference' });
  const rebuildRef = () => {
    refSel.innerHTML = '';
    refSel.append(h('option', { value: '' }, `Reference: ${store.referenceMarker()?.name ?? 'map centre'}`));
    refSel.append(h('option', { value: '@center' }, 'Reference: map centre'));
    for (const m of [...store.markers].sort((a, b) => a.name.localeCompare(b.name)))
      refSel.append(h('option', { value: m.id }, `Reference: ${m.name}`));
    refSel.value = listState.ref;
  };
  rebuildRef();

  const search = h('input', { type: 'search', placeholder: 'Search markers…', value: listState.q, 'aria-label': 'Search markers' });
  const catSel = h('select', { 'aria-label': 'Category filter' }) as HTMLSelectElement;
  // (The categories for the dimension filtered to; every one for All dimensions.)
  const drawCatSel = (d: string) => {
    const was = catSel.value || listState.cat;
    const list = store.sortedCategories().filter((c) => d === 'all' || categoryInDim(c.id, d as Dimension));
    catSel.replaceChildren(h('option', { value: '' }, 'All categories'), ...list.map((c) => h('option', { value: c.id }, c.name)));
    catSel.value = list.some((c) => c.id === was) ? was : '';
  };
  drawCatSel(listState.dim === 'current' ? store.settings.dim : listState.dim);
  const statusSel = h('select', { 'aria-label': 'Status filter' }, h('option', { value: '' }, 'Any status'),
    STATUSES.map((s) => h('option', { value: s }, STATUS_LABEL[s])));
  statusSel.value = listState.status;
  const dimSel = h('select', { 'aria-label': 'Dimension filter' },
    h('option', { value: 'current' }, 'This dimension'),
    h('option', { value: 'all' }, 'All dimensions'),
    DIMENSIONS.map((d) => h('option', { value: d }, DIM_LABEL[d])));
  dimSel.value = listState.dim;

  const render = () => {
    listState.q = search.value;
    listState.cat = catSel.value;
    listState.status = statusSel.value;
    listState.dim = dimSel.value;
    drawCatSel(listState.dim === 'current' ? store.settings.dim : listState.dim);
    listState.ref = refSel.value;
    const dimFilter = listState.dim === 'current' ? store.settings.dim : listState.dim;
    const refMarker = listState.ref === '@center' ? undefined : store.marker(listState.ref) ?? store.referenceMarker();
    const refDim: Dimension = refMarker?.dim ?? store.settings.dim;
    const refPos = refMarker ?? host.center();
    const q = listState.q.trim().toLowerCase();

    // Distance is measured in the reference's dimension; markers in the other
    // dimension are converted 1:8 first.
    const dist = (m: Marker) => {
      const p = m.dim === refDim ? m : toOtherDimension(m.dim, m.x, m.z);
      return p && (m.dim === refDim || p.dim === refDim) ? distance2D(refPos, p) : Infinity;
    };
    const items = store.markers
      .filter((m) => dimFilter === 'all' || m.dim === dimFilter)
      .filter((m) => !listState.cat || m.categoryId === listState.cat)
      .filter((m) => !listState.status || m.status === listState.status)
      .filter((m) => !q || m.name.toLowerCase().includes(q) || m.notes.toLowerCase().includes(q))
      .map((m) => ({ m, d: dist(m) }))
      .sort((a, b) => a.d - b.d);

    results.innerHTML = '';
    if (!items.length) results.append(h('li', { class: 'empty' }, 'No markers match.'));
    for (const { m, d } of items) {
      const cat = store.category(m.categoryId);
      results.append(
        h('li', {},
          h('button', { class: 'mitem', onclick: () => host.flyToMarker(m) },
            catDot(cat?.color ?? '#888', cat?.icon ?? 'dot'),
            h('span', { class: 'mitem-main' },
              h('span', { class: 'mitem-name' }, m.name),
              h('span', { class: 'mitem-sub' },
                `${formatXZ(m.x, m.z)}${m.y != null ? ` · Y ${m.y}` : ''} · ${dimLabel(m.dim)}${!m.autoName && markerDetail(m) ? ` · ${markerDetail(m)}` : ''} `, h('span', { class: `st-tag st-${m.status}` }, STATUS_LABEL[m.status] ?? m.status))),
            h('span', { class: 'mitem-dist' }, m === refMarker ? 'ref' : Number.isFinite(d) ? `${fmtNum(d, 0)}` : '—')),
        ),
      );
    }
  };

  for (const el of [search, catSel, statusSel, dimSel, refSel]) el.addEventListener('input', render);
  root.append(
    search,
    h('div', { class: 'filters' }, catSel, statusSel, dimSel),
    refSel,
    h('p', { class: 'hint' }, 'Sorted by distance (blocks). Other-dimension markers are converted 1:8.'),
    results,
  );
  render();
  return root;
}

// ---- marker form ---------------------------------------------------------------

export function markerForm(host: PanelHost, m: Marker, isNew: boolean): HTMLElement {
  const { store } = host;
  const name = h('input', { value: m.name, required: true, placeholder: 'Name', autocomplete: 'off' });
  // (Only the categories that belong in the marker's dimension; its own category kept if it's from another.)
  const cat = h('select', {}) as HTMLSelectElement;
  const drawCats = (d: Dimension) => {
    const was = cat.value || m.categoryId;
    const list = store.sortedCategories().filter((c) => categoryInDim(c.id, d) || c.id === m.categoryId);
    cat.replaceChildren(...list.map((c) => h('option', { value: c.id }, c.name)));
    cat.value = list.some((c) => c.id === was) && categoryInDim(was, d) ? was : (list.find((c) => categoryInDim(c.id, d))?.id ?? list[0]?.id ?? '');
  };
  drawCats(m.dim);
  const num = (v: number | null, ph = '') => h('input', { type: 'text', inputMode: 'numeric', value: v == null ? '' : String(v), placeholder: ph });
  const x = num(m.x), y = num(m.y, 'optional'), z = num(m.z);
  const dim = h('select', {}, DIMENSIONS.map((d) => h('option', { value: d }, DIM_LABEL[d])));
  dim.value = m.dim;
  dim.addEventListener('change', () => { drawCats(dim.value as Dimension); cat.dispatchEvent(new Event('change')); });
  const status = h('select', {}, STATUSES.map((s) => h('option', { value: s }, STATUS_LABEL[s])));
  status.value = m.status;
  // (Which kind of the structure: shown for categories that have variants, those of the marker's dimension; a
  // spawner's mob, Blaze at first in the Nether. An End City instead: its houses, and an End ship or not.)
  const variant = h('select', { 'aria-label': 'Variant' }) as HTMLSelectElement;
  const variantField = field('Type', variant);
  const houses = h('select', { 'aria-label': 'Houses' }, h('option', { value: '' }, 'Not counted'), HOUSE_COUNTS.map((n) => h('option', { value: String(n) }, n >= 5 ? '5 or more' : String(n)))) as HTMLSelectElement;
  houses.value = m.houses ? String(m.houses) : '';
  const ship = h('input', { type: 'checkbox', checked: m.variant === 'ship', 'aria-label': 'End ship' }) as HTMLInputElement;
  const endCityFields = h('div', { class: 'row2 endcity-fields' }, field('Houses', houses), h('label', { class: 'check ship-check' }, ship, h('span', {}, 'With an End ship')));
  let lastVariant = m.variant ?? '';
  const drawVariants = () => {
    const isEnd = cat.value === 'end-city';
    const opts = isEnd ? [] : variantsIn(cat.value, dim.value as Dimension);
    variant.replaceChildren(h('option', { value: '' }, 'Not sure / any'), ...opts.map(([v, label]) => h('option', { value: v }, label)));
    const want = opts.some(([v]) => v === lastVariant) ? lastVariant : defaultVariant(cat.value, dim.value as Dimension);
    variant.value = opts.some(([v]) => v === want) ? want : '';
    variantField.hidden = !opts.length;
    endCityFields.hidden = !isEnd;
  };
  variant.addEventListener('change', () => { lastVariant = variant.value; });
  cat.addEventListener('change', drawVariants); dim.addEventListener('change', drawVariants); drawVariants();
  // (The name: made from the category and details, and kept up to date with them, until you type your own; one
  // already used gets " (1)", " (2)"…)
  let auto = isNew ? !m.name.trim() || !!m.autoName : !!m.autoName;
  const details = () => ({ categoryId: cat.value, variant: cat.value === 'end-city' ? (ship.checked ? 'ship' : undefined) : variant.value || undefined, houses: cat.value === 'end-city' && houses.value ? Number(houses.value) : undefined });
  const others = () => store.markers.filter((o) => o.id !== m.id).map((o) => o.name);
  const fillName = () => { if (auto) name.value = uniqueName(autoMarkerName(store.category(cat.value)?.name ?? 'Marker', details()), others()); };
  name.addEventListener('input', () => { auto = !name.value.trim(); if (auto) fillName(); });
  for (const el of [cat, variant, houses, ship, dim]) el.addEventListener('change', fillName);
  fillName();
  const notes = h('textarea', { rows: 3, placeholder: 'Notes' }, m.notes);
  const linked = h('input', { type: 'checkbox', checked: m.showLinked });
  const linkedInfo = h('p', { class: 'hint' });
  const updLinked = () => {
    const xv = Number(x.value), zv = Number(z.value);
    if (!Number.isFinite(xv) || !Number.isFinite(zv)) return (linkedInfo.textContent = '');
    const o = toOtherDimension(dim.value as Dimension, xv, zv);
    linkedInfo.textContent = o ? `Linked ${dimLabel(o.dim)} position: ${o.x}, ${o.z}` : 'The End has no linked dimension.';
  };
  for (const el of [x, z, dim]) el.addEventListener('input', updLinked);
  updLinked();
  const err = h('p', { class: 'error' });

  const save = async (ev: Event) => {
    ev.preventDefault();
    const xv = Number(x.value.trim()), zv = Number(z.value.trim());
    const yv = y.value.trim() === '' ? null : Number(y.value.trim());
    if (!name.value.trim()) return (err.textContent = 'Name is required.');
    if (!Number.isInteger(xv) || !Number.isInteger(zv) || x.value.trim() === '' || z.value.trim() === '')
      return (err.textContent = 'X and Z must be whole numbers.');
    if (yv !== null && !Number.isInteger(yv)) return (err.textContent = 'Y must be a whole number.');
    await store.saveMarker({
      ...m,
      name: name.value.trim(),
      x: xv, y: yv, z: zv,
      dim: dim.value as Dimension,
      status: status.value as Status,
      ...details(),
      autoName: auto,
      notes: notes.value,
      showLinked: linked.checked,
    });
    host.close();
    host.toast(isNew ? 'Marker added' : 'Marker saved');
  };

  const form = h('form', { class: 'mform', onsubmit: save },
    field('Name', name),
    field('Category', cat),
    variantField,
    endCityFields,
    h('div', { class: 'row3' }, field('X', x), field('Y', y), field('Z', z)),
    h('div', { class: 'row2' }, field('Dimension', dim), field('Status', status)),
    field('Notes', notes),
    h('label', { class: 'check' }, linked, h('span', {}, 'Show linked portal position in the other dimension')),
    linkedInfo,
    !isNew && h('p', { class: 'hint' }, `Created ${new Date(m.createdAt).toLocaleString()}`),
    err,
    h('div', { class: 'actions' },
      h('button', { type: 'submit', class: 'primary' }, isNew ? 'Add marker' : 'Save'),
      !isNew && h('button', { type: 'button', onclick: async () => {
        await store.updateSettings({ referenceId: m.id });
        host.toast(`Distance reference: ${m.name}`);
      } }, 'Use as reference'),
      !isNew && h('button', { type: 'button', class: 'danger', onclick: async () => {
        if (!confirm(`Delete “${m.name}”?`)) return;
        await store.deleteMarker(m.id);
        host.close();
        host.toast('Marker deleted');
      } }, 'Delete'),
    ),
  );
  setTimeout(() => isNew && name.focus(), 50);
  return form;
}

export function blankMarker(host: PanelHost, x: number, z: number, dim: Dimension): Marker {
  const ref = host.store.sortedCategories().find((c) => categoryInDim(c.id, dim)) ?? host.store.sortedCategories()[0];
  return {
    id: newId(), name: '', categoryId: ref?.id ?? 'point-of-interest', x, y: null, z, dim,
    notes: '', status: 'planned', createdAt: new Date().toISOString(), showLinked: false,
  };
}

// ---- categories ------------------------------------------------------------------

export function categoriesPanel(host: PanelHost): HTMLElement {
  const { store } = host;
  const root = h('div', { class: 'cats' });
  const render = () => {
    root.innerHTML = '';
    for (const c of store.sortedCategories()) root.append(categoryRow(host, c, render));
    root.append(h('button', { class: 'primary', onclick: async () => {
      let id = slug('New category'), n = 1;
      while (store.category(id)) id = `${slug('New category')}-${++n}`;
      const order = Math.max(-1, ...store.categories.map((c) => c.order)) + 1;
      await store.saveCategory({ id, name: 'New category', color: '#607d8b', icon: 'dot', visible: true, order });
      render();
    } }, '+ Add category'));
  };
  render();
  return root;
}

function categoryRow(host: PanelHost, c: Category, rerender: () => void): HTMLElement {
  const { store } = host;
  const save = (patch: Partial<Category>) => store.saveCategory({ ...c, ...patch }).then(() => Object.assign(c, patch));
  const name = h('input', { value: c.name, 'aria-label': 'Category name', onchange: () => save({ name: name.value.trim() || c.name }) });
  const color = h('input', { type: 'color', value: c.color, 'aria-label': 'Color', oninput: () => { save({ color: color.value }); preview.style.setProperty('--c', color.value); } });
  const preview = catDot(c.color, c.icon, 28);
  const icons = h('div', { class: 'icon-grid', role: 'radiogroup', 'aria-label': 'Icon' },
    ICON_NAMES.map((ic) => h('button', {
      type: 'button', class: 'icon-btn' + (ic === c.icon ? ' on' : ''), title: ic, 'aria-label': ic,
      html: iconSvg(ic, 16),
      onclick: async () => { await save({ icon: ic }); rerender(); },
    })));
  const count = store.markers.filter((m) => m.categoryId === c.id).length;
  return h('div', { class: 'cat-row' },
    h('div', { class: 'cat-head' }, preview, name, color),
    icons,
    h('div', { class: 'cat-foot' },
      h('span', { class: 'hint' }, `${count} marker${count === 1 ? '' : 's'}`),
      h('button', { type: 'button', class: 'danger small', onclick: async () => {
        const others = store.sortedCategories().filter((o) => o.id !== c.id);
        if (!others.length) return host.toast('Keep at least one category');
        const target = others.find((o) => o.id === 'point-of-interest') ?? others[0];
        if (!confirm(`Delete category “${c.name}”?${count ? ` Its ${count} marker(s) move to “${target.name}”.` : ''}`)) return;
        await store.deleteCategory(c.id, target.id);
        rerender();
      } }, 'Delete')),
  );
}

// ---- settings ----------------------------------------------------------------------

export function syncStatusText(s: SyncStatus): string {
  const t = s.at ? new Date(s.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
  switch (s.state) {
    case 'off': return 'Not connected — markers stay on this device only.';
    case 'syncing': return 'Syncing…';
    case 'ok': return `Synced ${t}`;
    case 'error': return `Sync failed: ${s.error ?? 'unknown error'}`;
  }
}

function syncSection(host: PanelHost, syncer: Syncer): HTMLElement {
  const box = h('div', { class: 'sync' });
  const statusEl = h('p', { class: 'hint sync-status' });
  const render = () => {
    box.innerHTML = '';
    statusEl.textContent = syncStatusText(syncer.status);
    statusEl.classList.toggle('error', syncer.status.state === 'error');
    if (syncer.config) {
      box.append(
        h('p', { class: 'hint' }, 'Connected to your Apps Script backend. Markers, categories, seed and version sync automatically.'),
        statusEl,
        h('div', { class: 'actions' },
          h('button', { onclick: () => syncer.syncNow().catch(() => {}) }, 'Sync now'),
          h('button', { class: 'danger', onclick: async () => {
            if (!confirm('Stop syncing on this device? Your markers stay here.')) return;
            await syncer.disconnect();
            render();
          } }, 'Disconnect')),
      );
      return;
    }
    const url = h('input', { type: 'url', placeholder: 'https://script.google.com/macros/s/…/exec', autocomplete: 'off', 'aria-label': 'Web app URL' });
    const key = h('input', { type: 'password', placeholder: 'SYNC_KEY from Code.gs', autocomplete: 'off', 'aria-label': 'Sync key' });
    const err = h('p', { class: 'error' });
    const btn = h('button', { class: 'primary', type: 'submit' }, 'Connect');
    box.append(h('form', { onsubmit: async (e: Event) => {
      e.preventDefault();
      err.textContent = '';
      btn.disabled = true;
      btn.textContent = 'Connecting…';
      try {
        await syncer.connect(url.value, key.value);
        host.toast('Sync connected');
        render();
      } catch (ex) {
        err.textContent = ex instanceof Error ? ex.message : String(ex);
        btn.disabled = false;
        btn.textContent = 'Connect';
      }
    } },
      h('p', { class: 'hint' }, 'Deploy apps-script/Code.gs from the repo as a Google Apps Script web app, then enter its URL and your SYNC_KEY here on each device.'),
      field('Web app URL', url),
      field('Sync key', key),
      err,
      h('div', { class: 'actions' }, btn)));
  };
  const off = syncer.onStatus(() => {
    if (!box.isConnected) return off();
    statusEl.textContent = syncStatusText(syncer.status);
    statusEl.classList.toggle('error', syncer.status.state === 'error');
  });
  render();
  return box;
}

export function settingsPanel(host: PanelHost, openCategories: () => void, syncer: Syncer): HTMLElement {
  const { store } = host;
  const s = store.settings;
  const seed = h('input', { value: s.seed, inputMode: 'numeric', 'aria-label': 'Seed' });
  const seedErr = h('p', { class: 'error' });
  seed.addEventListener('change', async () => {
    const v = normalizeSeed(seed.value);
    if (!v) return (seedErr.textContent = 'Seed must be a 64-bit integer.');
    seedErr.textContent = '';
    seed.value = v;
    await store.updateSettings({ seed: v });
  });
  const ver = h('select', { onchange: () => store.updateSettings({ mc: Number(ver.value) }) },
    VERSIONS.map((v) => h('option', { value: String(v.mc) }, v.label)));
  ver.value = String(s.mc);
  const theme = h('select', { onchange: () => store.updateSettings({ theme: theme.value as 'light' }) },
    h('option', { value: 'system' }, 'System'), h('option', { value: 'light' }, 'Light'), h('option', { value: 'dark' }, 'Dark'));
  theme.value = s.theme;
  const chunk = h('input', { type: 'checkbox', checked: s.chunkGrid, onchange: () => store.updateSettings({ chunkGrid: chunk.checked }) });
  const region = h('input', { type: 'checkbox', checked: s.regionGrid, onchange: () => store.updateSettings({ regionGrid: region.checked }) });
  const slime = h('input', { type: 'checkbox', checked: s.slimeChunks, onchange: () => store.updateSettings({ slimeChunks: slime.checked }) });

  const fileIn = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  fileIn.addEventListener('change', async () => {
    const f = fileIn.files?.[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!confirm('Importing replaces all current markers and categories. Continue?')) return;
      const r = await store.importData(data);
      host.toast(`Imported ${r.markers} markers, ${r.categories} categories`);
      host.close();
    } catch (e) {
      alert(String(e instanceof Error ? e.message : e));
    } finally {
      fileIn.value = '';
    }
  });

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(store.exportData(), null, 2)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `worldatlas-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return h('div', { class: 'settings' },
    sec('Sync across devices'),
    syncSection(host, syncer),
    sec('World'),
    field('Seed', seed), seedErr,
    field('Generator version', ver),
    h('p', { class: 'hint' }, 'Biomes: Java-parity generator (cubiomes). Bedrock and Java share Overworld biome generation since 1.18; the Nether and End maps differ, so they aren\'t shown. Structures are predicted experimentally (the castle button), trusted only as far as they match your finds.'),
    sec('Display'),
    field('Theme', theme),
    h('label', { class: 'check' }, chunk, h('span', {}, 'Chunk grid (16 blocks, when zoomed in)')),
    h('label', { class: 'check' }, region, h('span', {}, 'Region grid (512 blocks)')),
    h('label', { class: 'check' }, slime, h('span', {}, 'Slime chunks (Overworld, green; Bedrock\'s formula)')),
    h('button', { onclick: openCategories }, 'Edit categories…'),
    sec('Data'),
    h('div', { class: 'actions' },
      h('button', { onclick: exportJson }, 'Export JSON'),
      h('button', { onclick: () => fileIn.click() }, 'Import JSON'),
      fileIn),
    h('div', { class: 'actions' },
      h('button', { onclick: async () => { await host.clearTileCache(); host.toast('Tile cache cleared'); } }, 'Clear tile cache')),
  );
}

// ---- tools: converter + measure -------------------------------------------------------

/** Tools: the portal planner and slime chunks (the converter is in Measure → Convert). */
export function toolsPanel(host: PanelHost): HTMLElement {
  return h('div', { class: 'tools' }, portalPlanner(host), slimeSection(host));
}

/** Measure → Convert: a position in the Overworld and the Nether (1:8), either way. */
export function convertPanel(host: PanelHost): HTMLElement {
  const { store } = host;
  const ow = h('input', { placeholder: 'X, Z', inputMode: 'text', 'aria-label': 'Overworld X, Z' });
  const ne = h('input', { placeholder: 'X, Z', inputMode: 'text', 'aria-label': 'Nether X, Z' });
  ow.addEventListener('input', () => {
    const p = parseCoords(ow.value);
    if (p) { const n = overworldToNether(p.x, p.z); ne.value = `${n.x}, ${n.z}`; }
  });
  ne.addEventListener('input', () => {
    const p = parseCoords(ne.value);
    if (p) { const o = netherToOverworld(p.x, p.z); ow.value = `${o.x}, ${o.z}`; }
  });
  const c = host.center();
  if (store.settings.dim === 'overworld') { ow.value = `${c.x}, ${c.z}`; ow.dispatchEvent(new Event('input')); }
  else { ne.value = `${c.x}, ${c.z}`; ne.dispatchEvent(new Event('input')); }
  return h('div', { class: 'tools' },
    sec('Overworld ⇄ Nether (1:8)'),
    h('p', { class: 'hint' }, 'Type a position in either box (X, Z); the other fills in. It starts at the map centre.'),
    h('div', { class: 'row2' }, field('Overworld', ow), field('Nether', ne)),
    h('p', { class: 'hint' }, 'Overworld → Nether uses floor division (−2808 → −351).'),
    h('div', { class: 'actions' }, h('button', { onclick: () => host.openMeasure() }, '‹ Measure')));
}

/**
 * Measure: measure between two points or Convert; the measurement on the map (Save, Delete) and the ones saved,
 * for now only (this tab, 3 hours at most: measures.ts).
 */
export function measurePanel(host: PanelHost): HTMLElement {
  const m = measures.current();
  const info = m ? formatMeasure(m) : null;
  const saved = measures.saved();
  const where = (x: Measure) => `${dimLabel(x.dim)}: ${formatXZ(x.a.x, x.a.z)} → ${formatXZ(x.b.x, x.b.z)}`;
  const choice = (g: string, label: string, sub: string, onclick: () => void, primary = false) =>
    h('button', { class: 'choice' + (primary ? ' primary' : ''), onclick },
      h('span', { class: 'choice-ico', html: glyph(g, 22) }), h('span', { class: 'choice-text' }, h('strong', {}, label), h('span', {}, sub)));
  return h('div', { class: 'tools measure-panel' },
    h('div', { class: 'choices' },
      choice('ruler', 'Measure between two points', 'Tap two spots on the map (a marker uses its Y)', () => host.startMeasure(), true),
      choice('swap', 'Convert', 'A position in the Overworld ⇄ the Nether (1:8)', () => host.openConvert())),
    sec('This measurement'),
    info
      ? h('div', { class: 'measure-box' },
          h('div', { class: 'measure-main' }, info.main),
          h('div', { class: 'hint' }, info.detail),
          h('div', { class: 'hint' }, where(m!)))
      : h('p', { class: 'hint' }, 'None on the map.'),
    m && h('div', { class: 'actions' },
      h('button', { class: 'primary', onclick: () => { const s = measures.save(m); host.toast(`Saved as ${s.name}`); host.openMeasure(); } }, 'Save'),
      h('button', { class: 'danger', onclick: () => { measures.setCurrent(null); host.openMeasure(); } }, 'Delete')),
    sec(`Saved measurements (${saved.length})`),
    saved.length
      ? h('ul', { class: 'hits measure-list' }, saved.map((s) => h('li', {},
          h('button', { class: 'mitem', onclick: () => host.showMeasure(s.m) },
            h('span', { class: 'mitem-main' }, h('span', { class: 'mitem-name' }, `${s.name} · ${formatMeasure(s.m).main}`), h('span', { class: 'mitem-sub' }, where(s.m)))),
          h('button', { class: 'small danger', 'aria-label': `Delete ${s.name}`, onclick: () => { measures.remove(s.id); host.openMeasure(); } }, 'Delete'))))
      : h('p', { class: 'hint' }, 'None saved yet: Save keeps the one on the map here.'),
    saved.length > 1 && h('div', { class: 'actions' }, h('button', { class: 'small danger', onclick: () => { measures.clear(); host.openMeasure(); } }, 'Delete all')),
    h('p', { class: 'hint' }, 'For now only: kept in this browser tab for 3 hours at most, never synced, exported or backed up (not to Saved Files either).'));
}

// ---- portal planner ---------------------------------------------------------------

const PORTAL_CATEGORY = 'portal';
const planState = { from: 'overworld' as 'overworld' | 'nether', x: '', y: '', z: '' };

/** Pick a spot (Overworld or Nether) → exactly where to build the matching portal, and what could link wrongly. */
function portalPlanner(host: PanelHost): HTMLElement {
  const { store } = host;
  const dim = store.settings.dim;
  if (!planState.x && dim !== 'end') { const c = host.center(); Object.assign(planState, { from: dim, x: String(c.x), z: String(c.z) }); }
  const dir = h('select', { 'aria-label': 'Portal direction' },
    h('option', { value: 'overworld' }, 'Overworld portal → build in the Nether'),
    h('option', { value: 'nether' }, 'Nether portal → build in the Overworld'));
  dir.value = planState.from;
  const num = (label: string, key: 'x' | 'y' | 'z', ph: string) => {
    const i = h('input', { type: 'text', inputMode: 'numeric', placeholder: ph, value: planState[key], 'aria-label': `Portal ${label}` });
    i.addEventListener('input', () => { planState[key] = i.value; draw(); });
    return field(label, i);
  };
  const out = h('div', { class: 'plan-out', 'aria-live': 'polite' });
  const portals = () => store.markers.filter((mk) => mk.categoryId === PORTAL_CATEGORY && mk.dim !== 'end');
  const toInt = (s: string) => (s.trim() === '' || !Number.isFinite(Number(s)) ? null : Math.floor(Number(s)));
  function draw() {
    out.innerHTML = '';
    const x = toInt(planState.x); const z = toInt(planState.z); const y = toInt(planState.y);
    if (x == null || z == null) { out.append(h('p', { class: 'hint' }, 'Type the portal\'s X and Z (Y too, for its height).')); return; }
    const p = planPortal(planState.from, x, y, z, portals());
    const to = DIM_LABEL[p.to];
    const tgt = `${p.target.x}${p.target.y != null ? `, ${p.target.y}` : ''}, ${p.target.z}`;
    out.append(
      h('div', { class: 'measure-box' },
        h('div', { class: 'hint' }, `Build the ${to} portal at`),
        h('div', { class: 'measure-main' }, tgt),
        h('div', { class: 'hint' }, p.to === 'nether' ? 'X and Z divided by 8, rounded down; same height (kept inside the Nether: Y 1–122).' : 'X and Z times 8; same height.')),
      h('div', { class: 'actions' },
        h('button', { class: 'small', onclick: () => host.goTo(p.to, p.target.x, p.target.z) }, `Show in the ${to}`),
        h('button', { class: 'small', onclick: () => host.open('New marker', markerForm(host, { ...blankMarker(host, p.target.x, p.target.z, p.to), y: p.target.y, name: `${to} portal (planned)`, categoryId: store.category(PORTAL_CATEGORY) ? PORTAL_CATEGORY : blankMarker(host, 0, 0, p.to).categoryId, status: 'planned' }, true)) }, '+ Marker')));
    const warn = (cls: string, text: string) => out.append(h('p', { class: cls }, text));
    const here = p.nearTarget.filter((n) => n.dist <= 3);
    const others = p.nearTarget.filter((n) => n.dist > 3);
    if (here.length) warn('hint ok', `✓ ${here[0].portal.name} is already marked there.`);
    for (const n of others) warn('error', `⚠ ${n.portal.name} (${n.portal.x}, ${n.portal.z}) is ${fmtNum(n.dist, 0)} blocks from that spot, within the ${SEARCH_RADIUS[p.to]} blocks the game searches in the ${to}: unless the new portal is built at the spot, going through can take you to it instead.`);
    for (const n of p.stealsReturn) warn('error', `⚠ Coming back: ${n.portal.name} (${n.portal.x}, ${n.portal.z}) is nearer to where the game looks (${p.back.x}, ${p.back.z}) than your portal is, so the trip back would come out there.`);
    if (!others.length && !p.stealsReturn.length) warn('hint', `No other marked portal is in range either way (${SEARCH_RADIUS.nether} blocks in the Nether, ${SEARCH_RADIUS.overworld} in the Overworld). Mark your portals with the “Portal” category so they're checked.`);
  }
  dir.addEventListener('change', () => { planState.from = dir.value as 'overworld' | 'nether'; draw(); });
  draw();
  return h('div', { class: 'planner' },
    sec('Portal planner'),
    field('Direction', dir),
    h('div', { class: 'row3' }, num('X', 'x', 'X'), num('Y', 'y', 'any'), num('Z', 'z', 'Z')),
    h('div', { class: 'actions' }, h('button', { class: 'small', onclick: () => {
      const c = host.center(); const d = store.settings.dim;
      if (d !== 'end') planState.from = d;
      Object.assign(planState, { x: String(c.x), z: String(c.z) });
      host.open('Tools', toolsPanel(host));
    } }, 'Use map centre')),
    out);
}

// ---- slime chunks -------------------------------------------------------------------

function slimeSection(host: PanelHost): HTMLElement {
  const { store } = host;
  const s = store.settings;
  const cb = h('input', { type: 'checkbox', checked: s.slimeChunks, onchange: () => store.updateSettings({ slimeChunks: cb.checked }) });
  const c = host.center();
  const ow = s.dim === 'overworld';
  const list = h('ul', { class: 'hits' });
  if (ow) for (const sc of nearestSlimeChunks(c.x, c.z, 5)) list.append(h('li', {},
    h('button', { class: 'mitem', onclick: () => host.goTo('overworld', sc.x, sc.z) },
      h('span', { class: 'mitem-main' }, h('span', { class: 'mitem-name' }, `Chunk ${sc.cx}, ${sc.cz}`),
        h('span', { class: 'mitem-sub' }, `blocks ${sc.cx * 16}…${sc.cx * 16 + 15}, ${sc.cz * 16}…${sc.cz * 16 + 15} · ${fmtNum(sc.dist, 0)} blocks`)))));
  const ch = { x: Math.floor(c.x / 16), z: Math.floor(c.z / 16) };
  return h('div', {},
    sec('Slime chunks'),
    h('label', { class: 'check' }, cb, h('span', {}, 'Show slime chunks on the Overworld map (green)')),
    ow ? h('p', { class: 'hint' }, `The map centre is ${isSlimeChunk(ch.x, ch.z) ? '' : 'not '}in a slime chunk (chunk ${ch.x}, ${ch.z}). Nearest:`) : h('p', { class: 'hint' }, 'Slime chunks are in the Overworld: switch to it for the nearest.'),
    ow ? list : null,
    h('p', { class: 'hint' }, 'Bedrock\'s formula (the same in every world, whatever the seed). Slimes spawn in them below Y 40, in any light, except in mushroom fields. Check one in game: if slimes spawn in a chunk shown green, it\'s right.'));
}

// ---- find biome near me ------------------------------------------------------------

export interface BiomeSearchHost {
  biomeNames: string[];
  /** origin choices: map centre, tapped point (if any), reference marker (if any) */
  origins(): { key: string; label: string; x: number; z: number }[];
  run(biome: number, y: number, origin: { x: number; z: number }): Promise<SearchResult>;
  show(hits: SearchHit[], color: string): void;
  clear(): void;
  flyTo(x: number, z: number): void;
  fit(pts: { x: number; z: number }[]): void;
  addMarkerAt(x: number, z: number): void;
}

interface SearchState {
  dim: Dimension;
  biome: number;
  y: string;
  origin: string;
  result: SearchResult | null;
  originPt: { x: number; z: number } | null;
}
const searchState: SearchState = { dim: 'overworld', biome: -1, y: '', origin: 'centre', result: null, originPt: null };

/** Biome ids whose name matches free text ("cherry", "deep dark", "Warped Forest"). */
export function matchBiome(names: string[], dim: Dimension, q: string): number | null {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
  const n = norm(q);
  if (n.length < 3) return null;
  const ids = BIOMES_BY_DIM[dim];
  return ids.find((id) => norm(names[id] ?? '') === n) ?? ids.find((id) => norm(names[id] ?? '').startsWith(n))
    ?? ids.find((id) => norm(names[id] ?? '').includes(n)) ?? null;
}

export function biomeSearchPanel(host: PanelHost, bs: BiomeSearchHost, preset?: { biome: number; autorun: boolean }): HTMLElement {
  const dim = host.store.settings.dim;
  if (searchState.dim !== dim) Object.assign(searchState, { dim, biome: -1, result: null, originPt: null });
  if (preset) Object.assign(searchState, { biome: preset.biome, y: '', result: null });

  const ids = [...BIOMES_BY_DIM[dim]].sort((a, b) => prettyBiome(bs.biomeNames[a]).localeCompare(prettyBiome(bs.biomeNames[b])));
  const biomeSel = h('select', { 'aria-label': 'Biome' },
    h('option', { value: '-1' }, 'Choose a biome…'),
    ids.map((id) => h('option', { value: String(id) }, prettyBiome(bs.biomeNames[id]))));
  biomeSel.value = String(searchState.biome);
  const yIn = h('input', { type: 'text', inputMode: 'numeric', placeholder: 'surface', value: searchState.y, 'aria-label': 'Y level' });
  const yField = field('Y level (cave biomes)', yIn);
  const origins = bs.origins();
  const originSel = h('select', { 'aria-label': 'Search near' }, origins.map((o) => h('option', { value: o.key }, o.label)));
  originSel.value = origins.some((o) => o.key === searchState.origin) ? searchState.origin : 'centre';
  const status = h('p', { class: 'hint' });
  const results = h('ol', { class: 'hits' });
  const go = h('button', { class: 'primary', type: 'submit' }, 'Search');

  const syncY = () => {
    const id = Number(biomeSel.value);
    const cave = CAVE_BIOME_Y[id];
    yField.hidden = dim !== 'overworld';
    yIn.placeholder = cave != null ? String(cave) : 'surface';
  };
  biomeSel.addEventListener('change', () => { searchState.biome = Number(biomeSel.value); syncY(); });
  syncY();

  const color = (id: number) => BIOME_COLORS[id] ?? '#888';
  const renderResults = () => {
    results.innerHTML = '';
    const r = searchState.result;
    if (!r) return;
    const name = prettyBiome(bs.biomeNames[searchState.biome]);
    if (!r.hits.length) {
      status.textContent = `No ${name} within ${fmtNum(r.searched, 0)} blocks.`;
      return;
    }
    status.textContent = `${r.hits.length} nearest ${name} location${r.hits.length === 1 ? '' : 's'} (searched ${fmtNum(r.searched, 0)} blocks out).`;
    r.hits.forEach((hit, i) => {
      const o = toOtherDimension(dim, hit.x, hit.z);
      results.append(h('li', {},
        h('button', { class: 'mitem', onclick: () => bs.flyTo(hit.x, hit.z) },
          h('span', { class: 'hit-num', style: `--c:${color(searchState.biome)}` }, String(i + 1)),
          h('span', { class: 'mitem-main' },
            h('span', { class: 'mitem-name' }, `${hit.x}, ${hit.z}`),
            h('span', { class: 'mitem-sub' }, `${fmtNum(hit.dist, 0)} blocks away${o ? ` · ${DIM_LABEL[o.dim]} ${o.x}, ${o.z}` : ''}`))),
        h('button', { class: 'small', title: 'Add marker here', onclick: () => bs.addMarkerAt(hit.x, hit.z) }, '+ Marker')));
    });
  };

  const run = async (ev?: Event) => {
    ev?.preventDefault();
    const id = Number(biomeSel.value);
    if (id < 0) return (status.textContent = 'Pick a biome first.');
    const yTxt = yIn.value.trim();
    if (yTxt && !Number.isInteger(Number(yTxt))) return (status.textContent = 'Y must be a whole number.');
    const y = dim === 'nether' ? 64 : yTxt ? Number(yTxt) : CAVE_BIOME_Y[id] ?? 256;
    const origin = origins.find((o) => o.key === originSel.value) ?? origins[0];
    Object.assign(searchState, { biome: id, y: yTxt, origin: origin.key, originPt: { x: origin.x, z: origin.z } });
    go.disabled = true;
    status.textContent = `Searching for ${prettyBiome(bs.biomeNames[id])} near ${origin.x}, ${origin.z}…`;
    results.innerHTML = '';
    try {
      searchState.result = await bs.run(id, y, origin);
      bs.show(searchState.result.hits, color(id));
      renderResults();
      // Show the origin and every result; tapping a result flies to it.
      if (searchState.result.hits.length) bs.fit([origin, ...searchState.result.hits]);
    } catch (e) {
      status.textContent = `Search failed: ${String(e)}`;
    } finally {
      go.disabled = false;
    }
  };

  const form = h('form', { class: 'bsearch', onsubmit: run },
    field('Biome', biomeSel),
    h('div', { class: 'row2' }, field('Near', originSel), yField),
    h('div', { class: 'actions' }, go,
      h('button', { type: 'button', onclick: () => { searchState.result = null; bs.clear(); renderResults(); status.textContent = ''; } }, 'Clear')),
    dim === 'end' && h('p', { class: 'hint' }, 'End zones are Java biomes. In Bedrock all of the End reports as “The End”; the zones still show the main island, the void ring and the outer islands.'),
    status,
    results);
  renderResults();
  if (preset?.autorun) setTimeout(() => run(), 0);
  return form;
}
