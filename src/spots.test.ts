import { describe, expect, it } from 'vitest';
import { mapsUrl, spotKey, spotStats, spotSummaries } from './spots';
import type { Attempt, Session, Spot } from './types';

const spot = (id: string, createdAt = 0): Spot => ({ id, name: id, createdAt });
let n = 0;
const tries = (sessionId: string, trickId: string, pattern: string): Attempt[] =>
  [...pattern].map((c) => ({ id: `a${n++}`, sessionId, trickId, stance: 'regular', landed: c === '1', timestamp: n }));

describe('spots', () => {
  it('reconnaît un même nom malgré casse, accents et espaces', () => {
    expect(spotKey('  Le  Bowl de Bercy ')).toBe(spotKey('le bowl de bercy'));
    expect(spotKey('Skatepark Élysée')).toBe(spotKey('skatepark elysee'));
  });

  it('classe les spots du plus récemment pratiqué au plus ancien, les nouveaux à la fin', () => {
    const sessions: Session[] = [
      { id: 's1', startedAt: 10, spotId: 'a' },
      { id: 's2', startedAt: 30, spotId: 'b' },
      { id: 's3', startedAt: 20, spotId: 'a' },
    ];
    const list = spotSummaries([spot('a'), spot('b'), spot('c', 99)], sessions);
    expect(list.map((x) => [x.spot.id, x.sessions, x.lastVisit])).toEqual([
      ['b', 1, 30],
      ['a', 2, 20],
      ['c', 0, null],
    ]);
  });

  it('compare la réussite ici et ailleurs pour les couples assez tentés', () => {
    const sessions: Session[] = [
      { id: 'here', startedAt: 1, spotId: 'bercy' },
      { id: 'there', startedAt: 2, spotId: 'lab' },
    ];
    const attempts = [...tries('here', 'kickflip', '11110'), ...tries('there', 'kickflip', '1000'), ...tries('here', 'ollie', '11')];
    const s = spotStats('bercy', sessions, attempts);
    expect(s).toMatchObject({ sessions: 1, attempts: 7, landed: 6, rate: 86, lastVisit: 1 });
    expect(s.pairs).toEqual([{ trickId: 'kickflip', stance: 'regular', attempts: 5, rate: 80, elsewhere: 25 }]);
  });

  it('ouvre Plans sur l’adresse si elle est renseignée, sinon cherche le nom', () => {
    expect(mapsUrl({ name: 'Bercy' })).toBe('https://maps.apple.com/?q=Bercy');
    expect(mapsUrl({ name: 'Bercy', address: '  ' })).toBe('https://maps.apple.com/?q=Bercy');
    expect(mapsUrl({ name: 'Bercy', address: '8 bd de Bercy, Paris' })).toBe('https://maps.apple.com/?address=8%20bd%20de%20Bercy%2C%20Paris&q=Bercy');
  });
});
