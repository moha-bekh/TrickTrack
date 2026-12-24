/**
 * Contrat TypeScript ↔ Swift : les deux côtés relisent les mêmes exemples (contract/live-session.json).
 * Côté Swift : ios/App/Shared/Tests. Changer un champ d'un seul côté fait échouer l'un des deux.
 */
import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import contract from '../contract/live-session.json';
import { TrickDB } from './db';
import { createDeviceStore, memoryStorage } from './device';
import { activityState } from './liveTaps';
import { createLiveSession, type LiveView } from './session';
import type { Attempt, Land } from './types';

const ollie = { trickId: 'ollie', stance: 'regular' as const };
const at = { sessionId: 's1', timestamp: 1 };
const attempt = (id: string, landed: boolean, trickId = 'ollie'): Attempt => ({ id, ...at, ...ollie, trickId, landed });
const land = (id: string, trickId = 'ollie'): Land => ({ id, ...at, ...ollie, trickId });
const view = (over: object) =>
  ({
    session: { id: 's1', startedAt: 1 },
    pair: ollie,
    trick: { name: 'Ollie' },
    valid: true,
    stats: { score: 7, landedTotal: 9 },
    pairSession: { attempts: 3, landed: 2 },
    sessionAttempts: [],
    sessionLands: [],
    ...over,
  }) as unknown as LiveView;

it('l’état envoyé à l’activité est celui que Swift sait lire', () => {
  const sessionAttempts = [attempt('1', true), attempt('2', true), attempt('3', false), attempt('4', false, 'kickflip')];
  const json = (v: LiveView) => JSON.parse(JSON.stringify(activityState(v, 'Choisis un trick')));
  expect(json(view({ exam: true, sessionAttempts }))).toEqual(contract.states.exam);
  expect(json(view({ exam: false, sessionLands: [land('1'), land('2'), land('3', 'kickflip')] }))).toEqual(contract.states.free);
  expect(json(view({ exam: false, valid: false, pair: null }))).toEqual(contract.states.noPair);
});

it('les taps écrits par Swift sont enregistrés', async () => {
  const db = new TrickDB('contract');
  const live = createLiveSession(db, createDeviceStore(memoryStorage()));
  await db.sessions.add({ id: 's1', startedAt: 1, endedAt: 2 });
  await live.recordTaps(contract.taps);
  expect(await db.attempts.toArray()).toEqual([{ id: 'tap-lock-exam-missed', sessionId: 's1', ...ollie, landed: false, timestamp: 1734520000123 }]);
  expect(await db.lands.toArray()).toEqual([{ id: 'tap-watch-free-landed', sessionId: 's1', trickId: 'ollie', stance: 'fakie', timestamp: 1734520001000 }]);
});
