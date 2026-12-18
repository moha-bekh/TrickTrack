import { describe, expect, it } from 'vitest';
import {
  allStats,
  computeScore,
  computeStatus,
  formatScore,
  pairKey,
  revisionList,
  sessionSeries,
  sessionSummary,
  sessionTotals,
  pairView,
  indexAttempts,
  suggestions,
} from './stats';
import type { Attempt, Stance, Trick } from './types';

let clock = 1_000_000;
let n = 0;
/** Crée une suite de tentatives à partir d'un motif « 1101… » (1 = posé). */
function seq(pattern: string, sessionId = 's1', trickId = 'ollie', stance: Stance = 'regular'): Attempt[] {
  return [...pattern].map((c) => ({
    id: `a${n++}`,
    sessionId,
    trickId,
    stance,
    landed: c === '1',
    timestamp: (clock += 1000),
  }));
}
/** Annule la dernière tentative (comme le bouton « annuler »). */
const undo = (list: Attempt[]) => list.slice(0, -1);
const remove = (list: Attempt[], id: string) => list.filter((a) => a.id !== id);

const trick = (id: string, stances: Stance[] = ['regular', 'fakie', 'nollie', 'switch']): Trick => ({
  id,
  name: id,
  category: 'flat',
  level: 1,
  stances,
  custom: false,
  archived: false,
});

describe('computeScore', () => {
  it('renvoie null sans tentative', () => {
    expect(computeScore([])).toBeNull();
  });

  it('ramène la proportion sur 10 sous 10 tentatives', () => {
    expect(computeScore(seq('11'))).toBe(10);
    expect(computeScore(seq('10'))).toBe(5);
    expect(computeScore(seq('110'))).toBe(6.7);
    expect(computeScore(seq('0000'))).toBe(0);
  });

  it('compte les réussites sur les 10 dernières tentatives', () => {
    // 5 ratés anciens puis 10 tentatives dont 8 posées
    expect(computeScore(seq('00000' + '1111111100'))).toBe(8);
    expect(computeScore(seq('1111111111' + '0000000000'))).toBe(0);
  });

  it("ne dépend pas de l'ordre de stockage", () => {
    const list = seq('0000011111');
    expect(computeScore([...list].reverse())).toBe(5);
    expect(computeScore(seq('0' + '1111111111').reverse())).toBe(10);
  });
});

describe('computeStatus', () => {
  it('jamais tenté sans tentative', () => {
    expect(computeStatus([])).toBe('never');
  });

  it('en cours sous 7, solide à 7 et plus', () => {
    expect(computeStatus(seq('1111110000'))).toBe('progress');
    expect(computeStatus(seq('1111111000'))).toBe('solid');
    expect(computeStatus(seq('1'))).toBe('solid');
  });

  it('acquis après 3 sessions travaillées consécutives au-dessus de 7', () => {
    const list = [...seq('11111', 's1'), ...seq('11110', 's2'), ...seq('11111', 's3')];
    expect(computeStatus(list)).toBe('acquired');
  });

  it("pas acquis avec seulement 2 sessions", () => {
    const list = [...seq('1111111111', 's1'), ...seq('1111111111', 's2')];
    expect(computeStatus(list)).toBe('solid');
  });

  it('ignore les sessions avec moins de 5 tentatives (ni validées, ni cassantes)', () => {
    const short = [...seq('11111', 's1'), ...seq('11', 's2'), ...seq('11111', 's3')];
    expect(computeStatus(short)).toBe('solid');
    const withShortFail = [
      ...seq('11111', 's1'),
      ...seq('11111', 's2'),
      ...seq('00', 's3'),
      ...seq('11111', 's4'),
    ];
    // score courant : 10 dernières = 1111100 11111 → 8 (fenêtre : 111 00 11111)
    expect(computeStatus(withShortFail)).toBe('acquired');
  });

  it('une session ratée au milieu casse la série', () => {
    const list = [
      ...seq('11111', 's1'),
      ...seq('00000', 's2'),
      ...seq('11111', 's3'),
      ...seq('11111', 's4'),
    ];
    // fins de session : s1 = 10, s2 = 5, s3 = 5 (fenêtre 00000 11111), s4 = 10
    expect(computeStatus(list)).toBe('solid');
    const s5 = [...list, ...seq('11111', 's5')]; // s3 encore dans les 3 dernières
    expect(computeStatus(s5)).toBe('solid');
    expect(computeStatus([...s5, ...seq('11111', 's6')])).toBe('acquired');
  });

  it("redescend en cours si le score actuel passe sous 7, même après acquis", () => {
    const list = [...seq('11111', 's1'), ...seq('11111', 's2'), ...seq('11111', 's3')];
    expect(computeStatus(list)).toBe('acquired');
    expect(computeStatus([...list, ...seq('0000', 's4')])).toBe('progress');
  });
});

