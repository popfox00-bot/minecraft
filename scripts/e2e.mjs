// End-to-end acceptance checks against a running build (default: vite preview).
//   npm run build && npx vite preview --port 4173 &
//   npm run e2e -- http://localhost:4173/
// Uses Playwright (resolved from the local or global install).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const url = process.argv[2] ?? 'http://localhost:4173/';
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => logs.push(m.text()));
page.on('pageerror', (e) => check('no page errors', false, e.message));
page.on('dialog', (d) => d.accept());
const ready = () => page.waitForSelector('html[data-ready="1"]', { timeout: 30000 });

// 1. First run: seed data, measure line, biome spot checks
await page.goto(url);
await ready();
const names = await page.evaluate(() => worldatlas.store.markers.map((m) => m.name).sort());
check('seed markers created', JSON.stringify(names) === '["Dungeon A","Dungeon B"]', names.join(', '));
const label = await page.locator('.measure-label span').textContent();
check('measure line reads ~24.4 blocks', label === '24.4 blocks', label);
const spot = await page.evaluate(async () => {
  const r = {};
  for (const [k, x, z, y] of [['0,0', 0, 0], ['Dungeon A', 1180, -2808], ['Dungeon A @y-5', 1180, -2808, -5], ['Dungeon B', 1204, -2807], ['Dungeon B @y-1', 1204, -2807, -1]])
    r[k] = (await getBiome(x, z, { y, dim: 'overworld' })).name;
  r['nether 0,0'] = (await getBiome(0, 0, { dim: 'nether' })).name;
  return r;
});
console.log('      biome spot checks:', JSON.stringify(spot));
check('getBiome works', spot['0,0'] === 'desert' && spot['Dungeon A'] === 'sparse_jungle');

// 2. Add a marker through the UI, reload, still there
await page.locator('#map').click({ position: { x: 300, y: 300 } });
await page.getByRole('button', { name: /^\+ Add marker at/  }).click();
await page.locator('.mform input').first().fill('E2E Base');
await page.locator('.mform select').first().selectOption('base');
await page.getByRole('button', { name: 'Add marker', exact: true }).click();
await page.waitForTimeout(300);
await page.reload();
await ready();
const afterReload = await page.evaluate(() => worldatlas.store.markers.map((m) => m.name).sort());
check('markers survive reload', afterReload.includes('E2E Base') && afterReload.length === 3, afterReload.join(', '));

// 3. Export (via UI download) -> wipe -> import (via UI file picker) restores exactly
await page.getByRole('button', { name: 'Settings' }).click();
const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export JSON' }).click()]);
const file = path.join(os.tmpdir(), `wa-export-${Date.now()}.json`);
await dl.saveAs(file);
const exported = JSON.parse(fs.readFileSync(file, 'utf8'));
await page.evaluate(() => worldatlas.store.wipe());
await page.reload();
await ready();
const wiped = await page.evaluate(() => worldatlas.store.markers.length);
await page.getByRole('button', { name: 'Settings' }).click();
await page.locator('.settings input[type=file]').setInputFiles(file);
await page.waitForTimeout(500);
await page.reload();
await ready();
const reimported = await page.evaluate(() => worldatlas.store.exportData());
const strip = (o) => JSON.stringify({ ...o, exportedAt: '' });
check('export -> wipe -> import restores exactly', wiped === 0 && strip(reimported) === strip(exported),
  `wiped=${wiped}, markers=${reimported.markers.length}, categories=${reimported.categories.length}`);

