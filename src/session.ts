/**
 * Session en direct : tout le cycle de vie d'une session et l'état « qu'est-ce qu'on bosse maintenant ».
 *
 * - Sessions et tentatives vivent dans Dexie ; l'état en direct (couple choisi, échauffement)
 *   vit dans le device store, lié à l'id de la session. Un état d'une autre session est ignoré.
 * - Transitions pures (currentPair, advanceWarmup, endWarmupState, workOnState) testables sans base.
 * - createLiveSession(db, store) : les intentions (démarrer, essai, annuler, choisir, échauffement,
 *   bosser ce couple, terminer, supprimer). Les écrans n'écrivent rien eux-mêmes.
 * - useLiveSession() : la vue complète de l'écran de session.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { db as appDb, newId, type TrickDB } from './db';
import { DEVICE_KEYS, device as appDevice, useDevice, type DeviceStore } from './device';
import { nextFocus } from './focus';
import { trickMap, useAttempts, useFocus, useTricks } from './hooks';
import { indexAttempts, pairKey, pairView, type PairView, type WarmupItem } from './stats';
import { type Attempt, type Focus, type Pair, type Session, type Trick } from './types';
import { applyTaps } from './liveTaps';
import { splitUndos, type QueuedTap } from './watchTaps';

export interface WarmupProgress {
  items: WarmupItem[];
  index: number;
}

export interface LiveState {
  sessionId: string;
  /** Couple choisi en session libre. */
  pair: Pair | null;
  /** Échauffement en cours ; tant qu'il dure, son élément courant est le couple travaillé. */
  warmup: WarmupProgress | null;
}

/* ── Transitions pures ─────────────────────────────────────────────────── */

const blank = (sessionId: string): LiveState => ({ sessionId, pair: null, warmup: null });

/** Le couple travaillé : l'élément d'échauffement s'il y en a un, sinon le couple libre. */
export function currentPair(state: LiveState | null): Pair | null {
  const item = state?.warmup?.items[state.warmup.index];
  if (item) return { trickId: item.trickId, stance: item.stance };
  return state?.pair ?? null;
}

/** Fin d'échauffement : on enchaîne sur `next` (le prochain « À bosser »), sinon on garde le couple en cours. */
export function endWarmupState(state: LiveState, next: Pair | null): LiveState {
  return { ...state, pair: next ?? currentPair(state), warmup: null };
}

/** Élément suivant ; après le dernier, l'échauffement se termine. */
export function advanceWarmup(state: LiveState, next: Pair | null): LiveState {
  const w = state.warmup;
  if (!w) return state;
  if (w.index + 1 >= w.items.length) return endWarmupState(state, next);
  return { ...state, warmup: { ...w, index: w.index + 1 } };
}

/** « Bosser ce couple » : on l'attaque tout de suite, l'échauffement s'arrête. */
export function workOnState(state: LiveState, pair: Pair): LiveState {
  return { ...state, pair, warmup: null };
}

/** Choisir un couple en session libre (sans effet pendant l'échauffement). */
export function selectState(state: LiveState, pair: Pair | null): LiveState {
  return state.warmup ? state : { ...state, pair };
}

/** Une session est active tant qu'elle n'a pas de date de fin. Seule définition de la règle. */
export const findActive = (sessions: Session[]): Session | null => sessions.find((s) => !s.endedAt) ?? null;

/* ── Vue ───────────────────────────────────────────────────────────────── */

export interface LiveView {
  session: Session;
  /** Couple travaillé (échauffement ou libre) et ses données. */
  pair: Pair | null;
  trick: Trick | undefined;
  valid: boolean;
  stats: PairView | null;
  /** Tentatives du couple dans cette session. */
  pairSession: { attempts: number; landed: number };
  /** Couple choisi en session libre. */
  freePair: Pair | null;
  warmup: (WarmupProgress & { item: WarmupItem }) | null;
  /** Tentatives de la session, chronologiques. */
  sessionAttempts: Attempt[];
  last: Attempt | null;
  /** Couples travaillés dans la session, du plus récent au plus ancien. */
  recent: Pair[];
  /** Raccourcis : « À bosser » puis couples récents, sans doublon ni trick archivé. */
  shortcuts: Pair[];
}

