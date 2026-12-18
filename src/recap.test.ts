import { describe, expect, it } from 'vitest';
import {
  homeRecapMonth,
  monthKey,
  monthLabel,
  monthRecap,
  parseMonthKey,
  prevMonth,
  recapMonths,
  type Month,
} from './recap';
import type { Attempt, Belt, Session, Spot, Stance, Trick } from './types';

const DEC: Month = { year: 2026, month: 11 };
const NOV: Month = { year: 2026, month: 10 };
const at = (month: number, day: number, hour = 15) => new Date(2026, month, day, hour).getTime();

const trick = (id: string, belt?: Belt): Trick => ({
  id,
  name: id,
  category: 'flat',
  level: 1,
  stances: ['regular', 'fakie'],
  custom: false,
  archived: false,
  belt,
});

let n = 0;
/** Une session et ses essais : motif « 1101… » (1 = posé) pour chaque couple. */
function session(
  id: string,
  startedAt: number,
  pairs: [string, Stance, string][],
  spotId?: string,
): { session: Session; attempts: Attempt[] } {
  let clock = startedAt;
  const attempts = pairs.flatMap(([trickId, stance, pattern]) =>
    [...pattern].map((c) => ({ id: `a${n++}`, sessionId: id, trickId, stance, landed: c === '1', timestamp: (clock += 1000) })),
  );
  return { session: { id, startedAt, endedAt: clock, spotId }, attempts };
}
function build(...list: ReturnType<typeof session>[]) {
  return { sessions: list.map((l) => l.session), attempts: list.flatMap((l) => l.attempts) };
}

const spots: Spot[] = [
  { id: 'bercy', name: 'Bercy', createdAt: 0 },
  { id: 'rep', name: 'République', createdAt: 0 },
];
const NOW = new Date(2026, 11, 18, 12);

describe('mois', () => {
  it('clé, analyse et libellé', () => {
    expect(monthKey(DEC)).toBe('2026-12');
    expect(parseMonthKey('2026-12')).toEqual(DEC);
    expect(parseMonthKey('2026-13')).toBeNull();
    expect(parseMonthKey('nope')).toBeNull();
    expect(prevMonth({ year: 2027, month: 0 })).toEqual(DEC);
    expect(monthLabel(DEC, 'fr-FR')).toBe('Décembre 2026');
    expect(monthLabel(DEC, 'en-GB')).toBe('December 2026');
  });

  it('propose le mois en cours puis les mois passés qui ont des sessions', () => {
    const sessions = [{ startedAt: at(10, 3) }, { startedAt: at(10, 20) }, { startedAt: at(7, 1) }];
    expect(recapMonths(sessions, NOW)).toEqual([DEC, NOV, { year: 2026, month: 7 }]);
    expect(recapMonths([], NOW)).toEqual([DEC]);
  });

  it("annonce le bilan du mois précédent pendant les premiers jours seulement, s'il a eu des sessions", () => {
    const sessions = [{ startedAt: at(10, 12) }];
    expect(homeRecapMonth(sessions, new Date(2026, 11, 3))).toEqual(NOV);
    expect(homeRecapMonth(sessions, new Date(2026, 11, 8))).toBeNull();
    expect(homeRecapMonth([], new Date(2026, 11, 3))).toBeNull();
  });
});

