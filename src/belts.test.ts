import { describe, expect, it } from 'vitest';
import { WARMUP_MAX } from './rules';
import { SEED_TRICKS } from './seed';
import { allStats, beltProgress, sessionReport, sortTricks, unlockedBelts, warmupList } from './stats';
import { STANCES, type Attempt, type Belt, type Focus, type Stance, type Trick } from './types';

let clock = 1_000;
let n = 0;
/** n tentatives posées (ou ratées) pour un couple. */
function hits(trickId: string, stance: Stance, count = 7, landed = true, sessionId = 's1'): Attempt[] {
  return Array.from({ length: count }, () => ({ id: `a${n++}`, sessionId, trickId, stance, landed, timestamp: (clock += 1000) }));
}
const ofBelt = (belt: Belt) => SEED_TRICKS.filter((t) => t.belt === belt);
const progress = (attempts: Attempt[], tricks: Trick[] = SEED_TRICKS, manual = {}) =>
  beltProgress(tricks, allStats(tricks, attempts), manual);
const get = (p: ReturnType<typeof progress>, b: Belt) => p.find((x) => x.belt === b)!;

describe('badges de ceinture', () => {
  it('aucune ceinture sans tentative', () => {
    const p = progress([]);
    expect(unlockedBelts(p)).toEqual([]);
    expect(get(p, 'orange')).toMatchObject({ total: 7, done: 0 });
    expect(get(p, 'blanche')).toMatchObject({ total: 6, done: 0 });
  });

  it('tous les tricks orange solides en regular débloquent la ceinture orange', () => {
    const attempts = ofBelt('orange').flatMap((t) => hits(t.id, 'regular'));
    const p = progress(attempts);
    expect(get(p, 'orange')).toMatchObject({ unlocked: true, total: 7, done: 7, missing: [] });
    expect(unlockedBelts(p)).toEqual(['orange']);
  });

  it("il suffit d'un trick orange en cours pour bloquer la ceinture", () => {
    const [first, ...rest] = ofBelt('orange');
    const attempts = [...rest.flatMap((t) => hits(t.id, 'regular')), ...hits(first.id, 'regular', 5, false)];
    const o = get(progress(attempts), 'orange');
    expect(o.unlocked).toBe(false);
    expect(o.done).toBe(6);
    expect(o.missing).toEqual([{ trickId: first.id, stances: ['regular'] }]);
  });

  it('les autres positions ne comptent pas pour la ceinture (regular seulement)', () => {
    const attempts = ofBelt('blanche').flatMap((t) => hits(t.id, t.stances.includes('fakie') ? 'fakie' : 'regular', 7, true));
    const b = get(progress(attempts), 'blanche');
    expect(b.unlocked).toBe(false); // seul Tail stop (R) est validé
    expect(b.done).toBe(1);
  });

  it('acquis compte comme au moins solide', () => {
    const attempts = ofBelt('jaune').flatMap((t) => ['s1', 's2', 's3'].flatMap((s) => hits(t.id, 'regular', 5, true, s)));
    expect(get(progress(attempts), 'jaune').unlocked).toBe(true);
  });

  it('marron : tous les tricks orange solides dans les quatre positions', () => {
    const regularOnly = ofBelt('orange').flatMap((t) => hits(t.id, 'regular'));
    const m1 = get(progress(regularOnly), 'marron');
    expect(m1).toMatchObject({ unlocked: false, total: 7, done: 0 });
    expect(m1.missing[0].stances).toEqual(['fakie', 'nollie', 'switch']);
    const all = ofBelt('orange').flatMap((t) => STANCES.flatMap((s) => hits(t.id, s)));
    const p = progress(all);
    expect(get(p, 'marron').unlocked).toBe(true);
    expect(unlockedBelts(p)).toEqual(['orange', 'marron']);
  });

  it('une ceinture sans trick reste verrouillée (bleue)', () => {
    expect(get(progress([]), 'bleue')).toMatchObject({ unlocked: false, total: 0 });
  });

  it('les tricks archivés ne comptent pas', () => {
    const tricks = SEED_TRICKS.map((t) => (t.id === 'varial-flip' ? { ...t, archived: true } : t));
    expect(get(progress([], tricks), 'verte').total).toBe(0);
  });

  it('un trick sans regular est jugé sur sa première position', () => {
    const tricks: Trick[] = [{ id: 'x', name: 'X', category: 'flat', level: 1, stances: ['fakie', 'switch'], custom: true, archived: false, belt: 'bleue' }];
    expect(get(progress(hits('x', 'fakie'), tricks), 'bleue').unlocked).toBe(true);
  });

  it('noire : uniquement cochée à la main', () => {
    const all = SEED_TRICKS.flatMap((t) => t.stances.map((s) => hits(t.id, s))).flat();
    expect(get(progress(all), 'noire').unlocked).toBe(false);
    expect(get(progress([], SEED_TRICKS, { noire: true }), 'noire')).toMatchObject({ unlocked: true, manual: true });
  });
});

