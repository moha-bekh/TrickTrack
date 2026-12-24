import { describe, expect, it } from 'vitest';
import { pairTimeline, trends } from './progress';
import type { Attempt, Land, Trick } from './types';

const DAY = 86_400_000;
const trick = (id: string, extra: Partial<Trick> = {}): Trick => ({ id, name: id, category: 'flat', level: 1, stances: ['regular'], custom: false, archived: false, ...extra });
const att = (sessionId: string, trickId: string, landed: boolean, timestamp: number): Attempt => ({ id: `${sessionId}${trickId}${timestamp}`, sessionId, trickId, stance: 'regular', landed, timestamp });
const land = (sessionId: string, trickId: string, timestamp: number): Land => ({ id: `l${sessionId}${trickId}${timestamp}`, sessionId, trickId, stance: 'regular', timestamp });

describe('évolution d’un trick', () => {
  it('une ligne par séance : posés libres + exam, réussite en exam seulement', () => {
    const tl = pairTimeline(
      [att('s2', 'ollie', true, 20), att('s2', 'ollie', false, 21), att('s2', 'kickflip', true, 22)],
      [land('s1', 'ollie', 10), land('s1', 'ollie', 11), land('s2', 'ollie', 23)],
      'ollie',
      'regular',
    );
    expect(tl).toEqual([
      { sessionId: 's1', date: 10, landed: 2, free: 2, attempts: 0, examLanded: 0, rate: null },
      { sessionId: 's2', date: 20, landed: 2, free: 1, attempts: 2, examLanded: 1, rate: 50 },
    ]);
  });

  it('tendance sur 30 jours comparée aux 30 d’avant, tricks archivés exclus', () => {
    const now = 100 * DAY;
    const r = trends(
      [trick('ollie'), trick('kickflip'), trick('old', { archived: true })],
      [att('a', 'kickflip', true, now - 5 * DAY), att('a', 'kickflip', false, now - 5 * DAY + 1)],
      [land('b', 'ollie', now - 40 * DAY), land('b', 'ollie', now - 45 * DAY), land('c', 'ollie', now - 2 * DAY), land('d', 'old', now)],
      now,
    );
    expect(r.map((t) => [t.trickId, t.total, t.recent, t.previous, t.sessions])).toEqual([
      ['ollie', 3, 1, 2, 2],
      ['kickflip', 1, 1, 0, 1],
    ]);
  });
});