describe('recalcul après annulation / suppression', () => {
  it("annuler la dernière tentative recalcule score et statut", () => {
    const list = seq('1111110'); // 6/7 → 8.6 solide
    expect(computeScore(list)).toBe(8.6);
    const after = undo(list); // 6/6
    expect(computeScore(after)).toBe(10);
    expect(computeStatus(after)).toBe('solid');
    expect(computeStatus(undo(seq('1')))).toBe('never');
  });

  it("supprimer une tentative ancienne fait rentrer la précédente dans la fenêtre", () => {
    const list = seq('0' + '1111111111'); // la 1re (ratée) est hors fenêtre
    expect(computeScore(list)).toBe(10);
    const withoutRecent = remove(list, list[5].id); // on retire une réussite récente
    expect(computeScore(withoutRecent)).toBe(9);
    expect(computeStatus(withoutRecent)).toBe('solid');
  });

  it("supprimer une tentative peut faire perdre le statut acquis", () => {
    const list = [...seq('11111', 's1'), ...seq('11111', 's2'), ...seq('11111', 's3')];
    expect(computeStatus(list)).toBe('acquired');
    const s3 = list.filter((a) => a.sessionId === 's3');
    // s3 passe à 4 tentatives → n'est plus une session travaillée
    expect(computeStatus(remove(list, s3[0].id))).toBe('solid');
  });

  it('supprimer des réussites fait repasser en cours', () => {
    const list = seq('1111111000');
    expect(computeStatus(list)).toBe('solid');
    expect(computeStatus(remove(list, list[0].id))).toBe('progress'); // 6/9 → 6.7
  });
});

describe('allStats / suggestions / révision', () => {
  it('calcule les stats de chaque couple applicable', () => {
    const tricks = [trick('ollie'), trick('drop', ['regular'])];
    const stats = allStats(tricks, [...seq('111', 's1', 'ollie', 'fakie')]);
    expect(stats.size).toBe(5);
    expect(stats.get(pairKey('ollie', 'fakie'))?.status).toBe('solid');
    expect(stats.get(pairKey('ollie', 'regular'))?.status).toBe('never');
    expect(stats.get(pairKey('drop', 'regular'))?.count).toBe(0);
  });

  it('suggère la position suivante applicable', () => {
    const tricks = [trick('ollie'), trick('kickturn', ['regular', 'fakie'])];
    const attempts = [
      ...seq('1111111', 's1', 'ollie', 'regular'),
      ...seq('1111111', 's1', 'kickturn', 'regular'),
      ...seq('1111111', 's1', 'kickturn', 'fakie'),
    ];
    const stats = allStats(tricks, attempts);
    expect(suggestions(tricks, stats)).toEqual([{ trickId: 'ollie', from: 'regular', stance: 'fakie' }]);
    // déjà dans « À bosser » → plus suggéré
    expect(suggestions(tricks, stats, [{ trickId: 'ollie', stance: 'fakie', addedAt: 0 }])).toEqual([]);
  });

  it('saute les positions non applicables', () => {
    const tricks = [trick('x', ['regular', 'nollie'])];
    const stats = allStats(tricks, seq('11111', 's1', 'x', 'regular'));
    expect(suggestions(tricks, stats)).toEqual([{ trickId: 'x', from: 'regular', stance: 'nollie' }]);
  });

  it('ne suggère pas une position déjà solide', () => {
    const tricks = [trick('ollie')];
    const stats = allStats(tricks, [
      ...seq('11111', 's1', 'ollie', 'regular'),
      ...seq('11111', 's1', 'ollie', 'fakie'),
    ]);
    expect(suggestions(tricks, stats)).toEqual([{ trickId: 'ollie', from: 'fakie', stance: 'nollie' }]);
  });

  it('liste en révision les couples solides non tentés depuis 21 jours', () => {
    const tricks = [trick('ollie')];
    const attempts = [...seq('11111', 's1', 'ollie', 'regular'), ...seq('00', 's1', 'ollie', 'fakie')];
    const stats = allStats(tricks, attempts);
    const day = 24 * 3600 * 1000;
    expect(revisionList(tricks, stats, clock + 20 * day)).toEqual([]);
    const rev = revisionList(tricks, stats, clock + 22 * day);
    expect(rev.map((r) => r.stance)).toEqual(['regular']);
  });
});

