import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { createActions } from './actions';
import { TrickDB } from './db';
import { DEVICE_KEYS, createDeviceStore, memoryStorage } from './device';
import { canPin, nextFocus, usableFocus } from './focus';
import { MAX_FOCUS } from './rules';
import { advanceWarmup, createLiveSession, currentPair, liveView, workOnState, type LiveState } from './session';
import type { WarmupItem } from './stats';

let n = 0;
/** Une base vierge (pré-remplie avec le répertoire), un stockage en mémoire, et les modules branchés dessus. */
function setup() {
  const db = new TrickDB(`session-test-${++n}`);
  const store = createDeviceStore(memoryStorage());
  const live = createLiveSession(db, store);
  const actions = createActions(db, live);
  const state = () => store.read<LiveState | null>(DEVICE_KEYS.live, null);
  return { db, store, live, actions, state };
}

const ollie = { trickId: 'ollie', stance: 'regular' as const };
const kickflip = { trickId: 'kickflip', stance: 'regular' as const };
const heelflip = { trickId: 'heelflip', stance: 'regular' as const };
const warm = (...pairs: (typeof ollie)[]): WarmupItem[] => pairs.map((p) => ({ ...p, pinned: false }));

describe('session en direct : transitions pures', () => {
  const base: LiveState = { sessionId: 's', pair: heelflip, warmup: { items: warm(ollie, kickflip), index: 0 } };

  it("l'élément d'échauffement passe avant le couple libre", () => {
    expect(currentPair(base)).toEqual(ollie);
    expect(currentPair({ ...base, warmup: null })).toEqual(heelflip);
  });

  it("après le dernier élément, l'échauffement enchaîne sur le prochain « À bosser »", () => {
    const second = advanceWarmup(base, heelflip);
    expect(currentPair(second)).toEqual(kickflip);
    const done = advanceWarmup(second, heelflip);
    expect(done.warmup).toBeNull();
    expect(done.pair).toEqual(heelflip);
  });

  it('sans « À bosser », la fin de l’échauffement garde le couple en cours', () => {
    const done = advanceWarmup({ ...base, warmup: { items: warm(ollie), index: 0 } }, null);
    expect(done.pair).toEqual(ollie);
  });

  it('« bosser ce couple » interrompt l’échauffement', () => {
    const s = workOnState(base, kickflip);
    expect(s.warmup).toBeNull();
    expect(currentPair(s)).toEqual(kickflip);
  });
});