// 4. Smoothness while tiles generate: cold cache, pan + zoom, watch the main thread
await page.getByRole('button', { name: 'Settings' }).click();
await page.getByRole('button', { name: 'Clear tile cache' }).click();
await page.locator('.sheet-head button[aria-label="Close"]').click();
const perf = await page.evaluate(async () => {
  const long = [];
  const obs = new PerformanceObserver((l) => l.getEntries().forEach((e) => long.push(e.duration)));
  obs.observe({ type: 'longtask', buffered: false });
  const gaps = [];
  let last = performance.now(), running = true;
  const tick = (t) => { gaps.push(t - last); last = t; if (running) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  const { view } = worldatlas;
  const m = view.map;
  const gen0 = view.biome.stats.generated;
  const t0 = performance.now();
  for (const z of [2, 0, -2, -4, -6, -3, 1]) {
    m.setZoom(z, { animate: false });
    for (let i = 0; i < 6; i++) { m.panBy([180, 90], { animate: false }); await new Promise((r) => setTimeout(r, 120)); }
  }
  // wait for the queue to drain
  while (view.biome.isLoading?.() ?? false) await new Promise((r) => setTimeout(r, 100));
  await new Promise((r) => setTimeout(r, 1500));
  running = false;
  obs.disconnect();
  gaps.sort((a, b) => a - b);
  return {
    seconds: (performance.now() - t0) / 1000,
    tilesGenerated: view.biome.stats.generated - gen0,
    longTasks: long.length,
    longestTaskMs: Math.round(Math.max(0, ...long)),
    frames: gaps.length,
    p95FrameMs: Math.round(gaps[Math.floor(gaps.length * 0.95)]),
    maxFrameMs: Math.round(gaps[gaps.length - 1]),
  };
});
console.log('      perf:', JSON.stringify(perf));
check('tiles generated off-thread during pan/zoom', perf.tilesGenerated > 50, `${perf.tilesGenerated} tiles`);
check('no main-thread jank (p95 frame < 50ms, no long task > 150ms)', perf.p95FrameMs < 50 && perf.longestTaskMs < 150,
  `p95 ${perf.p95FrameMs}ms, max frame ${perf.maxFrameMs}ms, long tasks ${perf.longTasks} (longest ${perf.longestTaskMs}ms)`);

// 4b. Tiles exist at every zoom level in the Overworld (GridLayer minZoom regression)
const missing = [];
for (const d of ['overworld']) {
  await page.evaluate((d) => worldatlas.store.updateSettings({ dim: d }), d);
  for (const z of [-6, -4, -2, 0, 2, 5]) {
    await page.evaluate((z) => { worldatlas.view.map.setZoom(z, { animate: false }); }, z);
    await page.waitForTimeout(900);
    const n = await page.evaluate(() => document.querySelectorAll('.leaflet-tile-pane .leaflet-layer:first-child canvas.leaflet-tile-loaded').length);
    if (!n) missing.push(`${d}@${z}`);
  }
}
await page.evaluate(() => worldatlas.store.updateSettings({ dim: 'overworld' }));
check('biome tiles render at zoom -6..5 in the Overworld', missing.length === 0, missing.join(', ') || 'all present');

// 5. Nether tab
await page.getByRole('tab', { name: 'Nether' }).click();
await page.waitForTimeout(800);
const dim = await page.evaluate(() => worldatlas.store.settings.dim);
check('nether tab switches dimension', dim === 'nether');
// (No Nether biome map: it doesn't match Bedrock. A note says so; no biome in the readout.)
const netherInfo = await page.evaluate(() => ({
  biomeLayer: worldatlas.view.map.hasLayer(worldatlas.view.biome),
  note: document.querySelector('.dim-note:not([hidden])')?.textContent ?? '',
  readout: document.querySelector('.ro-biome')?.textContent ?? '',
}));
check('Nether: no biome map, a note says why, no biome readout', !netherInfo.biomeLayer && /don.t match Bedrock/.test(netherInfo.note) && netherInfo.readout === '', JSON.stringify(netherInfo));

// 6. End tab
await page.getByRole('tab', { name: 'End' }).click();
await page.waitForTimeout(500);
await page.evaluate(() => { worldatlas.view.map.setZoom(-3, { animate: false }); });
await page.waitForTimeout(1500);
const endInfo = await page.evaluate(async () => ({
  dim: worldatlas.store.settings.dim,
  tiles: document.querySelectorAll('.leaflet-tile-pane .leaflet-layer:first-child canvas.leaflet-tile-loaded').length,
  biomeLayer: worldatlas.view.map.hasLayer(worldatlas.view.biome),
  note: document.querySelector('.dim-note:not([hidden])')?.textContent ?? '',
  centre: (await getBiome(0, 0, { dim: 'end' })).name,
  outer: (await getBiome(1500, 0, { dim: 'end' })).name,
}));
check('End tab: no End terrain drawn (it doesn\'t match Bedrock), with a note', endInfo.dim === 'end' && endInfo.tiles === 0 && !endInfo.biomeLayer && /End islands don.t match Bedrock/.test(endInfo.note),
  `${endInfo.tiles} tiles, note: ${endInfo.note.slice(0, 60)}`);

// 7. Biome search: type a biome in the Go-to box (overworld), get numbered results
await page.getByRole('tab', { name: 'Overworld' }).click();
await page.waitForTimeout(400);
await page.evaluate(() => worldatlas.view.goTo(1180, -2808, 0, false));
await page.locator('.goto input').fill('cherry grove');
await page.locator('.goto input').press('Enter');
await page.waitForSelector('.hits li', { timeout: 30000 });
const hits = await page.$$eval('.hits .mitem-name', (els) => els.map((e) => e.textContent));
const pins = await page.locator('.hit').count();
const verified = await page.evaluate(async (list) => {
  let ok = 0;
  for (const t of list) { const [x, z] = t.split(',').map(Number); if ((await getBiome(x, z, { dim: 'overworld' })).name === 'cherry_grove') ok++; }
  return ok;
}, hits);
check('biome search finds nearest cherry groves', hits.length >= 3 && pins === hits.length && verified >= hits.length - 1,
  `${hits.length} results, ${pins} pins, ${verified} verified at block level; nearest ${hits[0]}`);
await page.screenshot({ path: path.join(os.tmpdir(), 'wa-biome-search.png') });

// 7b. Suggested End Cities: boxes first, predictions unlock as finds match
await page.locator('.sheet-head button[aria-label="Close"]').click().catch(() => {});
await page.getByRole('button', { name: 'Search' }).click(); await page.locator('.search-switch').getByRole('tab', { name: 'Structures' }).click();
await page.waitForSelector('.struct-card');
await page.getByRole('tab', { name: 'End Cities' }).click();
await page.waitForSelector('.struct-card');
const s0 = await page.evaluate(() => ({ dim: worldatlas.store.settings.dim, conf: worldatlas.structState().assessment.confidence, kind: document.querySelector('.structs .hits .mitem-sub')?.textContent }));
check('End City panel starts with search boxes only', s0.dim === 'end' && s0.conf === 'none' && /search box/.test(s0.kind ?? ''), JSON.stringify(s0));
await page.screenshot({ path: path.join(os.tmpdir(), 'wa-struct-none.png') });
// pretend the formula is right: place finds near low-32 predictions (as a player would, a few blocks off)
const addFinds = (regions) => page.evaluate(async (regions) => {
  const { bedrock, store } = worldatlas;
  const v = bedrock.seedVariants(store.settings.seed)[0];
  for (const [i, [rx, rz]] of regions.entries()) {
    const p = bedrock.candidateBlock(bedrock.END_CITY, v.seed32, rx, rz);
    await store.saveMarker({ id: `ec-${rx}-${rz}`, name: `City ${rx},${rz}`, categoryId: 'end-city', x: p.x + 6, y: 70, z: p.z - 4, dim: 'end', notes: '', status: 'found', createdAt: new Date().toISOString(), showLinked: false });
  }
  await new Promise((r) => setTimeout(r, 200));
  const st = worldatlas.structState();
  return { conf: st.assessment.confidence, pins: !!st.pinVariant, card: document.querySelector('.struct-card')?.textContent };
}, regions);
const s1 = await addFinds([[4, 1]]);
const s2 = await addFinds([[-4, 3]]);
const s4 = await addFinds([[5, -5], [-3, -6]]);
check('confidence grows with matching finds (1 → possible, 2 → likely, 4 → confirmed)',
  s1.conf === 'possible' && s2.conf === 'likely' && s4.conf === 'confirmed' && s4.pins && /matches 4 of 4/.test(s4.card ?? ''),
  `${s1.conf} → ${s2.conf} → ${s4.conf}`);
await page.evaluate(() => worldatlas.view.goTo(1600, 500, -1, false));
await page.waitForTimeout(800);
await page.screenshot({ path: path.join(os.tmpdir(), 'wa-struct-confirmed.png') });
// a find in the right grid box but nowhere near the prediction breaks the match
const s5 = await page.evaluate(async () => {
  const { bedrock, store } = worldatlas;
  const v = bedrock.seedVariants(store.settings.seed)[0];
  const p = bedrock.candidateBlock(bedrock.END_CITY, v.seed32, 6, 6);
  const b = bedrock.spawnBox(bedrock.END_CITY, 6, 6);
  const x = p.x - b.x0 > 72 ? b.x0 + 4 : b.x1 - 4, z = p.z - b.z0 > 72 ? b.z0 + 4 : b.z1 - 4;
  await store.saveMarker({ id: 'ec-bad', name: 'Odd city', categoryId: 'end-city', x, y: 70, z, dim: 'end', notes: '', status: 'found', createdAt: new Date().toISOString(), showLinked: false });
  await new Promise((r) => setTimeout(r, 200));
  const st = worldatlas.structState();
  return { conf: st.assessment.confidence, pins: !!st.pinVariant };
});
check('a find that no formula predicts hides exact pins', (s5.conf === 'mismatch' && !s5.pins) || s5.conf !== 'confirmed', JSON.stringify(s5));

// 7c. Nether: the user's real finds (fortress 155,-340 via blaze spawner; bastion -184,-104)
await page.getByRole('tab', { name: 'Bastions & Fortresses' }).click();
await page.waitForFunction(() => worldatlas.structState().kind.id === 'nether' && worldatlas.store.settings.dim === 'nether');
const n0 = await page.evaluate(() => worldatlas.structState().assessment.confidence);
const n1 = await page.evaluate(async () => {
  const { store } = worldatlas;
  const base = { y: 70, dim: 'nether', notes: '', status: 'found', createdAt: new Date().toISOString(), showLinked: false };
  await store.saveMarker({ ...base, id: 'nf', name: 'Blaze fortress', categoryId: 'nether-fortress', x: 155, z: -340 });
  await store.saveMarker({ ...base, id: 'nb', name: 'Bastion', categoryId: 'bastion', x: -184, z: -104 });
  await new Promise((r) => setTimeout(r, 300));
  const st = worldatlas.structState();
  return {
    conf: st.assessment.confidence,
    variant: st.pinVariant?.id,
    card: document.querySelector('.struct-card')?.textContent,
    first: [...document.querySelectorAll('.structs .hits .mitem-sub')].slice(0, 3).map((e) => e.textContent),
  };
});
check('Nether: real fortress + bastion finds match with types', n0 === 'none' && n1.conf === 'likely' && n1.variant === 'low32' && /matches 2 of 2/.test(n1.card ?? ''),
  `${n0} → ${n1.conf} (${n1.variant})`);
check('Nether suggestions show type and Overworld portal coords', n1.first.length > 0 && n1.first.every((t) => /Predicted (bastion|fortress) .*Overworld portal/.test(t ?? '')), n1.first[0] ?? '');
await page.evaluate(() => worldatlas.view.goTo(0, -200, -2, false));
await page.waitForTimeout(800);
await page.screenshot({ path: path.join(os.tmpdir(), 'wa-struct-nether.png') });
// a bastion marker where a fortress is predicted is a type mismatch
const n2 = await page.evaluate(async () => {
  await worldatlas.store.saveMarker({ ...worldatlas.store.marker('nf'), categoryId: 'bastion' });
  await new Promise((r) => setTimeout(r, 300));
  return worldatlas.structState().assessment.confidence;
});
check('Nether: wrong structure type is a mismatch', n2 === 'mismatch', n2);

// 7d. Overworld structures: villages show search boxes; temples (unverified pins) only where the biome allows
await page.locator('.struct-tabs').getByRole('tab', { name: 'Villages' }).click();
await page.waitForFunction(() => worldatlas.structState().kind.id === 'village' && worldatlas.store.settings.dim === 'overworld');
await page.waitForFunction(() => document.querySelectorAll('.structs .hits .mitem').length > 0, null, { timeout: 30000 });
const v0 = await page.evaluate(() => ({ conf: worldatlas.structState().assessment.confidence, first: document.querySelector('.structs .hits .mitem-sub')?.textContent }));
check('Villages: search boxes first (Overworld)', v0.conf === 'none' && /Centre of search box/.test(v0.first ?? ''), JSON.stringify(v0));
await page.evaluate(() => worldatlas.store.updateSettings({ structUnverified: true }));
await page.locator('.struct-tabs').getByRole('tab', { name: 'Temples' }).click();
await page.waitForFunction(() => worldatlas.structState().kind.id === 'temple' && worldatlas.structState().unverified);
await page.waitForFunction(() => document.querySelectorAll('.structs .hits .mitem').length > 0, null, { timeout: 60000 });
const t1 = await page.evaluate(async () => {
  const rows = [...document.querySelectorAll('.structs .hits .mitem')].map((b) => ({ xz: b.querySelector('.mitem-name').textContent, what: b.querySelector('.mitem-sub').textContent }));
  const allow = { desert: 'desert pyramid', jungle: 'jungle temple', bamboo_jungle: 'jungle temple', swamp: 'witch hut', mangrove_swamp: 'witch hut', snowy_plains: 'igloo', snowy_taiga: 'igloo', snowy_slopes: 'igloo' };
  const out = [];
  for (const r of rows) { const [x, z] = r.xz.split(',').map(Number); const b = (await getBiome(x, z, { dim: 'overworld' })).name; out.push({ ...r, b, ok: allow[b] != null && r.what.includes(allow[b]) }); }
  return out;
});
check('Temples: each suggestion is in a biome that allows it, the right kind', t1.length > 0 && t1.every((r) => r.ok), t1.slice(0, 2).map((r) => `${r.xz} ${r.b}`).join('; '));
await page.evaluate(() => worldatlas.store.updateSettings({ structUnverified: false }));

// 7e. Slime chunks and the portal planner (Tools)
await page.evaluate(() => worldatlas.store.updateSettings({ slimeChunks: true }));
await page.getByRole('button', { name: 'Tools' }).click();
const slimeRow = page.locator('.tools .hits .mitem').first();
await slimeRow.waitFor();
await slimeRow.click();
await page.waitForTimeout(500);
const ro = await page.evaluate(() => document.querySelector('.ro-sub')?.textContent ?? '');
check('Slime chunks: the nearest, and the readout says so there', /slime chunk/.test(ro), ro);
await page.evaluate(async () => {
  await worldatlas.store.saveMarker({ id: 'np', name: 'Old Nether portal', categoryId: 'portal', x: 110, y: 64, z: 95, dim: 'nether', notes: '', status: 'built', createdAt: new Date().toISOString(), showLinked: false });
});
await page.getByRole('button', { name: 'Tools' }).click();
await page.getByLabel('Portal direction').selectOption('overworld');
await page.getByLabel('Portal X').fill('800'); await page.getByLabel('Portal Y').fill('64'); await page.getByLabel('Portal Z').fill('800');
const plan = await page.locator('.plan-out').textContent();
check('Portal planner: Nether spot by floor division, and a nearby portal warned about', /100, 64, 100/.test(plan) && /Old Nether portal/.test(plan), plan.slice(0, 160));
await page.screenshot({ path: path.join(os.tmpdir(), 'wa-portal.png') });

// 7f. Measure: a menu (Measure between two points, Convert); a measurement saved and deleted, for now only
await page.locator('.sheet-head button[aria-label="Close"]').click().catch(() => {});
await page.getByRole('button', { name: 'Measure', exact: true }).click();
await page.getByRole('button', { name: /^Measure between two points/ }).click();
await page.locator('#map').click({ position: { x: 300, y: 400 } });
await page.locator('#map').click({ position: { x: 420, y: 400 } });
await page.locator('.measure-panel .measure-main').waitFor();
const measured = await page.locator('.measure-panel .measure-main').textContent();
await page.getByRole('button', { name: 'Save', exact: true }).click();
const savedNames = await page.locator('.measure-list .mitem-name').allTextContents();
const exportedMeasure = await page.evaluate(() => worldatlas.store.exportData().settings.measure ?? null);
check('Measure: two taps measured, saved for now, never exported', /blocks/.test(measured) && savedNames.length === 1 && /^Measurement 1 · /.test(savedNames[0]) && exportedMeasure === null, `${measured} · ${savedNames.join(', ')}`);
await page.getByRole('button', { name: 'Delete Measurement 1' }).click();
const afterDelete = await page.locator('.measure-list .mitem-name').count();
await page.getByRole('button', { name: /^Convert/ }).click();
await page.getByLabel('Overworld X, Z').fill('800, -1600');
const nether = await page.getByLabel('Nether X, Z').inputValue();
check('Measure → Convert: Overworld ⇄ Nether, and a saved measurement deleted', afterDelete === 0 && nether === '100, -200', `${afterDelete} left · Nether ${nether}`);

// 7g. Structure details: a spawner's type (Blaze first in the Nether), an End City's houses and ship, and names made
// from them (a second the same gets " (1)")
await page.locator('.sheet-head button[aria-label="Close"]').click().catch(() => {});
const fld = (f, label) => f.locator('label.field').filter({ has: page.locator(`span:text-is("${label}")`) }).locator('select, input').first();
const newSpawner = async () => {
  await page.getByRole('button', { name: 'Add marker at map centre' }).click();
  const f = page.locator('.mform');
  await fld(f, 'Dimension').selectOption('nether'); await fld(f, 'Category').selectOption('spawner');
  return f;
};
let f = await newSpawner();
const firstType = await fld(f, 'Type').inputValue(); const firstName = await fld(f, 'Name').inputValue();
await f.getByRole('button', { name: 'Add marker', exact: true }).click(); await page.waitForTimeout(300);
f = await newSpawner();
const secondName = await fld(f, 'Name').inputValue();
await fld(f, 'Type').selectOption('magma-cube');
const magma = await fld(f, 'Name').inputValue();
await fld(f, 'Dimension').selectOption('end'); await fld(f, 'Category').selectOption('end-city');
await fld(f, 'Houses').selectOption('2'); await f.getByLabel('End ship').check();
const endName = await fld(f, 'Name').inputValue();
await fld(f, 'Name').fill('My base city'); await fld(f, 'Houses').selectOption('3');
const typed = await fld(f, 'Name').inputValue();
await page.locator('.sheet-head button[aria-label="Close"]').click();
check('Structure details: Blaze first in the Nether, names from the details, a second gets (1), your own name kept',
  firstType === 'blaze' && firstName === 'Blaze Spawner' && secondName === 'Blaze Spawner (1)' && magma === 'Magma Cube Spawner' && endName === 'End City · 2 Houses · with Ship' && typed === 'My base city',
  [firstType, firstName, secondName, magma, endName, typed].join(' | '));

await browser.close();

// 8. Cross-device sync: two separate browser profiles, one fake Apps Script backend
const { loadAppsScript } = await import('./fake-apps-script.mjs');
const gs = loadAppsScript({ key: 'e2e-key' });
const GS_URL = 'https://script.google.com/macros/s/E2E/exec';
const b2 = await chromium.launch();
async function device() {
  const ctx = await b2.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.route('https://script.google.com/**', async (route) => {
    const body = route.request().postData() ?? '{}';
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(gs.post(body)) });
  });
  const p = await ctx.newPage();
  p.on('dialog', (d) => d.accept());
  await p.goto(url);
  await p.waitForSelector('html[data-ready="1"]', { timeout: 30000 });
  await p.getByRole('button', { name: 'Settings' }).click();
  await p.getByRole('textbox', { name: 'Web app URL' }).fill(GS_URL);
  await p.getByLabel('Sync key').fill('e2e-key');
  await p.getByRole('button', { name: 'Connect' }).click();
  await p.waitForSelector('text=Synced', { timeout: 15000 });
  await p.locator('.sheet-head button[aria-label="Close"]').click();
  return p;
}
const A = await device();
const B = await device();
await A.locator('#map').click({ position: { x: 400, y: 400 } });
await A.getByRole('button', { name: /^\+ Add marker at/ }).click();
await A.locator('.mform input').first().fill('Synced Base');
await A.getByRole('button', { name: 'Add marker', exact: true }).click();
await A.waitForTimeout(2500); // debounce + round trip
await B.reload();
await B.waitForSelector('html[data-ready="1"]');
await B.waitForTimeout(800);
const bNames = await B.evaluate(() => worldatlas.store.markers.map((m) => m.name).sort());
check('marker added on device A appears on device B', bNames.includes('Synced Base') && bNames.length === 3, bNames.join(', '));
await B.evaluate(() => worldatlas.store.deleteMarker('seed-dungeon-a'));
await B.waitForTimeout(2500);
await A.evaluate(() => worldatlas.syncer.syncNow());
const aNames = await A.evaluate(() => worldatlas.store.markers.map((m) => m.name).sort());
check('deletion on device B reaches device A', !aNames.includes('Dungeon A') && aNames.includes('Synced Base'), aNames.join(', '));
const same = await Promise.all([A, B].map((p) => p.evaluate(() => JSON.stringify(worldatlas.store.snapshot().markers.map((m) => [m.id, m.name]).sort()))));
check('devices converge', same[0] === same[1]);
await b2.close();

