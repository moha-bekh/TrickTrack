import 'fake-indexeddb/auto';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createActions } from './actions';
import { exportData, importData, parseBackup, type Backup } from './backup';
import { TrickDB } from './db';
import { createDeviceStore, memoryStorage } from './device';
import { setLang } from './i18n';
import { createLiveSession } from './session';
import { BELTS, CATEGORIES, SPOT_KINDS, STANCES } from './types';

setLang('fr');

let n = 0;
function setup() {
  const db = new TrickDB(`backup-safety-${++n}`);
  const live = createLiveSession(db, createDeviceStore(memoryStorage()));
  return { db, live, actions: createActions(db, live) };
}

const valid = (): Backup => ({
  format: 'tricktrack-backup',
  version: 5,
  exportedAt: 1,
  tricks: [{ id: 'ollie', name: 'Ollie', category: 'flat', level: 1, stances: ['regular'], custom: false, archived: false }],
  sessions: [{ id: 's1', startedAt: 1, endedAt: 2 }],
  attempts: [{ id: 'a1', sessionId: 's1', trickId: 'ollie', stance: 'regular', landed: true, timestamp: 1 }],
  lands: [{ id: 'l1', sessionId: 's1', trickId: 'ollie', stance: 'regular', timestamp: 1 }],
  reviews: [{ id: 'r1', sessionId: 's1', trickId: 'ollie', stance: 'regular', landed: true, tries: 1, timestamp: 1 }],
  focus: [{ trickId: 'ollie', stance: 'regular', addedAt: 1 }],
  meta: [{ key: 'blackBelt', value: { done: false } }],
  spots: [{ id: 'p1', name: 'Bercy', createdAt: 1 }],
});
const parse = (b: unknown) => parseBackup(JSON.stringify(b));

describe('sauvegarde abîmée', () => {
  it('accepte une sauvegarde saine', () => {
    expect(parse(valid())).toEqual(valid());
  });

  it.each<[string, keyof Backup, unknown]>([
    ['trick sans positions', 'tricks', { stances: undefined }],
    ['trick avec une position inconnue', 'tricks', { stances: ['banana'] }],
    ['trick sans aucune position', 'tricks', { stances: [] }],
    ['trick avec une médaille inconnue', 'tricks', { belt: 'rose' }],
    ['session sans début', 'sessions', { startedAt: undefined }],
    ['session avec une fin en texte', 'sessions', { endedAt: 'hier' }],
    ['essai avec une position inconnue', 'attempts', { stance: 'banana' }],
    ['essai posé en texte', 'attempts', { landed: 'oui' }],
    ['posé libre sans date', 'lands', { timestamp: null }],
    ['révision sans nombre d’essais', 'reviews', { tries: undefined }],
    ['focus sans trick', 'focus', { trickId: undefined }],
    ['réglage sans clé', 'meta', { key: undefined }],
    ['spot sans nom', 'spots', { name: 3 }],
  ])('refuse : %s, en nommant la liste et la ligne', (_name, list, patch) => {
    const b = valid();
    const rows = b[list] as object[];
    expect(() => parse({ ...b, [list]: [rows[0], { ...rows[0], id: 'autre', ...(patch as object) }] })).toThrow(new RegExp(`${list}.*2`));
  });

  it('refuse une ligne vide, même dans une vieille sauvegarde à convertir', () => {
    expect(() => parse({ ...valid(), version: 1, tricks: [null] })).toThrow(/tricks.*1/);
    expect(() => parse({ ...valid(), version: 2, sessions: [null] })).toThrow(/sessions.*1/);
  });

  it('refuse deux lignes avec le même identifiant', () => {
    const b = valid();
    expect(() => parse({ ...b, sessions: [b.sessions[0], b.sessions[0]] })).toThrow(/sessions.*2/);
  });

  it('explique qu’un fichier illisible n’est pas une sauvegarde', () => {
    expect(() => parseBackup('pas du json')).toThrow(/pas une sauvegarde/);
  });
});