describe('courbe et résumé de session', () => {
  it('donne un point par session', () => {
    const list = [...seq('1100', 's1'), ...seq('111', 's2')];
    expect(sessionSeries(list).map((p) => [p.sessionId, p.rate, p.attempts])).toEqual([
      ['s1', 50, 4],
      ['s2', 100, 3],
    ]);
  });

  it('résume une session avec le score en fin de session', () => {
    const list = [
      ...seq('0000', 's1'),
      ...seq('1111', 's2'),
      ...seq('10', 's2', 'kickflip'),
      ...seq('1', 's3'),
    ];
    const sum = sessionSummary('s2', list);
    expect(sum).toHaveLength(2);
    expect(sum[0]).toMatchObject({ trickId: 'ollie', attempts: 4, landed: 4, rate: 100, scoreAfter: 5 });
    expect(sum[1]).toMatchObject({ trickId: 'kickflip', attempts: 2, rate: 50, scoreAfter: 5 });
  });

  it('donne la progression de chaque couple : avant, après, écart et statut', () => {
    const list = [...seq('0000', 's1'), ...seq('1111', 's2'), ...seq('1', 's2', 'kickflip')];
    const [ollie, kickflip] = sessionSummary('s2', list);
    expect(ollie).toMatchObject({ scoreBefore: 0, scoreAfter: 5, delta: 5, statusAfter: 'progress' });
    expect(kickflip).toMatchObject({ scoreBefore: null, scoreAfter: 10, delta: null, statusAfter: 'solid' });
  });

  it('totalise une session', () => {
    expect(sessionTotals([...seq('110'), ...seq('1', 's1', 'kickflip')])).toEqual({ attempts: 4, landed: 3, rate: 75, pairs: 2 });
    expect(sessionTotals([])).toEqual({ attempts: 0, landed: 0, rate: 0, pairs: 0 });
  });

  it('la vue d’un couple donne score, fenêtre, dernier essai et courbe', () => {
    const list = [...seq('0000000', 's1'), ...seq('11111', 's2')];
    const v = pairView(indexAttempts(list), 'ollie', 'regular');
    expect(v.count).toBe(12);
    expect(v.window).toHaveLength(10);
    expect(v.windowLanded).toBe(5);
    expect(v.score).toBe(5);
    expect(v.last?.sessionId).toBe('s2');
    expect(v.series.map((p) => p.rate)).toEqual([0, 100]);
    expect(pairView(indexAttempts(list), 'kickflip', 'regular')).toMatchObject({ count: 0, score: null, status: 'never', last: null });
  });

  it('formate les scores', () => {
    expect(formatScore(null)).toBe('–');
    expect(formatScore(7)).toBe('7');
    expect(formatScore(6.7)).toBe('6.7');
  });
});
