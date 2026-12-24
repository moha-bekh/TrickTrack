import { describe, expect, it } from 'vitest';
import { activityState, applyTaps, tapAttemptId, type LiveTap } from './liveTaps';
import type { LiveView } from './session';
import type { Attempt, Pair, Session, Trick } from './types';

const session: Session = { id: 's1', startedAt: 1000 };
const ollie = { trickId: 'ollie', stance: 'regular' as const };
const kickflip = { trickId: 'kickflip', stance: 'fakie' as const };
const tap = (id: string, timestamp: number, landed = true, extra: Partial<LiveTap> = {}): LiveTap => ({ id, sessionId: 's1', landed, timestamp, ...extra });
const trick = (id: string, extra: Partial<Trick> = {}): Trick => ({
  id,
  name: id,
  category: 'flat',
  level: 1,
  stances: ['regular', 'fakie'],
  custom: false,
  archived: false,
  ...extra,
});

describe('applyTaps', () => {
  it('transforme chaque tap en tentative sur le couple en cours, à son horodatage', () => {
    const out = applyTaps([tap('a', 2000, true), tap('b', 3000, false)], session, ollie);
    expect(out).toEqual([
      { id: 'tap-a', sessionId: 's1', trickId: 'ollie', stance: 'regular', landed: true, timestamp: 2000 },
      { id: 'tap-b', sessionId: 's1', trickId: 'ollie', stance: 'regular', landed: false, timestamp: 3000 },
    ]);
  });

  it('préfère le couple affiché au moment du tap', () => {
    const out = applyTaps([tap('a', 2000, true, { trickId: 'kickflip', stance: 'fakie' })], session, ollie);
    expect(out[0]).toMatchObject(kickflip);
  });

  it('ignore les taps sans couple, d’une autre session, ou sans session', () => {
    expect(applyTaps([tap('a', 2000)], session, null)).toEqual([]);
    expect(applyTaps([{ ...tap('a', 2000), sessionId: 'other' }], session, ollie)).toEqual([]);
    expect(applyTaps([tap('a', 2000)], null, ollie)).toEqual([]);
  });

  it('garde un tap reçu après la fin de sa session', () => {
    expect(applyTaps([tap('a', 2000, true, kickflip)], { ...session, endedAt: 1500 }, null)).toMatchObject([{ id: 'tap-a', ...kickflip, timestamp: 2000 }]);
  });

  it('une position inconnue retombe sur le couple en cours', () => {
    expect(applyTaps([tap('a', 2000, true, { trickId: 'kickflip', stance: 'mongo' })], session, ollie)[0]).toMatchObject(ollie);
  });

  it('écarte un couple invalide quand le répertoire est fourni', () => {
    const tricks = [trick('ollie'), trick('kickflip', { archived: true })];
    expect(applyTaps([tap('a', 2000, true, { ...kickflip })], session, ollie, tricks)).toEqual([]);
    expect(applyTaps([tap('a', 2000, true, { trickId: 'ollie', stance: 'switch' })], session, null, tricks)).toEqual([]);
    expect(applyTaps([tap('a', 2000)], session, { trickId: 'ghost', stance: 'regular' }, tricks)).toEqual([]);
    expect(applyTaps([tap('a', 2000)], session, ollie, tricks)).toHaveLength(1);
  });

  it('ne compte un tap qu’une fois et reste identique si on le rejoue', () => {
    const taps = [tap('a', 2000), tap('a', 2000), tap('b', 2500)];
    const once = applyTaps(taps, session, ollie);
    expect(once.map((a) => a.id)).toEqual(['tap-a', 'tap-b']);
    expect(applyTaps(taps, session, ollie)).toEqual(once);
    expect(tapAttemptId({ id: 'a' })).toBe('tap-a');
  });

  it('trie par horodatage, strictement croissant, jamais avant le début de la session', () => {
    const out = applyTaps([tap('c', 3000), tap('a', 500), tap('b', 3000)], session, ollie);
    expect(out.map((a) => [a.id, a.timestamp])).toEqual([
      ['tap-a', 1000],
      ['tap-b', 3000],
      ['tap-c', 3001],
    ]);
  });
});

describe('activityState', () => {
  const attempt = (landed: boolean, pair: Pair = ollie): Attempt => ({ id: String(Math.random()), sessionId: 's1', ...pair, landed, timestamp: 1 });
  const view = (over: Partial<LiveView>): LiveView =>
    ({
      session,
      pair: ollie,
      trick: trick('ollie', { name: 'Ollie' }),
      valid: true,
      stats: { score: 7 },
      pairSession: { attempts: 3, landed: 2 },
      sessionAttempts: [attempt(true), attempt(true), attempt(false), attempt(false, kickflip)],
      exam: true,
      sessionLands: [],
      ...over,
    }) as LiveView;

  it('résume le couple et la session', () => {
    expect(activityState(view({}), 'Choisis')).toEqual({
      trick: 'Ollie R',
      trickId: 'ollie',
      stance: 'regular',
      sessionAttempts: 4,
      sessionLanded: 2,
      pairAttempts: 3,
      pairLanded: 2,
      score: '7/10',
      free: false,
    });
  });

  it('sans couple valide : pas de couple, score vide', () => {
    const s = activityState(view({ valid: false }), 'Choisis');
    expect(s).toMatchObject({ trick: 'Choisis', pairAttempts: 0, score: '–', sessionAttempts: 4 });
    expect(s.trickId).toBeUndefined();
  });

  it('score inconnu affiché comme un tiret', () => {
    expect(activityState(view({ stats: { score: null } as LiveView['stats'] }), 'x').score).toBe('–');
  });

  it('en mode libre : posés de la séance et total, sans score', () => {
    const land = (pair: Pair = ollie) => ({ id: String(Math.random()), sessionId: 's1', ...pair, timestamp: 1 });
    const s = activityState(
      view({ exam: false, sessionLands: [land(), land(), land(kickflip)], stats: { score: null, landedTotal: 9 } as LiveView['stats'] }),
      'x',
    );
    expect(s).toMatchObject({ sessionAttempts: 3, sessionLanded: 3, pairAttempts: 2, pairLanded: 2, score: '×9', free: true });
  });
});
