import { describe, expect, it } from 'vitest';
import { PREREQUISITES, hasCycle, mainStance, nextUnlocked, pathNodes, type Prerequisite } from './path';
import { SEED_TRICKS } from './seed';
import { allStats } from './stats';
import type { Attempt, Stance, Trick } from './types';

let clock = 1_000;
let n = 0;
/** count tentatives pour un couple (7 posées sur 7 = solide). */
function hits(trickId: string, stance: Stance = 'regular', count = 7, landed = true): Attempt[] {
  return Array.from({ length: count }, () => ({ id: `a${n++}`, sessionId: 's1', trickId, stance, landed, timestamp: (clock += 1000) }));
}
const nodes = (attempts: Attempt[], tricks: Trick[] = SEED_TRICKS) => pathNodes(tricks, allStats(tricks, attempts));
const node = (list: ReturnType<typeof nodes>, id: string) => list.find((x) => x.trick.id === id)!;

describe('table des prérequis', () => {
  const ids = new Set(SEED_TRICKS.map((t) => t.id));

  it('ne référence que des tricks du répertoire de départ', () => {
    for (const [id, reqs] of Object.entries(PREREQUISITES)) {
      expect(ids.has(id), id).toBe(true);
      for (const r of reqs) expect(ids.has(r.trickId), `${id} → ${r.trickId}`).toBe(true);
    }
  });

  it('les positions exigées sont applicables au trick prérequis', () => {
    const byId = new Map(SEED_TRICKS.map((t) => [t.id, t]));
    for (const reqs of Object.values(PREREQUISITES))
      for (const r of reqs) if (r.stance) expect(byId.get(r.trickId)!.stances).toContain(r.stance);
  });

  it("n'a aucun cycle", () => {
    expect(hasCycle(PREREQUISITES)).toBe(false);
  });

  it('détecte un cycle', () => {
    const s = (trickId: string): Prerequisite => ({ trickId, min: 'solid' });
    expect(hasCycle({ a: [s('b')], b: [s('c')], c: [s('a')] })).toBe(true);
    expect(hasCycle({ a: [s('a')] })).toBe(true);
    expect(hasCycle({ a: [s('b')], c: [s('b')] })).toBe(false);
  });
});