describe('session en direct : cycle de vie', () => {
  it('démarre sur le premier « À bosser », enregistre, annule, termine et efface son état', async () => {
    const { db, live, actions, state } = setup();
    await actions.togglePin(kickflip);
    const spotId = await actions.addSpot(' Bercy ');
    expect(await actions.addSpot('bercy')).toBe(spotId); // même nom, même spot
    const id = await live.start({ spotId });
    expect((await db.sessions.get(id))?.spotId).toBe(spotId);
    expect((await db.spots.get(spotId))?.name).toBe('Bercy');
    expect(currentPair(state())).toEqual(kickflip);

    await live.record(true);
    await live.record(false);
    expect(await db.attempts.where('sessionId').equals(id).count()).toBe(2);
    const undone = await live.undo();
    expect(undone?.landed).toBe(false);
    expect(await db.attempts.where('sessionId').equals(id).count()).toBe(1);

    expect(await live.finish('  bien  ')).toBe(id);
    const s = await db.sessions.get(id);
    expect(s?.endedAt).toBeDefined();
    expect(s?.note).toBe('bien');
    expect(state()).toBeNull();
    expect(await live.active()).toBeNull();
    db.close();
  });

  it("l'échauffement se déroule puis passe au focus", async () => {
    const { db, live, actions, state } = setup();
    await actions.togglePin(heelflip);
    await live.start({ warmup: warm(ollie, kickflip) });
    expect(currentPair(state())).toEqual(ollie);
    await live.record(true);
    expect((await db.attempts.toArray())[0]).toMatchObject(ollie);
    await live.nextWarmup();
    expect(currentPair(state())).toEqual(kickflip);
    await live.nextWarmup();
    expect(state()?.warmup).toBeNull();
    expect(currentPair(state())).toEqual(heelflip);
    db.close();
  });

  it('« bosser ce trick » pendant l’échauffement le sélectionne vraiment (bug corrigé)', async () => {
    const { db, live, actions, state } = setup();
    await actions.togglePin(heelflip);
    await live.start({ warmup: warm(ollie, kickflip) });
    await live.workOn(kickflip);
    expect(state()?.warmup).toBeNull();
    expect(currentPair(state())).toEqual(kickflip);
    await live.record(true);
    expect((await db.attempts.toArray()).at(-1)).toMatchObject(kickflip);
    db.close();
  });

  it('« bosser ce trick » sans session en ouvre une sur ce couple', async () => {
    const { db, live, state } = setup();
    await live.workOn(kickflip);
    const active = await live.active();
    expect(active).not.toBeNull();
    expect(state()).toMatchObject({ sessionId: active!.id, pair: kickflip, warmup: null });
    db.close();
  });

  it("n'enregistre rien sur un couple invalide (trick archivé)", async () => {
    const { db, live, actions } = setup();
    await live.start({ pair: ollie });
    await actions.setArchived('ollie', true);
    expect(await live.record(true)).toBeNull();
    expect(await db.attempts.count()).toBe(0);
    db.close();
  });

  it("ignore l'état d'une autre session", async () => {
    const { db, store, live, state } = setup();
    store.write(DEVICE_KEYS.live, { sessionId: 'ancienne', pair: heelflip, warmup: null });
    await live.start({ pair: ollie });
    const id = (await live.active())!.id;
    expect(state()?.sessionId).toBe(id);
    const view = liveView((await db.sessions.get(id))!, { sessionId: 'ancienne', pair: heelflip, warmup: null }, await db.tricks.toArray(), [], []);
    expect(view.pair).toBeNull();
    db.close();
  });

  it("supprimer la session ou importer une sauvegarde efface l'état en direct", async () => {
    const { db, live, actions, state } = setup();
    const id = await live.start({ pair: ollie });
    await live.record(true);
    await live.remove(id);
    expect(state()).toBeNull();
    expect(await db.attempts.count()).toBe(0);

    await live.start({ pair: ollie });
    const backup = await actions.exportBackup();
    await actions.importBackup(backup);
    expect(state()).toBeNull();
    db.close();
  });
});

describe('vue de session', () => {
  it('score du couple, bilan de la session et raccourcis sans doublon', async () => {
    const { db, live, actions } = setup();
    await actions.togglePin(ollie);
    const id = await live.start();
    // Horodatages explicites : plusieurs essais dans la même milliseconde rendraient l'ordre aléatoire.
    const rows: [typeof ollie, boolean][] = [[ollie, true], [ollie, true], [ollie, false], [kickflip, false]];
    await db.attempts.bulkAdd(rows.map(([p, landed], i) => ({ id: `a${i}`, sessionId: id, ...p, landed, timestamp: 1000 + i })));
    const session = (await live.active())!;
    const view = liveView(session, { sessionId: session.id, pair: ollie, warmup: null }, await db.tricks.toArray(), await db.attempts.toArray(), await db.focus.toArray());
    expect(view.valid).toBe(true);
    expect(view.stats?.score).toBeCloseTo(6.7);
    expect(view.pairSession).toEqual({ attempts: 3, landed: 2 });
    expect(view.recent).toEqual([kickflip, ollie]);
    expect(view.shortcuts).toEqual([ollie, kickflip]);
    expect(view.last).toMatchObject({ ...kickflip, landed: false });
    db.close();
  });
});