describe('bilan du mois', () => {
  const tricks = [trick('ollie', 'blanche'), trick('shuvit', 'blanche'), trick('kickflip')];

  it('compte sessions, essais et réussite du mois seulement', () => {
    const data = build(
      session('n1', at(10, 25), [['ollie', 'regular', '0000']]),
      session('d1', at(11, 2), [['ollie', 'regular', '1100']]),
      session('d2', at(11, 9), [['kickflip', 'regular', '10']]),
    );
    const r = monthRecap(DEC, { tricks, spots, ...data, now: NOW });
    expect(r).toMatchObject({ sessions: 2, attempts: 6, landed: 3, landedRate: 50 });
  });

  it("une session commencée le 31 reste dans son mois même si ses essais passent minuit", () => {
    const data = build(session('late', new Date(2026, 10, 30, 23, 59, 58).getTime(), [['ollie', 'regular', '1111']]));
    expect(monthRecap(NOV, { tricks, spots, ...data, now: NOW }).attempts).toBe(4);
    expect(monthRecap(DEC, { tricks, spots, ...data, now: NOW }).attempts).toBe(0);
  });

  it('trouve les couples passés à solide pendant le mois, et les nouveaux couples', () => {
    const data = build(
      session('n1', at(10, 25), [['ollie', 'regular', '0001'], ['kickflip', 'regular', '1111111111']]),
      session('d1', at(11, 2), [['ollie', 'regular', '1111111111'], ['shuvit', 'fakie', '00']]),
    );
    const r = monthRecap(DEC, { tricks, spots, ...data, now: NOW });
    expect(r.pairsGained).toEqual([{ trickId: 'ollie', stance: 'regular', from: 'progress', to: 'solid' }]);
    expect(r.newPairsTried).toBe(1); // shuvit fakie ; ollie était déjà tenté
  });

  it('un couple déjà solide qui devient acquis compte, un couple resté solide non', () => {
    const solid = '1111111111';
    const data = build(
      session('n1', at(10, 5), [['ollie', 'regular', solid], ['kickflip', 'regular', solid]]),
      session('n2', at(10, 12), [['ollie', 'regular', solid]]),
      session('d1', at(11, 2), [['ollie', 'regular', solid], ['kickflip', 'regular', '11']]),
    );
    const r = monthRecap(DEC, { tricks, spots, ...data, now: NOW });
    expect(r.pairsGained).toEqual([{ trickId: 'ollie', stance: 'regular', from: 'solid', to: 'acquired' }]);
  });

  it('les médailles débloquées pendant le mois, pas avant', () => {
    const solid = '1111111111';
    const novData = build(session('n1', at(10, 5), [['ollie', 'regular', solid]]));
    const decData = build(session('d1', at(11, 5), [['shuvit', 'regular', solid]]));
    const data = { sessions: [...novData.sessions, ...decData.sessions], attempts: [...novData.attempts, ...decData.attempts] };
    expect(monthRecap(DEC, { tricks, spots, ...data, now: NOW }).medalsUnlocked).toEqual(['blanche']);
    expect(monthRecap(NOV, { tricks, spots, ...data, now: NOW }).medalsUnlocked).toEqual([]);
  });

  it('une médaille cochée à la main ne compte jamais comme débloquée ce mois-ci', () => {
    const data = build(session('d1', at(11, 5), [['ollie', 'regular', '1']]));
    expect(monthRecap(DEC, { tricks, spots, ...data, manualDone: { noire: true }, now: NOW }).medalsUnlocked).toEqual([]);
  });

  it('meilleur spot : le plus de sessions, puis la meilleure réussite', () => {
    const data = build(
      session('d1', at(11, 1), [['ollie', 'regular', '0000']], 'bercy'),
      session('d2', at(11, 2), [['ollie', 'regular', '1111']], 'rep'),
      session('d3', at(11, 3), [['ollie', 'regular', '1100']], 'bercy'),
      session('d4', at(11, 4), [['ollie', 'regular', '11']], 'rep'),
      session('d5', at(11, 5), [['ollie', 'regular', '11']]),
    );
    const r = monthRecap(DEC, { tricks, spots, ...data, now: NOW });
    expect(r.bestSpot).toMatchObject({ spot: { id: 'rep' }, sessions: 2, rate: 100 });
    expect(monthRecap(NOV, { tricks, spots, ...data, now: NOW }).bestSpot).toBeNull();
  });

  it('un spot supprimé est ignoré', () => {
    const data = build(session('d1', at(11, 1), [['ollie', 'regular', '1']], 'gone'));
    expect(monthRecap(DEC, { tricks, spots, ...data, now: NOW }).bestSpot).toBeNull();
  });

  it('série à la fin du mois, pas aujourd’hui', () => {
    // Sessions les semaines du 9, 16 et 23 novembre ; rien en décembre.
    const data = build(
      session('n1', at(10, 10), [['ollie', 'regular', '1']]),
      session('n2', at(10, 17), [['ollie', 'regular', '1']]),
      session('n3', at(10, 24), [['ollie', 'regular', '1']]),
    );
    expect(monthRecap(NOV, { tricks, spots, ...data, now: NOW }).streakWeeks).toBe(3);
    expect(monthRecap(DEC, { tricks, spots, ...data, now: NOW }).streakWeeks).toBe(0);
  });

  it('mois en cours sans session : tout à zéro', () => {
    const r = monthRecap(DEC, { tricks, spots, sessions: [], attempts: [], now: NOW });
    expect(r).toMatchObject({ sessions: 0, attempts: 0, landedRate: 0, pairsGained: [], newPairsTried: 0, medalsUnlocked: [], bestSpot: null });
  });
});