// Narrow windows (a split screen beside the game): the panel is a half-height sheet; a tap on the map or Esc
// closes it, the readout stays above it; the dimension tabs keep their own colours whichever is shown.
{
  const nb = await chromium.launch(); const n = await nb.newPage({ viewport: { width: 420, height: 900 } });
  await n.goto(url); await n.waitForSelector('html[data-ready="1"]', { timeout: 30000 });
  await n.getByRole('button', { name: 'Search' }).click(); await n.waitForTimeout(400);
  const half = await n.evaluate(() => { const s = document.querySelector('.sheet').getBoundingClientRect(); const r = document.querySelector('.readout').getBoundingClientRect(); return { h: s.height / innerHeight, readoutAbove: r.bottom <= s.top + 1 }; });
  check('narrow window: the panel is half the height, the readout above it', half.h > 0.45 && half.h < 0.55 && half.readoutAbove, JSON.stringify(half));
  await n.mouse.click(210, 300); await n.waitForTimeout(300);
  const tapClosed = await n.evaluate(() => !document.querySelector('.sheet').classList.contains('open'));
  await n.getByRole('button', { name: 'Settings' }).click(); await n.waitForTimeout(300); await n.keyboard.press('Escape'); await n.waitForTimeout(300);
  const escClosed = await n.evaluate(() => !document.querySelector('.sheet').classList.contains('open'));
  check('narrow window: a map tap and Esc close the panel', tapClosed && escClosed, `tap ${tapClosed}, Esc ${escClosed}`);
  // One Search button: Biomes and Structures in one panel, switched at its top.
  await n.getByRole('button', { name: 'Search' }).click(); await n.locator('.search-switch').getByRole('tab', { name: 'Biomes' }).click(); await n.waitForTimeout(200);
  const biomeTitle = await n.locator('.sheet-head h2').textContent();
  await n.locator('.search-switch').getByRole('tab', { name: 'Structures' }).click(); await n.waitForTimeout(300);
  const structTitle = await n.locator('.sheet-head h2').textContent();
  check('one Search button: Biomes and Structures, switched at its top', /Find biome/.test(biomeTitle) && /^Suggested /.test(structTitle) && await n.locator('.sheet-head svg.glyph').count() === 1, `${biomeTitle} / ${structTitle}`);
  await n.keyboard.press('Escape');
  const colours = await n.evaluate(() => [...document.querySelectorAll('.topbar .tabs .tab')].map((t) => getComputedStyle(t).color));
  check('the dimension tabs each have their own colour', new Set(colours).size === 3, colours.join(' | '));
  await nb.close();
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
