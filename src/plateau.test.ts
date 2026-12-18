import { describe, expect, it } from 'vitest';
import { betterSpot, easierPair, plateauLength, plateaus, workedEndScores } from './plateau';
import { allStats, pairKey } from './stats';
import type { Attempt, Session, Stance, Trick } from './types';

let clock = 1_000_000;
let n = 0;
/** Tentatives à partir d'un motif « 1101… » (1 = posé). */
function seq(pattern: string, sessionId: string, trickId = 'kickflip', stance: Stance = 'regular'): Attempt[] {
  return [...pattern].map((c) => ({ id: `a${n++}`, sessionId, trickId, stance, landed: c === '1', timestamp: (clock += 1000) }));
}
const trick = (id: string, level: 1 | 2 | 3 | 4 = 1, extra: Partial<Trick> = {}): Trick => ({
  id,
  name: id,
  category: 'flat',
  level,
  stances: ['regular', 'fakie', 'nollie', 'switch'],
  custom: false,
  archived: false,
  ...extra,
});
const session = (id: string, spotId?: string): Session => ({ id, startedAt: 0, spotId });

/** Trois sessions de 10 essais à 4/10 : score figé à 4. */
const stuck = (trickId = 'kickflip', stance: Stance = 'regular', prefix = 's') => [
  ...seq('1100110000', `${prefix}1`, trickId, stance),
  ...seq('1010101000', `${prefix}2`, trickId, stance),
  ...seq('0000001111', `${prefix}3`, trickId, stance),
];

describe('workedEndScores', () => {
  it('ignore les sessions trop courtes mais garde leurs essais dans le score glissant', () => {
    const list = [...seq('1111100000', 'a'), ...seq('11', 'b'), ...seq('00000', 'c')];
    // a : 5/10 ; b (2 essais) n'est pas travaillée mais compte dans la fenêtre ; c : 000 + 11 + 00000 → 2/10.
    expect(workedEndScores(list)).toEqual([5, 2]);
  });
});

describe('plateauLength', () => {
  it('compte les sessions où le score actuel ne dépasse pas la fin de session de plus de la tolérance', () => {
    expect(plateauLength([4, 4, 4], 4)).toBe(3);
    expect(plateauLength([2, 4, 4, 4], 4)).toBe(3);
    expect(plateauLength([4, 4, 4, 4, 4], 4)).toBe(5);
    expect(plateauLength([3, 6, 3], 3)).toBe(3); // un pic puis retour : toujours bloqué
    expect(plateauLength([5, 5, 4], 4)).toBe(3); // en baisse : bloqué
  });
  it("n'en voit pas quand il y a progrès ou trop peu de sessions", () => {
    expect(plateauLength([3, 3, 6], 6)).toBe(0);
    expect(plateauLength([4, 5, 5], 5)).toBe(0); // +1 depuis la première
    expect(plateauLength([4, 4], 4)).toBe(0);
    expect(plateauLength([4, 4.4, 4.5], 4.5)).toBe(3); // +0.5 : dans la tolérance
  });
});

