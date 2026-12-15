// Measurements, for the moment only: the one on the map and the ones you save, kept in this browser tab (session
// storage) for 3 hours at most. Never in the world's data, so never synced, exported or backed up (Command Center's
// Saved Files included): closing the tab, or 3 hours, and they're gone.
import type { Measure } from './model';

const CUR = 'worldatlas.measure.current';
const LIST = 'worldatlas.measures';
export const MEASURE_TTL = 3 * 3600_000;

export interface SavedMeasure { id: string; name: string; m: Measure; at: number }

const memory = new Map<string, string>(); // (where session storage is blocked)
const get = (k: string): string | null => { try { return sessionStorage.getItem(k); } catch { return memory.get(k) ?? null; } };
const set = (k: string, v: string | null) => {
  try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { if (v == null) memory.delete(k); else memory.set(k, v); }
};
const listeners = new Set<() => void>();
const changed = () => { for (const fn of listeners) fn(); };

function readList(now = Date.now()): SavedMeasure[] {
  let all: SavedMeasure[] = [];
  try { all = JSON.parse(get(LIST) ?? '[]'); } catch { all = []; }
  const fresh = Array.isArray(all) ? all.filter((s) => s && s.m && now - s.at < MEASURE_TTL) : [];
  if (fresh.length !== all.length) set(LIST, JSON.stringify(fresh));
  return fresh;
}

export const measures = {
  /** The measurement on the map (null: none). */
  current(now = Date.now()): Measure | null {
    try { const v = JSON.parse(get(CUR) ?? 'null'); return v && v.m && now - v.at < MEASURE_TTL ? v.m : null; } catch { return null; }
  },
  setCurrent(m: Measure | null, now = Date.now()): void { set(CUR, m ? JSON.stringify({ m, at: now }) : null); changed(); },
  /** The saved ones, newest first (older than 3 hours: dropped). */
  saved(now = Date.now()): SavedMeasure[] { return readList(now).sort((a, b) => b.at - a.at); },
  /** Saved, named "Measurement N" (the next number); → it. */
  save(m: Measure, now = Date.now()): SavedMeasure {
    const list = readList(now);
    const n = list.reduce((mx, s) => Math.max(mx, Number(/^Measurement (\d+)$/.exec(s.name)?.[1] ?? 0)), 0) + 1;
    const s: SavedMeasure = { id: `m${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: `Measurement ${n}`, m, at: now };
    set(LIST, JSON.stringify([...list, s])); changed();
    return s;
  },
  remove(id: string, now = Date.now()): void { set(LIST, JSON.stringify(readList(now).filter((s) => s.id !== id))); changed(); },
  clear(): void { set(LIST, null); changed(); },
  onChange(fn: () => void): () => void { listeners.add(fn); return () => listeners.delete(fn); },
};
