import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { Store, validateExport } from '../src/store';
import { _resetDbForTests } from '../src/db';
import { measures } from '../src/measures';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

describe('store', () => {
  it('seeds first-run data and persists across reloads', async () => {
    const s = new Store();
    await s.load();
    expect(s.markers.map((m) => m.name).sort()).toEqual(['Dungeon A', 'Dungeon B']);
    expect(s.categories).toHaveLength(22);
    // (The first run's measure line is for this visit only: not in the world's settings, never exported.)
    expect(s.settings.measure).toBeNull();
    expect(measures.current()).not.toBeNull();
    expect(s.exportData().settings.measure).toBeNull();
    _resetDbForTests();
    const again = new Store();
    await again.load();
    const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);
    expect([...again.markers].sort(byId)).toEqual([...s.markers].sort(byId));
  });

  it('export -> wipe -> import restores exactly', async () => {
    const s = new Store();
    await s.load();
    await s.saveMarker({ ...s.markers[0], id: 'x1', name: 'Nether hub', dim: 'nether', x: -3, y: 70, z: 9, notes: 'ünïcødé ✓', status: 'built', showLinked: true });
    await s.saveCategory({ ...s.categories[0], id: 'custom', name: 'Custom', color: '#123456', icon: 'ship', visible: false, order: 99 });
    const before = s.exportData();
    expect(JSON.stringify(before)).not.toContain('updatedAt');
    const json = JSON.stringify(before);
    await s.wipe();
    expect(s.markers).toHaveLength(0);
    await s.importData(JSON.parse(json));
    _resetDbForTests();
    const reloaded = new Store();
    await reloaded.load();
    const after = reloaded.exportData();
    expect({ ...after, exportedAt: '' }).toEqual({ ...before, exportedAt: '' });
  });

  it('rejects bad files', () => {
    expect(() => validateExport({})).toThrow();
    expect(() => validateExport({ format: 'worldatlas', version: 1, settings: { seed: 'x' }, markers: [], categories: [] })).toThrow(/seed/);
  });
});

describe('statuses and variants', () => {
  it('Fresh and Looted are statuses; each structure category lists its variants (End City with or without a ship…)', async () => {
    const { STATUSES, STATUS_LABEL, VARIANTS, variantLabel, defaultCategories } = await import('../src/model');
    expect(STATUSES).toEqual(['planned', 'fresh', 'found', 'looted', 'built']);
    expect(STATUS_LABEL.fresh).toMatch(/untouched/);
    expect(VARIANTS['end-city'].map(([v]) => v)).toEqual(['plain', 'ship']);
    expect(variantLabel('end-city', 'ship')).toBe('End City with ship');
    expect(variantLabel('end-city', 'nope')).toBe('');
    // (Every category with variants exists as a default category.)
    const ids = new Set(defaultCategories().map((c) => c.id));
    for (const id of Object.keys(VARIANTS)) expect(ids.has(id), id).toBe(true);
  });
});

describe('categories by dimension', () => {
  it('the category lists show what can be in each dimension; your own categories show in all', async () => {
    const { categoryInDim, defaultCategories } = await import('../src/model');
    const inDim = (d: 'overworld' | 'nether' | 'end') => defaultCategories().filter((c) => categoryInDim(c.id, d)).map((c) => c.id);
    expect(inDim('end')).toEqual(['base', 'portal', 'farm', 'point-of-interest', 'end-city']);
    expect(inDim('nether')).toEqual(expect.arrayContaining(['bastion', 'nether-fortress', 'ruined-portal', 'spawner', 'base']));
    expect(inDim('nether')).not.toContain('village');
    expect(inDim('overworld')).not.toContain('end-city'); expect(inDim('overworld')).not.toContain('bastion');
    expect(categoryInDim('my-own-thing', 'end')).toBe(true);
  });
});