describe('parcours', () => {
  it('sans tentative : les tricks sans prérequis sont débloqués, les autres verrouillés', () => {
    const list = nodes([]);
    expect(node(list, 'tail-stop').state).toBe('unlocked');
    expect(node(list, 'caveman').state).toBe('unlocked');
    expect(node(list, 'kickflip').state).toBe('locked');
    expect(node(list, 'kickflip').missing).toEqual([{ trickId: 'ollie', stance: 'regular', min: 'solid' }]);
    expect(node(list, 'varial-flip').missing.map((m) => m.trickId)).toEqual(['pop-shove-it', 'kickflip']);
    expect(list.some((x) => x.state === 'done')).toBe(false);
  });

  it('ollie solide débloque kickflip et heelflip', () => {
    const list = nodes(hits('ollie'));
    expect(node(list, 'ollie').state).toBe('done');
    expect(node(list, 'kickflip').state).toBe('unlocked');
    expect(node(list, 'heelflip').state).toBe('unlocked');
    expect(node(list, 'varial-flip').missing.map((m) => m.trickId)).toEqual(['pop-shove-it', 'kickflip']);
  });

  it('un prérequis en rodage ne suffit pas', () => {
    const list = nodes([...hits('ollie', 'regular', 3), ...hits('ollie', 'regular', 3, false)]);
    expect(node(list, 'ollie').status).toBe('progress');
    expect(node(list, 'ollie').state).not.toBe('done');
    expect(node(list, 'kickflip').state).toBe('locked');
  });

  it('seule la position principale compte (regular, sinon la première applicable)', () => {
    expect(nodes(hits('ollie', 'fakie')).find((x) => x.trick.id === 'kickflip')!.state).toBe('locked');
    const nollieOnly: Trick = { id: 'x', name: 'X', category: 'flat', level: 1, stances: ['nollie', 'switch'], custom: true, archived: false };
    expect(mainStance(nollieOnly)).toBe('nollie');
    expect(node(nodes(hits('x', 'nollie'), [...SEED_TRICKS, nollieOnly]), 'x').state).toBe('done');
  });

  it('un trick fait est « done » même si ses prérequis manquent', () => {
    const list = nodes(hits('kickflip'));
    expect(node(list, 'kickflip').state).toBe('done');
    expect(node(list, 'kickflip').missing).toEqual([]);
  });

  it('tricks perso : aucun prérequis, débloqués', () => {
    const mine: Trick = { id: 'kickflip-perso', name: 'Hardflip', category: 'flat', level: 4, stances: ['regular'], custom: true, archived: false };
    expect(node(nodes([], [...SEED_TRICKS, mine]), 'kickflip-perso').state).toBe('unlocked');
    // même si un trick perso reprend l'id d'une entrée de la table
    const clash = { ...SEED_TRICKS.find((t) => t.id === 'kickflip')!, custom: true };
    expect(node(nodes([], [clash]), 'kickflip').state).toBe('unlocked');
  });

  it('ignore les tricks archivés et les prérequis archivés ou supprimés', () => {
    const tricks = SEED_TRICKS.map((t) => (t.id === 'ollie' ? { ...t, archived: true } : t));
    const list = nodes([], tricks);
    expect(list.find((x) => x.trick.id === 'ollie')).toBeUndefined();
    expect(node(list, 'kickflip').state).toBe('unlocked');
    expect(node(nodes([], SEED_TRICKS.filter((t) => t.id !== 'manual')), 'nose-manual').state).toBe('unlocked');
  });

  it('trie par médaille, puis niveau, puis nom ; les tricks sans médaille à la fin', () => {
    const list = nodes([]);
    expect(list[0].trick.belt).toBe('blanche');
    const ranks = list.map((x) => x.trick.belt ?? 'zz');
    expect(ranks.indexOf('jaune')).toBeGreaterThan(ranks.lastIndexOf('blanche'));
    expect(list.at(-1)!.trick.belt).toBeUndefined();
    const orange = list.filter((x) => x.trick.belt === 'orange').map((x) => x.trick.id);
    expect(orange[0]).toBe('ollie');
    expect(orange.indexOf('kickflip')).toBeGreaterThan(orange.indexOf('fs-180'));
    // à niveau égal, un prérequis passe avant le trick qu'il débloque
    expect(orange.indexOf('fs-shove-it')).toBeGreaterThan(orange.indexOf('pop-shove-it'));
    const ramp = list.filter((x) => x.trick.category === 'rampe').map((x) => x.trick.id);
    expect(ramp.slice(0, 2)).toEqual(['kickturn', 'drop-in']);
    expect(ramp.indexOf('rock-and-roll')).toBeGreaterThan(ramp.indexOf('rock-to-fakie'));
  });
});

describe('prochains tricks', () => {
  it('au plus 3, débloqués et pas faits, la médaille la plus basse d’abord', () => {
    const next = nextUnlocked(nodes([]));
    expect(next).toHaveLength(3);
    expect(next.every((x) => x.state === 'unlocked')).toBe(true);
    expect(next.every((x) => x.trick.belt === 'blanche')).toBe(true);
  });

  it('à rang égal, un trick en rodage passe devant', () => {
    const tricks = SEED_TRICKS.filter((t) => t.belt === 'orange');
    const list = nodes([...hits('ollie'), ...hits('kickflip', 'regular', 2), ...hits('kickflip', 'regular', 2, false)], tricks);
    const next = nextUnlocked(list, 10);
    expect(next.map((x) => x.trick.id)).not.toContain('ollie');
    // niveau 2 (180, shove-it) avant niveau 3 (kickflip, heelflip), puis kickflip en rodage avant heelflip
    expect(next.at(-2)!.trick.id).toBe('kickflip');
    expect(next.at(-1)!.trick.id).toBe('heelflip');
  });

  it('vide quand tout est fait', () => {
    const tricks = SEED_TRICKS.filter((t) => t.belt === 'blanche');
    const attempts = tricks.flatMap((t) => hits(t.id, mainStance(t)));
    expect(nextUnlocked(nodes(attempts, tricks))).toEqual([]);
  });
});
