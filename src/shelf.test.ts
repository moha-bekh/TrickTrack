import { describe, expect, it } from 'vitest';
import { defaultShelf, shelf, shelfCounts } from './shelf';
import { allStats } from './stats';
import type { Attempt, Land, Trick } from './types';

const trick = (id: string, level: 1 | 2 | 3 = 1, extra: Partial<Trick> = {}): Trick => ({
  id, name: id, category: 'flat', level, stances: ['regular', 'fakie'], custom: false, archived: false, belt: 'blanche', ...extra,
});
const land = (trickId: string, n: number): Land[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${trickId}${i}`, sessionId: 's', trickId, stance: 'regular', timestamp: i + 1 }));
const tries = (trickId: string, landed: number, total: number): Attempt[] =>
  Array.from({ length: total }, (_, i) => ({ id: `${trickId}a${i}`, sessionId: 's', trickId, stance: 'regular', landed: i < landed, timestamp: 100 + i }));

describe('liste filtrée de l’accueil', () => {
  const tricks = [trick('ollie'), trick('kickflip', 3), trick('heelflip', 3), trick('shuv', 2), trick('old', 1, { archived: true })];
  const stats = allStats(tricks, [...tries('shuv', 2, 10), ...tries('heelflip', 5, 10)], [...land('ollie', 5), ...land('kickflip', 1), ...land('old', 3)]);

  it('débloqués : les moins posés d’abord, tricks archivés exclus', () => {
    expect(shelf(tricks, stats, 'unlocked').map((r) => r.trickId)).toEqual(['kickflip', 'ollie']);
  });

  it('rodage : les meilleurs scores d’abord', () => {
    expect(shelf(tricks, stats, 'progress').map((r) => r.trickId)).toEqual(['heelflip', 'shuv']);
  });

  it('nouveaux : dans l’ordre de progression, regular avant fakie', () => {
    expect(shelf(tricks, stats, 'never').map((r) => `${r.trickId}|${r.stance}`)).toEqual(['ollie|fakie', 'shuv|fakie', 'heelflip|fakie', 'kickflip|fakie']);
  });

  it('compte par filtre et choisit le premier non vide', () => {
    const counts = shelfCounts(tricks, stats);
    expect(counts).toEqual({ unlocked: 2, progress: 2, solid: 0, acquired: 0, never: 4 });
    expect(defaultShelf(counts)).toBe('unlocked');
    expect(defaultShelf({ unlocked: 0, progress: 0, solid: 0, acquired: 0, never: 0 })).toBe('never');
  });
});
