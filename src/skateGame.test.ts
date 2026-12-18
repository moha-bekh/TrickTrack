import { describe, expect, it } from 'vitest';
import {
  SKATE_LETTERS,
  alivePlayers,
  attempt,
  canUndo,
  cleanNames,
  currentTurn,
  lettersOf,
  newGame,
  pickTrick,
  randomTrick,
  rematch,
  skatePool,
  undo,
  type SkateGame,
} from './skateGame';
import { allStats, pairKey } from './stats';
import type { Attempt, Pair, Stance, Trick } from './types';

const ollie: Pair = { trickId: 'ollie', stance: 'regular' };
const kick: Pair = { trickId: 'kickflip', stance: 'regular' };

/** Enchaîne des essais : '1' = posé, '0' = raté. */
const play = (g: SkateGame, seq: string) => [...seq].reduce((acc, c) => attempt(acc, c === '1'), g);

describe('newGame', () => {
  it('accepte de 2 à 4 joueurs', () => {
    expect(() => newGame(['A'])).toThrow();
    expect(() => newGame(['A', 'B', 'C', 'D', 'E'])).toThrow();
    const g = newGame(['A', 'B']);
    expect(g.now.phase).toBe('set');
    expect(currentTurn(g.now)).toEqual({ player: 0, role: 'setter' });
  });

  it('nettoie les noms et remplace les vides', () => {
    expect(cleanNames(['  Léo  ', '', 'a  b'], (i) => `J${i + 1}`)).toEqual(['Léo', 'J2', 'a b']);
  });
});

describe('tour de jeu', () => {
  it("le poseur ne peut pas tenter sans trick choisi", () => {
    const g = newGame(['A', 'B']);
    expect(attempt(g, true)).toBe(g);
  });

  it('poseur raté : la main passe au joueur suivant, sans lettre', () => {
    let g = pickTrick(newGame(['A', 'B', 'C']), ollie);
    g = attempt(g, false);
    expect(currentTurn(g.now)).toEqual({ player: 1, role: 'setter' });
    expect(g.now.trick).toBeNull();
    expect(g.now.players.every((p) => p.letters === 0)).toBe(true);
  });

  it('poseur posé : les autres refont dans l’ordre, chaque raté donne une lettre', () => {
    let g = pickTrick(newGame(['A', 'B', 'C']), ollie);
    g = attempt(g, true);
    expect(g.now.phase).toBe('match');
    expect(currentTurn(g.now)).toEqual({ player: 1, role: 'matcher' });
    g = attempt(g, false); // B rate
    expect(g.now.players[1].letters).toBe(1);
    expect(currentTurn(g.now)).toEqual({ player: 2, role: 'matcher' });
    g = attempt(g, true); // C pose
    // Tout le monde a tenté : A garde la main, nouveau trick à choisir.
    expect(g.now.phase).toBe('set');
    expect(g.now.setter).toBe(0);
    expect(g.now.trick).toBeNull();
    expect(g.now.used).toEqual([pairKey('ollie', 'regular')]);
  });

  it('les lettres suivent S-K-A-T-E et cinq lettres éliminent', () => {
    expect(lettersOf(0)).toBe('');
    expect(lettersOf(2)).toBe('SK');
    expect(lettersOf(9)).toBe('SKATE');
    let g = newGame(['A', 'B']);
    for (let i = 0; i < SKATE_LETTERS; i++) g = play(pickTrick(g, ollie), '10');
    expect(g.now.players[1].letters).toBe(5);
    expect(g.now.phase).toBe('over');
    expect(g.now.winner).toBe(0);
    expect(currentTurn(g.now)).toBeNull();
    expect(attempt(g, true)).toBe(g);
  });

  it('un joueur éliminé est sauté, comme poseur et comme refaiseur', () => {
    let g = newGame(['A', 'B', 'C']);
    // B prend 5 lettres, C pose à chaque fois.
    for (let i = 0; i < 5; i++) g = play(pickTrick(g, ollie), '101');
    expect(alivePlayers(g.now)).toEqual([0, 2]);
    expect(g.now.phase).toBe('set');
    g = play(pickTrick(g, kick), '1');
    expect(g.now.queue).toEqual([2]);
    g = play(g, '1'); // C refait
    g = play(pickTrick(g, kick), '0'); // A rate : la main va à C, pas à B
    expect(currentTurn(g.now)).toEqual({ player: 2, role: 'setter' });
    g = play(pickTrick(g, ollie), '0'); // C rate : retour à A
    expect(currentTurn(g.now)).toEqual({ player: 0, role: 'setter' });
  });

  it('dernier joueur debout gagne à 3 joueurs', () => {
    let g = newGame(['A', 'B', 'C']);
    for (let i = 0; i < 5; i++) g = play(pickTrick(g, ollie), '100');
    expect(g.now.phase).toBe('over');
    expect(g.now.winner).toBe(0);
  });
});

