import { describe, expect, it } from 'vitest';
import { buildDeck, reviewMemory, runSummary, startRun, tryCard, skipCard, currentCard, runOver, RETRY_GAP } from './revision';
import { REVIEW_FIRST_DAYS, REVIEW_INTERVALS } from './rules';
import { pairKey, type PairStats } from './stats';
import type { Pair, Review, Trick } from './types';

const DAY = 86_400_000;
const NOW = 100 * DAY;
const trick = (id: string, archived = false): Trick => ({ id, name: id, category: 'flat', level: 1, stances: ['regular', 'fakie'], custom: false, archived });
const tricks = [trick('ollie'), trick('kickflip'), trick('heelflip'), trick('old', true)];
const stat = (trickId: string, landedTotal: number, lastAt: number | null) =>
  ({ trickId, stance: 'regular', landedTotal, lastAt }) as PairStats;
const statsOf = (...s: PairStats[]) => new Map(s.map((x) => [pairKey(x.trickId, x.stance), x]));
let n = 0;
const review = (trickId: string, landed: boolean, tries: number, timestamp: number): Review => ({ id: `r${n++}`, sessionId: 's', trickId, stance: 'regular', landed, tries, timestamp });
const P = (trickId: string): Pair => ({ trickId, stance: 'regular' });

describe('mémoire de révision', () => {
  it('monte d’une boîte quand c’est plaqué du premier coup, reste en galérant, retombe à 0 sur un raté', () => {
    const m = (rs: Review[]) => reviewMemory(rs).get(pairKey('ollie', 'regular'))!;
    expect(m([review('ollie', true, 1, 0), review('ollie', true, 1, DAY)]).box).toBe(2);
    expect(m([review('ollie', true, 1, 0), review('ollie', true, 3, DAY)]).box).toBe(1);
    const missed = m([review('ollie', true, 1, 0), review('ollie', true, 1, DAY), review('ollie', false, 3, 2 * DAY)]);
    expect(missed.box).toBe(0);
    expect(missed.dueAt).toBe(2 * DAY + REVIEW_INTERVALS[0] * DAY);
  });
});

describe('paquet', () => {
  const base = { tricks, reviews: [] as Review[], picks: [] as Pair[], size: 10 };
  it('stats : seulement les couples déjà posés, actifs, les plus anciens d’abord', () => {
    const stats = statsOf(stat('ollie', 5, NOW - DAY), stat('kickflip', 2, NOW - 30 * DAY), stat('heelflip', 0, NOW), stat('old', 9, 0));
    const deck = buildDeck({ ...base, stats, source: 'stats' });
    expect(deck.map((c) => c.trickId)).toEqual(['kickflip', 'ollie']);
    expect(deck[0].dueAt).toBe(NOW - 30 * DAY + REVIEW_FIRST_DAYS * DAY);
  });
  it('sélection : les couples choisis, dus tout de suite, même jamais posés', () => {
    const stats = statsOf(stat('ollie', 5, NOW - DAY));
    const deck = buildDeck({ ...base, stats, picks: [P('heelflip')], source: 'picks' });
    expect(deck).toEqual([{ trickId: 'heelflip', stance: 'regular', dueAt: 0, picked: true, fresh: true }]);
  });
  it('les deux : union sans doublon, limitée à la taille', () => {
    const stats = statsOf(stat('ollie', 5, NOW - DAY), stat('kickflip', 2, NOW - 30 * DAY));
    const deck = buildDeck({ ...base, stats, picks: [P('ollie'), P('heelflip')], source: 'both', size: 2 });
    expect(deck.map((c) => c.trickId)).toEqual(['ollie', 'heelflip']);
    expect(deck[0].picked).toBe(true);
  });
  it('un couple bien révisé passe derrière', () => {
    const stats = statsOf(stat('ollie', 5, NOW - 40 * DAY), stat('kickflip', 2, NOW - 30 * DAY));
    const reviews = [review('ollie', true, 1, NOW - DAY), review('ollie', true, 1, NOW)];
    const deck = buildDeck({ ...base, stats, reviews, source: 'stats' });
    expect(deck.map((c) => c.trickId)).toEqual(['kickflip', 'ollie']);
  });
});

describe('déroulé', () => {
  it('essais jusqu’au plaqué, raté remis plus loin une seule fois', () => {
    let s = startRun([P('a'), P('b'), P('c'), P('d'), P('e')], 2);
    s = tryCard(s, false).state;
    expect(s.tries).toBe(1);
    const r = tryCard(s, false);
    expect(r.done).toMatchObject({ trickId: 'a', landed: false, tries: 2 });
    s = r.state;
    expect(s.queue.map((c) => c.trickId)).toEqual(['b', 'c', 'd', 'a', 'e']);
    expect(s.queue[RETRY_GAP]).toMatchObject({ trickId: 'a', retry: true });
    s = tryCard(s, true).state; // b
    s = skipCard(s); // c
    s = tryCard(s, true).state; // d
    expect(currentCard(s)).toMatchObject({ trickId: 'a', retry: true });
    s = tryCard(tryCard(s, false).state, false).state; // a, encore raté : pas remis
    expect(s.queue.map((c) => c.trickId)).toEqual(['e']);
    s = tryCard(s, true).state;
    expect(runOver(s)).toBe(true);
    expect(runSummary(s.results)).toMatchObject({ landed: 3, total: 4, firstTry: 3 });
  });
  it('rattrapé au second passage : compte comme plaqué', () => {
    let s = startRun([P('a')], 1);
    s = tryCard(s, false).state;
    s = tryCard(s, true).state;
    expect(runSummary(s.results)).toMatchObject({ landed: 1, total: 1, firstTry: 0 });
  });
});
