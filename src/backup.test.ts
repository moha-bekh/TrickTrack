import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { exportData, importData, parseBackup } from './backup';
import { TrickDB } from './db';
import { SEED_TRICKS } from './seed';

describe('base et sauvegarde', () => {
  it('pré-remplit le répertoire à la création', async () => {
    const db = new TrickDB('seed-test');
    expect(await db.tricks.count()).toBe(SEED_TRICKS.length);
    expect((await db.tricks.get('drop-in'))?.stances).toEqual(['regular']);
    db.close();
  });

  it('un export réimporté dans une app vide redonne exactement les mêmes données', async () => {
    const src = new TrickDB('export-src');
    await src.tricks.add({ id: 'x', name: 'Tre flip', category: 'flat', level: 4, stances: ['regular'], custom: true, archived: false });
    await src.tricks.update('ollie', { archived: true });
    await src.sessions.add({ id: 's1', startedAt: 1, endedAt: 2, spot: 'Bercy', note: 'bien 🛹' });
    await src.sessions.add({ id: 's2', startedAt: 3 });
    await src.attempts.bulkAdd([
      { id: 'a1', sessionId: 's1', trickId: 'ollie', stance: 'fakie', landed: true, timestamp: 10 },
      { id: 'a2', sessionId: 's1', trickId: 'x', stance: 'regular', landed: false, timestamp: 11 },
    ]);
    await src.focus.add({ trickId: 'kickflip', stance: 'regular', addedAt: 5 });
    await src.meta.put({ key: 'blackBelt', value: { done: true, at: 7 } });
    await src.tricks.update('heelflip', { belt: undefined });
    const backup = await exportData(src);
    const text = JSON.stringify(backup);

    const dst = new TrickDB('export-dst'); // app vide (juste les données de départ)
    await importData(dst, parseBackup(text));
    const again = await exportData(dst);
    expect({ ...again, exportedAt: 0 }).toEqual({ ...backup, exportedAt: 0 });
    src.close();
    dst.close();
  });

  it('refuse un fichier qui n’est pas une sauvegarde', () => {
    expect(() => parseBackup('{"foo":1}')).toThrow();
  });
});