describe('annuler', () => {
  it('revient à l’état exact avant le dernier essai', () => {
    let g = pickTrick(newGame(['A', 'B']), ollie);
    expect(canUndo(g)).toBe(false);
    const before = g.now;
    g = attempt(g, true);
    g = attempt(g, false);
    expect(g.now.players[1].letters).toBe(1);
    g = undo(g);
    expect(g.now.players[1].letters).toBe(0);
    expect(currentTurn(g.now)).toEqual({ player: 1, role: 'matcher' });
    g = undo(g);
    expect(g.now).toBe(before);
    expect(undo(g)).toBe(g);
  });

  it('annule même une fin de partie', () => {
    let g = newGame(['A', 'B']);
    for (let i = 0; i < 5; i++) g = play(pickTrick(g, ollie), '10');
    g = undo(g);
    expect(g.now.phase).toBe('match');
    expect(g.now.players[1].letters).toBe(4);
  });

  it('rejouer garde les joueurs, remet les lettres à zéro et le gagnant pose en premier', () => {
    let g = newGame(['A', 'B']);
    g = play(pickTrick(g, ollie), '0'); // B pose ensuite
    for (let i = 0; i < 5; i++) g = play(pickTrick(g, ollie), '10');
    expect(g.now.winner).toBe(1);
    const r = rematch(g);
    expect(r.now.players).toEqual([
      { name: 'A', letters: 0 },
      { name: 'B', letters: 0 },
    ]);
    expect(r.now.setter).toBe(1);
    expect(canUndo(r)).toBe(false);
  });
});

/* ── Tricks proposés ───────────────────────────────────────────────────── */

const trick = (id: string, stances: Stance[], extra: Partial<Trick> = {}): Trick => ({
  id,
  name: id,
  category: 'flat',
  level: 1,
  stances,
  custom: false,
  archived: false,
  ...extra,
});

let ts = 1_000;
const landed = (trickId: string, stance: Stance, n: number, ok = true): Attempt[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${trickId}${stance}${ts}${i}`, sessionId: 's1', trickId, stance, landed: ok, timestamp: ts++ }));

describe('skatePool', () => {
  const tricks = [
    trick('ollie', ['regular', 'fakie', 'nollie', 'switch']),
    trick('kickflip', ['fakie', 'regular']),
    trick('old', ['regular'], { archived: true }),
  ];

  it('propose les couples solides et acquis, sans les tricks archivés', () => {
    const attempts = [...landed('ollie', 'regular', 10), ...landed('ollie', 'fakie', 10, false), ...landed('old', 'regular', 10)];
    const pool = skatePool(tricks, allStats(tricks, attempts));
    expect(pool.fromStatus).toBe(true);
    expect(pool.pairs).toEqual([ollie]);
  });

  it('se replie sur tous les tricks non archivés, en regular si possible', () => {
    const pool = skatePool(tricks, allStats(tricks, []));
    expect(pool.fromStatus).toBe(false);
    expect(pool.pairs.map((p) => p.trickId).sort()).toEqual(['kickflip', 'ollie']);
    expect(pool.pairs.every((p) => p.stance === 'regular')).toBe(true);
  });

  it('accepte d’autres statuts', () => {
    const attempts = landed('kickflip', 'fakie', 3, false);
    const pool = skatePool(tricks, allStats(tricks, attempts), ['progress']);
    expect(pool.pairs).toEqual([{ trickId: 'kickflip', stance: 'fakie' }]);
  });
});

describe('randomTrick', () => {
  it('évite les tricks déjà posés tant qu’il en reste', () => {
    const pool = [ollie, kick];
    expect(randomTrick(pool, [pairKey('ollie', 'regular')], () => 0)).toEqual(kick);
    expect(randomTrick(pool, [pairKey('ollie', 'regular'), pairKey('kickflip', 'regular')], () => 0.99)).toEqual(kick);
    expect(randomTrick([], [])).toBeNull();
  });
});