describe('« À bosser »', () => {
  it(`refuse un ${MAX_FOCUS + 1}e couple avec un résultat typé`, async () => {
    const { db, actions } = setup();
    for (const t of ['ollie', 'kickflip', 'heelflip']) expect(await actions.togglePin({ trickId: t, stance: 'regular' })).toEqual({ ok: true, pinned: true });
    expect(await actions.togglePin({ trickId: 'manual', stance: 'regular' })).toEqual({ ok: false, reason: 'full' });
    expect(await actions.togglePin(ollie)).toEqual({ ok: true, pinned: false });
    db.close();
  });

  it('canPin, usableFocus et nextFocus suivent les tricks', async () => {
    const { db, actions } = setup();
    await db.focus.bulkAdd([
      { ...ollie, addedAt: 1 },
      { ...kickflip, addedAt: 2 },
    ]);
    let focus = await db.focus.toArray();
    expect(canPin(focus, heelflip)).toBe(true);
    expect(nextFocus(focus, await db.tricks.toArray())).toEqual(ollie);

    await actions.setArchived('ollie', true);
    focus = await db.focus.toArray();
    expect(focus.map((f) => f.trickId)).toEqual(['kickflip']);
    expect(usableFocus(focus, await db.tricks.toArray())).toHaveLength(1);
    db.close();
  });

  it('réordonne le focus ; le premier devient le prochain à bosser', async () => {
    const { db, actions } = setup();
    await db.focus.bulkAdd([
      { ...ollie, addedAt: 5 },
      { ...kickflip, addedAt: 5 },
      { ...heelflip, addedAt: 9 },
    ]);
    const order = async () => (await db.focus.orderBy('addedAt').toArray()).map((f) => f.trickId);
    await actions.setFocusOrder([heelflip, ollie, kickflip]);
    expect(await order()).toEqual(['heelflip', 'ollie', 'kickflip']);
    expect(nextFocus(await db.focus.toArray(), await db.tricks.toArray())?.trickId).toBe('heelflip');
    await actions.setFocusOrder([kickflip]); // les autres gardent leur ordre, à la suite
    expect(await order()).toEqual(['kickflip', 'heelflip', 'ollie']);
    db.close();
  });

  it('retirer une position d’un trick la retire du focus', async () => {
    const { db, actions } = setup();
    await actions.togglePin({ trickId: 'ollie', stance: 'fakie' });
    const trick = (await db.tricks.get('ollie'))!;
    await actions.saveTrick({ ...trick, stances: ['regular'] });
    expect(await db.focus.count()).toBe(0);
    db.close();
  });
});

describe('session en direct : taps de l’écran verrouillé et de la montre', () => {
  it('chaque tap devient une tentative du couple en cours, une seule fois même rejoué', async () => {
    const { db, live } = setup();
    const id = await live.start({ pair: ollie });
    const tap = { id: 'a', sessionId: id, landed: true, timestamp: Date.now() + 5 };
    await live.recordTaps([tap]);
    await live.recordTaps([tap]); // rejoué après un plantage avant l'acquittement
    const list = await db.attempts.where('sessionId').equals(id).toArray();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: 'tap-a', trickId: 'ollie', stance: 'regular', landed: true, timestamp: tap.timestamp });
  });

  it('ignore les taps d’une autre session, et sans session active', async () => {
    const { db, live } = setup();
    expect(await live.recordTaps([{ id: 'x', sessionId: 'old', landed: true, timestamp: Date.now() }])).toEqual([]);
    await live.start({ pair: ollie });
    await live.recordTaps([{ id: 'y', sessionId: 'other', landed: false, timestamp: Date.now() }]);
    expect(await db.attempts.count()).toBe(0);
  });

  it('une annulation de la montre supprime la tentative du tap', async () => {
    const { db, live } = setup();
    const id = await live.start({ pair: kickflip });
    const now = Date.now();
    await live.recordTaps([{ id: 'a', sessionId: id, landed: false, timestamp: now }]);
    await live.recordTaps([{ id: 'undo-a', undoes: 'a', sessionId: id, landed: false, timestamp: now + 1 }]);
    expect(await db.attempts.count()).toBe(0);
  });
});