export function liveView(session: Session, state: LiveState | null, tricks: Trick[], attempts: Attempt[], focus: Focus[]): LiveView {
  const own = state?.sessionId === session.id ? state : null;
  const byId = trickMap(tricks);
  const pair = currentPair(own);
  const trick = pair ? byId.get(pair.trickId) : undefined;
  const valid = !!pair && !!trick && !trick.archived && trick.stances.includes(pair.stance);
  const stats = valid ? pairView(indexAttempts(attempts), pair!.trickId, pair!.stance) : null;
  const sessionAttempts = attempts.filter((a) => a.sessionId === session.id).sort((a, b) => a.timestamp - b.timestamp);
  const inPair = stats ? stats.attempts.filter((a) => a.sessionId === session.id) : [];

  const seen = new Set<string>();
  const recent: Pair[] = [];
  for (const a of [...sessionAttempts].reverse()) {
    const k = pairKey(a.trickId, a.stance);
    if (seen.has(k)) continue;
    seen.add(k);
    recent.push({ trickId: a.trickId, stance: a.stance });
  }
  const shortcutKeys = new Set<string>();
  const shortcuts: Pair[] = [];
  for (const p of [...focus, ...recent]) {
    const k = pairKey(p.trickId, p.stance);
    const t = byId.get(p.trickId);
    if (shortcutKeys.has(k) || !t || t.archived) continue;
    shortcutKeys.add(k);
    shortcuts.push({ trickId: p.trickId, stance: p.stance });
  }

  const w = own?.warmup;
  return {
    session,
    pair,
    trick,
    valid,
    stats,
    pairSession: { attempts: inPair.length, landed: inPair.filter((a) => a.landed).length },
    freePair: own?.pair ?? null,
    warmup: w && w.items[w.index] ? { ...w, item: w.items[w.index] } : null,
    sessionAttempts,
    last: sessionAttempts.at(-1) ?? null,
    recent,
    shortcuts,
  };
}

/* ── Intentions ────────────────────────────────────────────────────────── */

