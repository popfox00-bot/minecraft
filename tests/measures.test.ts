import { describe, it, expect, beforeEach } from 'vitest';
import { measures, MEASURE_TTL } from '../src/measures';

const m = (x: number) => ({ dim: 'overworld' as const, a: { x: 0, z: 0 }, b: { x, z: 0 } });

describe('measurements, for now only', () => {
  beforeEach(() => { measures.clear(); measures.setCurrent(null); });
  it('saved ones are numbered, newest first, deleted one by one or all', () => {
    const a = measures.save(m(10), 1000); const b = measures.save(m(20), 2000);
    expect([a.name, b.name]).toEqual(['Measurement 1', 'Measurement 2']);
    expect(measures.saved(3000).map((s) => s.name)).toEqual(['Measurement 2', 'Measurement 1']);
    measures.remove(a.id, 3000);
    expect(measures.saved(3000).map((s) => s.name)).toEqual(['Measurement 2']);
    expect(measures.save(m(5), 4000).name).toBe('Measurement 3');
    measures.clear(); expect(measures.saved(5000)).toEqual([]);
  });
  it('kept 3 hours at most, the one on the map too', () => {
    measures.save(m(10), 0); measures.setCurrent(m(7), 0);
    expect(measures.saved(MEASURE_TTL - 1)).toHaveLength(1); expect(measures.current(MEASURE_TTL - 1)).not.toBeNull();
    expect(measures.saved(MEASURE_TTL + 1)).toHaveLength(0); expect(measures.current(MEASURE_TTL + 1)).toBeNull();
  });
  it('tells the map when they change', () => {
    let n = 0; const off = measures.onChange(() => n++);
    measures.setCurrent(m(3)); measures.save(m(3)); off(); measures.clear();
    expect(n).toBe(2);
  });
});