describe('tri par ceinture', () => {
  it('blanche → jaune → orange → verte, puis sans ceinture', () => {
    const flat = sortTricks(SEED_TRICKS).filter((t) => t.category === 'flat');
    const belts = flat.map((t) => t.belt ?? '-');
    expect(belts.indexOf('jaune')).toBeGreaterThan(belts.lastIndexOf('blanche'));
    expect(belts.indexOf('orange')).toBeGreaterThan(belts.lastIndexOf('jaune'));
    expect(belts.indexOf('verte')).toBeGreaterThan(belts.lastIndexOf('orange'));
    expect(belts.at(-1)).toBe('-'); // 360 shove-it
  });

  it('un trick sans ceinture garde son ordre par niveau', () => {
    const rampe = sortTricks(SEED_TRICKS).filter((t) => t.category === 'rampe').map((t) => t.level);
    expect(rampe).toEqual([...rampe].sort());
  });
});

describe('échauffement', () => {
  const focus = (trickId: string, stance: Stance, addedAt = 1): Focus => ({ trickId, stance, addedAt });

  it('couples solides triés par ceinture puis niveau, puis les épinglés', () => {
    const attempts = [
      ...hits('kickflip', 'regular'), // orange niv 3
      ...hits('tail-stop', 'regular'), // blanche
      ...hits('drop-in', 'regular'), // sans ceinture
      ...hits('ollie', 'regular'), // orange niv 1
      ...hits('ollie', 'fakie', 5, false), // en cours : exclu
      ...hits('popcorn', 'regular'), // jaune
    ];
    const stats = allStats(SEED_TRICKS, attempts);
    const list = warmupList(SEED_TRICKS, stats, [focus('heelflip', 'regular')]);
    expect(list.map((i) => `${i.trickId}:${i.stance}`)).toEqual([
      'tail-stop:regular',
      'popcorn:regular',
      'ollie:regular',
      'kickflip:regular',
      'drop-in:regular',
      'heelflip:regular',
    ]);
    expect(list.at(-1)?.pinned).toBe(true);
  });

  it(`limite à ${WARMUP_MAX} en gardant les plus récemment travaillés et tous les épinglés`, () => {
    const flat = SEED_TRICKS.filter((t) => t.category === 'flat' && t.stances.includes('regular'));
    const attempts = flat.flatMap((t) => hits(t.id, 'regular')); // le dernier de la liste est le plus récent
    const stats = allStats(SEED_TRICKS, attempts);
    const pins = [focus('manual', 'regular', 1), focus('ollie', 'switch', 2)];
    const list = warmupList(SEED_TRICKS, stats, pins);
    expect(list).toHaveLength(WARMUP_MAX);
    expect(list.slice(-2).map((i) => i.trickId)).toEqual(['manual', 'ollie']);
    const kept = new Set(list.filter((i) => !i.pinned).map((i) => i.trickId));
    const mostRecent = flat.slice(-(WARMUP_MAX - 2)).map((t) => t.id);
    expect([...kept].sort()).toEqual([...mostRecent].sort());
  });

  it("un couple épinglé et solide n'apparaît qu'une fois, à la fin", () => {
    const stats = allStats(SEED_TRICKS, hits('ollie', 'regular'));
    const list = warmupList(SEED_TRICKS, stats, [focus('ollie', 'regular')]);
    expect(list).toEqual([{ trickId: 'ollie', stance: 'regular', pinned: true }]);
  });

  it('ignore les tricks archivés', () => {
    const tricks = SEED_TRICKS.map((t) => (t.id === 'ollie' ? { ...t, archived: true } : t));
    const stats = allStats(tricks, hits('ollie', 'regular'));
    expect(warmupList(tricks, stats, [focus('ollie', 'fakie')])).toEqual([]);
  });
});

describe('bilan de session : médailles débloquées', () => {
  it('ne compte que les médailles que cette session a fait passer', () => {
    const fer = ofBelt('blanche');
    const before = fer.slice(1).flatMap((t) => hits(t.id, t.stances[0], 7, true, 'avant'));
    const last = hits(fer[0].id, fer[0].stances[0], 7, true, 'finale');
    const report = sessionReport('finale', SEED_TRICKS, [...before, ...last]);
    expect(report.medalsUnlocked).toEqual(['blanche']);
    expect(report.totals).toMatchObject({ attempts: 7, landed: 7, rate: 100, pairs: 1 });
    expect(report.rows).toHaveLength(1);
    expect(sessionReport('avant', SEED_TRICKS, [...before, ...last]).medalsUnlocked).toEqual([]);
  });

  it('la Légende manuelle ne compte pas comme débloquée par une session', () => {
    const report = sessionReport('x', SEED_TRICKS, hits('ollie', 'regular', 1, true, 'x'), { noire: true });
    expect(report.medalsUnlocked).not.toContain('noire');
  });
});