export function createLiveSession(db: TrickDB, store: DeviceStore) {
  const read = () => store.read<LiveState | null>(DEVICE_KEYS.live, null);
  const write = (s: LiveState | null) => store.write(DEVICE_KEYS.live, s);
  const active = async () => findActive(await db.sessions.toArray());
  /** État de la session active (vierge s'il appartient à une autre session). */
  const own = async (): Promise<LiveState | null> => {
    const s = await active();
    if (!s) return null;
    const st = read();
    return st?.sessionId === s.id ? st : blank(s.id);
  };
  const next = async () => nextFocus(await db.focus.toArray(), await db.tricks.toArray());
  // Horodatages strictement croissants : deux taps dans la même milliseconde gardent leur ordre (annuler retire le bon).
  let lastStamp = 0;
  const stamp = () => (lastStamp = Math.max(Date.now(), lastStamp + 1));

  /** Ouvre une session. Couple de départ : `pair`, sinon le prochain « À bosser ». */
  async function start(opts: { spotId?: string; warmup?: WarmupItem[]; pair?: Pair } = {}): Promise<string> {
    const id = newId();
    write({ sessionId: id, pair: opts.pair ?? (await next()), warmup: opts.warmup?.length ? { items: opts.warmup, index: 0 } : null });
    await db.sessions.add({ id, startedAt: Date.now(), spotId: opts.spotId });
    return id;
  }

  return {
    active,
    start,

    async select(pair: Pair | null) {
      const s = await own();
      if (s) write(selectState(s, pair));
    },

    async nextWarmup() {
      const s = await own();
      if (s) write(advanceWarmup(s, await next()));
    },

    async endWarmup() {
      const s = await own();
      if (s?.warmup) write(endWarmupState(s, await next()));
    },

    /** Bosser ce couple maintenant : dans la session en cours (échauffement interrompu), sinon dans une nouvelle. */
    async workOn(pair: Pair) {
      const s = await own();
      if (s) write(workOnState(s, pair));
      else await start({ pair });
    },

    /** Enregistre un essai sur le couple travaillé. Sans effet si aucun couple valide. */
    async record(landed: boolean): Promise<Attempt | null> {
      const s = await own();
      const pair = currentPair(s);
      if (!s || !pair) return null;
      const trick = await db.tricks.get(pair.trickId);
      if (!trick || trick.archived || !trick.stances.includes(pair.stance)) return null;
      const attempt: Attempt = { id: newId(), sessionId: s.sessionId, trickId: pair.trickId, stance: pair.stance, landed, timestamp: stamp() };
      await db.attempts.add(attempt);
      return attempt;
    },

    /**
     * Taps de l'écran verrouillé ou de la montre → tentatives de la session active, à l'heure du tap.
     * Idempotent : chaque tap donne la tentative « tap-<id> » (bulkPut), rejouer un tap ne double rien.
     * Entrées d'annulation de la montre (undoes) : supprime la tentative « tap-<undoes> ».
     * Taps d'une autre session (ou sans session active) ignorés. N'utilise pas `this` (passé en callback).
     */
    async recordTaps(queue: QueuedTap[]): Promise<Attempt[]> {
      const { taps, undone } = splitUndos(queue);
      if (undone.length) await db.attempts.bulkDelete(undone);
      const s = await active();
      const list = applyTaps(taps, s, currentPair(await own()), await db.tricks.toArray());
      if (list.length) await db.attempts.bulkPut(list);
      return list;
    },

    /** Annule le dernier essai de la session active. */
    async undo(): Promise<Attempt | null> {
      const s = await active();
      if (!s) return null;
      const list = await db.attempts.where('sessionId').equals(s.id).sortBy('timestamp');
      const last = list.at(-1);
      if (last) await db.attempts.delete(last.id);
      return last ?? null;
    },

    /** Termine la session active ; l'état en direct est effacé. */
    async finish(note?: string): Promise<string | null> {
      const s = await active();
      if (!s) return null;
      await db.sessions.update(s.id, { endedAt: Date.now(), note: note?.trim() || undefined });
      write(null);
      return s.id;
    },

    /** Supprime une session et ses tentatives (les clips restent, détachés). */
    async remove(sessionId: string) {
      await db.transaction('rw', [db.sessions, db.attempts, db.clips], async () => {
        await db.attempts.where('sessionId').equals(sessionId).delete();
        await db.clips.where('sessionId').equals(sessionId).modify({ sessionId: undefined });
        await db.sessions.delete(sessionId);
      });
      if (read()?.sessionId === sessionId) write(null);
    },

    /** Oublie l'état en direct (après un import). */
    reset() {
      write(null);
    },
  };
}

export type LiveSession = ReturnType<typeof createLiveSession>;

/** Instance de l'app. */
export const live = createLiveSession(appDb, appDevice);

/* ── React ─────────────────────────────────────────────────────────────── */

/** Session active : undefined pendant le chargement, null s'il n'y en a pas. */
export const useActiveSession = () => useLiveQuery(async () => findActive(await appDb.sessions.toArray()), []);

/** Vue de l'écran de session : undefined pendant le chargement, null sans session active. */
export function useLiveSession(): LiveView | null | undefined {
  const session = useActiveSession();
  const tricks = useTricks();
  const attempts = useAttempts();
  const focus = useFocus();
  const [state] = useDevice<LiveState | null>(DEVICE_KEYS.live, null);
  return useMemo(() => {
    if (session === undefined || !tricks || !attempts || !focus) return undefined;
    if (!session) return null;
    return liveView(session, state, tricks, attempts, focus);
  }, [session, tricks, attempts, focus, state]);
}