describe('plateaus', () => {
  const tricks = [trick('ollie', 1), trick('shuvit', 1), trick('kickflip', 2)];

  it('signale un couple bloqué trois sessions', () => {
    const attempts = stuck();
    const [p, ...rest] = plateaus(tricks, attempts, []);
    expect(rest).toHaveLength(0);
    expect(p).toMatchObject({ trickId: 'kickflip', stance: 'regular', sessions: 3, min: 4, max: 4, score: 4 });
  });

  it('ne signale rien avec seulement deux sessions travaillées', () => {
    const attempts = stuck().filter((a) => a.sessionId !== 's3');
    expect(plateaus(tricks, attempts, [])).toEqual([]);
  });

  it('ne signale pas un couple qui progresse', () => {
    const attempts = [...seq('1000000000', 's1'), ...seq('1100000000', 's2'), ...seq('1110000000', 's3')];
    expect(plateaus(tricks, attempts, [])).toEqual([]);
  });

  it('ne signale pas un couple solide ni un trick archivé', () => {
    const solid = [...seq('1111111000', 's1'), ...seq('1111111000', 's2'), ...seq('1111111000', 's3')];
    expect(plateaus(tricks, solid, [])).toEqual([]);
    expect(plateaus([trick('ollie'), trick('kickflip', 2, { archived: true })], stuck(), [])).toEqual([]);
  });

  it('propose le même trick dans une position plus simple pas encore solide', () => {
    const attempts = stuck('kickflip', 'fakie');
    const [p] = plateaus(tricks, attempts, []);
    expect(p.tips[0]).toMatchObject({ kind: 'easier', trickId: 'kickflip', stance: 'regular', status: 'never' });
  });

  it('sinon un trick plus simple de la même catégorie, pas encore solide', () => {
    const solidOllie = [...seq('1111111111', 'o1', 'ollie'), ...seq('1111111111', 'o2', 'ollie'), ...seq('1111111111', 'o3', 'ollie')];
    const [p] = plateaus(tricks, [...solidOllie, ...stuck()], []);
    expect(p.tips.find((t) => t.kind === 'easier')).toMatchObject({ trickId: 'shuvit', stance: 'regular' });
  });

  it('pas de piste « plus simple » quand tout est déjà solide en dessous', () => {
    const [p] = plateaus([trick('kickflip', 1)], stuck(), []);
    expect(p.tips.some((t) => t.kind === 'easier')).toBe(false);
  });

  it('propose de filmer seulement sans clip', () => {
    const attempts = stuck();
    expect(plateaus(tricks, attempts, [])[0].tips.some((t) => t.kind === 'film')).toBe(true);
    const withClip = new Set([pairKey('kickflip', 'regular')]);
    expect(plateaus(tricks, attempts, [], withClip)[0].tips.some((t) => t.kind === 'film')).toBe(false);
  });

  it('propose le spot où le couple passe nettement mieux', () => {
    // Une ancienne session au dock à 4/5, puis le plateau à Bercy à 4/10.
    const attempts = [...seq('11110', 'd1'), ...stuck()];
    const sessions = [session('d1', 'dock'), session('s1', 'bercy'), session('s2', 'bercy'), session('s3', 'bercy')];
    const list = plateaus(tricks, attempts, sessions);
    expect(list).toHaveLength(1);
    expect(list[0].sessions).toBe(4); // 8 puis 4, 4, 4 : aucun progrès depuis le dock
    expect(list[0].tips.find((t) => t.kind === 'spot')).toEqual({ kind: 'spot', spotId: 'dock', rate: 80, elsewhere: 40 });
  });
});

describe('betterSpot', () => {
  const map = new Map<string, string | undefined>([
    ['a', 'bercy'],
    ['b', 'dock'],
    ['c', undefined],
  ]);
  it('exige deux spots assez tentés', () => {
    expect(betterSpot(seq('1111100000', 'a'), map)).toBeNull();
    expect(betterSpot([...seq('11111', 'a'), ...seq('0000', 'b')], map)).toBeNull();
  });
  it("exige un écart net avec le reste", () => {
    expect(betterSpot([...seq('11100', 'a'), ...seq('11010', 'b')], map)).toBeNull();
    expect(betterSpot([...seq('11110', 'a'), ...seq('10000', 'b'), ...seq('00000', 'c')], map)).toEqual({ spotId: 'bercy', rate: 80, elsewhere: 10 });
  });
});

describe('easierPair', () => {
  it('ignore les tricks d’une autre catégorie', () => {
    const k = trick('kickflip', 2);
    const tricks = [k, trick('manual', 1, { category: 'manual' })];
    expect(easierPair(k, 'regular', tricks, allStats(tricks, []))).toBeNull();
  });

  it('propose d’abord le prérequis du parcours plutôt qu’un trick voisin', () => {
    const k = trick('kickflip', 3, { stances: ['regular'] });
    const tricks = [k, trick('ollie', 1, { stances: ['regular'] }), trick('bs-180', 2, { stances: ['regular'] })];
    expect(easierPair(k, 'regular', tricks, allStats(tricks, []))).toEqual({ trickId: 'ollie', stance: 'regular' });
  });
});
