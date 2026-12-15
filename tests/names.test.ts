import { describe, it, expect } from 'vitest';
import { autoMarkerName, defaultVariant, markerDetail, uniqueName, variantsIn } from '../src/model';

describe('structure details and names', () => {
  it('spawner types by dimension; Blaze first in the Nether', () => {
    expect(variantsIn('spawner', 'overworld').map(([v]) => v)).toEqual(['zombie', 'skeleton', 'spider', 'cave-spider', 'silverfish', 'trial']);
    expect(variantsIn('spawner', 'nether').map(([v]) => v)).toEqual(['blaze', 'magma-cube']);
    expect(defaultVariant('spawner', 'nether')).toBe('blaze');
    expect(defaultVariant('spawner', 'overworld')).toBe('');
  });
  it('names from the details', () => {
    expect(autoMarkerName('Spawner', { categoryId: 'spawner', variant: 'cave-spider' })).toBe('Cave Spider Spawner');
    expect(autoMarkerName('Spawner', { categoryId: 'spawner', variant: 'trial' })).toBe('Trial Spawner');
    expect(autoMarkerName('Spawner', { categoryId: 'spawner' })).toBe('Spawner');
    expect(autoMarkerName('Village', { categoryId: 'village', variant: 'desert' })).toBe('Desert Village');
    expect(autoMarkerName('Bastion', { categoryId: 'bastion', variant: 'bridge' })).toBe('Bastion · Bridge');
    expect(autoMarkerName('End City', { categoryId: 'end-city', houses: 2, variant: 'ship' })).toBe('End City · 2 Houses · with Ship');
    expect(autoMarkerName('End City', { categoryId: 'end-city', houses: 1 })).toBe('End City · 1 House');
    expect(autoMarkerName('End City', { categoryId: 'end-city', houses: 5 })).toBe('End City · 5+ Houses');
    expect(markerDetail({ categoryId: 'end-city', variant: 'ship' })).toBe('with Ship');
  });
  it('a name already used gets (1), (2)…', () => {
    expect(uniqueName('Blaze Spawner', ['Dungeon A'])).toBe('Blaze Spawner');
    expect(uniqueName('Blaze Spawner', ['Blaze Spawner'])).toBe('Blaze Spawner (1)');
    expect(uniqueName('Blaze Spawner', ['blaze spawner', 'Blaze Spawner (1)'])).toBe('Blaze Spawner (2)');
  });
});