describe('copie de sécurité avant import', () => {
  it('garde les données remplacées et sait les remettre', async () => {
    const { db, live, actions } = setup();
    const id = await live.start({ pair: { trickId: 'ollie', stance: 'regular' } });
    await live.finish('avant');
    expect(await actions.safetyCopy()).toBeNull();

    await actions.importBackup(parse(valid()));
    expect((await db.sessions.toArray()).map((s) => s.id)).toEqual(['s1']);
    expect(await actions.safetyCopy()).toMatchObject({ sessions: 1, attempts: 0 });

    expect(await actions.restoreSafetyCopy()).toBe(true);
    expect((await db.sessions.toArray()).map((s) => s.id)).toEqual([id]);

    // La restauration s'annule de la même façon.
    await actions.restoreSafetyCopy();
    expect((await db.sessions.toArray()).map((s) => s.id)).toEqual(['s1']);
  });

  it('un import qui échoue ne change ni les données ni la copie', async () => {
    const { db, actions } = setup();
    await db.sessions.add({ id: 'bonne', startedAt: 1, endedAt: 2 });
    const broken = { ...valid(), sessions: [...valid().sessions, ...valid().sessions] }; // doublon, sans passer par parseBackup
    await expect(actions.importBackup(broken)).rejects.toThrow();
    expect((await db.sessions.toArray()).map((s) => s.id)).toEqual(['bonne']);
    expect(await actions.safetyCopy()).toBeNull();
  });

  it('rien à remettre : renvoie false', async () => {
    expect(await setup().actions.restoreSafetyCopy()).toBe(false);
  });
});

/* ── Propriété : export → fichier → import → export redonne les mêmes données ── */

const time = fc.integer({ min: 0, max: 4e12 });
const text = fc.string({ unit: 'grapheme', maxLength: 20 });
const maybe = <T,>(a: fc.Arbitrary<T>) => fc.option(a, { nil: undefined });
const stance = fc.constantFrom(...STANCES);
const list = <T extends { id: string }>(a: fc.Arbitrary<T>) => fc.uniqueArray(a, { selector: (x) => x.id, maxLength: 8 });
const pair = { trickId: text, stance };

const anyBackup: fc.Arbitrary<Backup> = fc.record({
  format: fc.constant('tricktrack-backup' as const),
  version: fc.constant(5),
  exportedAt: time,
  tricks: list(
    fc.record({
      id: text,
      name: text,
      category: fc.constantFrom(...CATEGORIES),
      level: fc.constantFrom(1 as const, 2 as const, 3 as const, 4 as const),
      stances: fc.uniqueArray(stance, { minLength: 1 }),
      custom: fc.boolean(),
      archived: fc.boolean(),
      belt: maybe(fc.constantFrom(...BELTS)),
    }),
  ),
  sessions: list(fc.record({ id: text, startedAt: time, endedAt: maybe(time), spotId: maybe(text), note: maybe(text) })),
  attempts: list(fc.record({ id: text, sessionId: text, ...pair, landed: fc.boolean(), timestamp: time })),
  lands: list(fc.record({ id: text, sessionId: text, ...pair, timestamp: time })),
  reviews: list(fc.record({ id: text, sessionId: text, ...pair, landed: fc.boolean(), tries: fc.integer({ min: 1, max: 5 }), timestamp: time })),
  focus: fc.uniqueArray(fc.record({ ...pair, addedAt: time }), { selector: (f) => JSON.stringify([f.trickId, f.stance]), maxLength: 3 }),
  meta: fc.constant([{ key: 'blackBelt', value: { done: true, at: 7 } }]),
  spots: list(fc.record({ id: text, name: text, kind: maybe(fc.constantFrom(...SPOT_KINDS)), note: maybe(text), address: maybe(text), createdAt: time })),
});

/** Même contenu, quel que soit l'ordre des lignes ; les champs absents et `undefined` se valent (JSON). */
const canonical = (b: Backup) => {
  const { exportedAt: _at, ...rest } = JSON.parse(JSON.stringify(b)) as Backup;
  for (const v of Object.values(rest)) if (Array.isArray(v)) v.sort((a, c) => (JSON.stringify(a) < JSON.stringify(c) ? -1 : 1));
  return rest;
};

it('aller-retour : une sauvegarde quelconque revient identique', async () => {
  const db = new TrickDB('backup-roundtrip');
  await fc.assert(
    fc.asyncProperty(anyBackup, async (b) => {
      await importData(db, parse(b));
      const file = JSON.stringify(await exportData(db));
      expect(canonical(parseBackup(file))).toEqual(canonical(b));
    }),
    { numRuns: 60 },
  );
});
