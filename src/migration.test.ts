import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { parseBackup } from './backup';
import { SCHEMA_V1, TrickDB } from './db';
import { BELT_NEW_TRICKS, SEED_TRICKS, SEED_TRICKS_V1, normName } from './seed';
import type { Attempt, Session, Trick } from './types';

const sessions: Session[] = [
  { id: 's1', startedAt: 1, endedAt: 2, spot: 'Bercy', note: 'ok' },
  { id: 's2', startedAt: 3 }, // session en cours
];
const attempts: Attempt[] = [
  { id: 'a1', sessionId: 's1', trickId: 'ollie', stance: 'regular', landed: true, timestamp: 10 },
  { id: 'a2', sessionId: 's1', trickId: 'kickflip', stance: 'fakie', landed: false, timestamp: 11 },
  { id: 'a3', sessionId: 's2', trickId: 'perso-1', stance: 'regular', landed: true, timestamp: 12 },
];
const custom: Trick[] = [
  { id: 'perso-1', name: 'Tre flip', category: 'flat', level: 4, stances: ['regular'], custom: true, archived: false },
  // Trick perso portant déjà le nom d'un nouveau trick : ne doit pas être dupliqué.
  { id: 'perso-2', name: 'popcorn', category: 'flat', level: 2, stances: ['regular'], custom: true, archived: false },
];

/** Crée une base au format v1 (comme une installation existante), sans passer par TrickDB. */
async function makeV1(name: string, tricks: Trick[]) {
  const v1 = new Dexie(name);
  v1.version(1).stores(SCHEMA_V1);
  await v1.table('tricks').bulkAdd(tricks);
  await v1.table('sessions').bulkAdd(sessions);
  await v1.table('attempts').bulkAdd(attempts);
  await v1.table('focus').add({ trickId: 'ollie', stance: 'fakie', addedAt: 5 });
  v1.close();
}

describe('migration v1 → v2 (ceintures)', () => {
  it('garde tentatives, sessions, focus et tricks perso intacts', async () => {
    await makeV1('mig-1', [...SEED_TRICKS_V1, ...custom]);
    const db = new TrickDB('mig-1');
    // v3 : le texte de spot devient un spot référencé, le reste de la session est intact.
    const [bercy] = await db.spots.toArray();
    expect(bercy).toMatchObject({ name: 'Bercy', createdAt: 1 });
    expect(await db.sessions.orderBy('startedAt').toArray()).toEqual([{ id: 's1', startedAt: 1, endedAt: 2, spotId: bercy.id, note: 'ok' }, sessions[1]]);
    expect(await db.attempts.orderBy('timestamp').toArray()).toEqual(attempts);
    expect(await db.focus.toArray()).toEqual([{ trickId: 'ollie', stance: 'fakie', addedAt: 5 }]);
    expect(await db.tricks.get('perso-1')).toEqual(custom[0]);
    db.close();
  });

  it('renseigne les ceintures par nom sans toucher au reste du trick', async () => {
    await makeV1('mig-2', [...SEED_TRICKS_V1, ...custom]);
    const db = new TrickDB('mig-2');
    const ollie = await db.tricks.get('ollie');
    expect(ollie).toEqual({ ...SEED_TRICKS_V1[0], belt: 'orange' });
    expect((await db.tricks.get('varial-flip'))?.belt).toBe('verte');
    for (const id of ['360-shove-it', 'manual', 'nose-manual', '50-50-grind', 'boardslide', 'drop-in', 'kickturn', 'axle-stall'])
      expect((await db.tricks.get(id))?.belt).toBeUndefined();
    db.close();
  });

  it("ajoute les nouveaux tricks sans créer de doublon", async () => {
    await makeV1('mig-3', [...SEED_TRICKS_V1, ...custom]);
    const db = new TrickDB('mig-3');
    const all = await db.tricks.toArray();
    const names = all.map((t) => normName(t.name));
    expect(new Set(names).size).toBe(names.length);
    expect(await db.tricks.get('popcorn')).toBeUndefined(); // déjà présent en perso
    expect((await db.tricks.get('perso-2'))?.belt).toBeUndefined(); // trick perso non modifié
    expect(all).toHaveLength(SEED_TRICKS_V1.length + custom.length + BELT_NEW_TRICKS.length - 1);
    expect(await db.tricks.get('tail-stop')).toMatchObject({ belt: 'blanche', stances: ['regular'], category: 'flat' });
    db.close();
  });

  it('ne remplace pas une ceinture déjà choisie à la main', async () => {
    const tricks = SEED_TRICKS_V1.map((t) => (t.id === 'kickflip' ? { ...t, belt: 'jaune' as const } : t));
    await makeV1('mig-4', tricks);
    const db = new TrickDB('mig-4');
    expect((await db.tricks.get('kickflip'))?.belt).toBe('jaune');
    db.close();
  });

  it('une installation neuve a le répertoire complet, sans doublon', async () => {
    const db = new TrickDB('fresh');
    const all = await db.tricks.toArray();
    expect(all).toHaveLength(SEED_TRICKS.length);
    expect(SEED_TRICKS).toHaveLength(29);
    expect(new Set(all.map((t) => normName(t.name))).size).toBe(all.length);
    db.close();
  });

  it('une sauvegarde v1 importée reçoit les ceintures', () => {
    const v1 = { format: 'tricktrack-backup', version: 1, exportedAt: 0, tricks: SEED_TRICKS_V1, sessions, attempts, focus: [] };
    const b = parseBackup(JSON.stringify(v1));
    expect(b.tricks.find((t) => t.id === 'ollie')?.belt).toBe('orange');
    expect(b.tricks).toHaveLength(29);
    expect(b.attempts).toEqual(attempts);
    expect(b.meta).toEqual([]);
  });
});

describe('migration v3 (spots perso)', () => {
  it('un spot par nom, casse et espaces ignorés ; les sessions le référencent', async () => {
    const v2 = new Dexie('mig-spots');
    v2.version(1).stores(SCHEMA_V1);
    v2.version(2).stores({ meta: 'key' });
    await v2.open();
    await v2.table('sessions').bulkAdd([
      { id: 'a', startedAt: 1, spot: 'Bercy' },
      { id: 'b', startedAt: 2, spot: ' bercy  ' },
      { id: 'c', startedAt: 3, spot: 'Le Lab' },
      { id: 'd', startedAt: 4, spot: '   ' },
    ]);
    v2.close();
    const db = new TrickDB('mig-spots');
    const spots = await db.spots.orderBy('name').toArray();
    expect(spots.map((x) => x.name)).toEqual(['Bercy', 'Le Lab']);
    const byId = Object.fromEntries((await db.sessions.toArray()).map((x) => [x.id, x]));
    expect(byId.a.spotId).toBe(spots[0].id);
    expect(byId.b.spotId).toBe(spots[0].id);
    expect(byId.c.spotId).toBe(spots[1].id);
    expect(byId.d.spotId).toBeUndefined();
    expect(Object.values(byId).every((x) => !('spot' in x))).toBe(true);
    db.close();
  });

  it('une sauvegarde v2 est convertie à l’import', () => {
    const backup = parseBackup(JSON.stringify({ format: 'tricktrack-backup', version: 2, exportedAt: 0, tricks: [], sessions: [{ id: 's', startedAt: 1, spot: 'Bercy' }], attempts: [], focus: [], meta: [] }));
    expect(backup.spots).toHaveLength(1);
    expect(backup.sessions[0]).toEqual({ id: 's', startedAt: 1, spotId: backup.spots[0].id });
  });
});
