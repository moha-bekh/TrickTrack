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
import { trickMap, useAttempts, useFocus, useLands, useTricks } from './hooks';
import { indexAttempts, leastLanded, pairKey, pairStats, pairView, type PairView, type WarmupItem } from './stats';
import type { Status } from './rules';
import { samePair, type Attempt, type Focus, type Land, type Pair, type Session, type Trick } from './types';
import { applyTaps, tapAttemptId } from './liveTaps';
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
  /**
   * Exam en cours sur le couple travaillé : chaque essai compte posé/raté et fait le score.
   * Sinon (par défaut) mode libre : on ne note que les posés, sans toucher au score.
   */
  exam?: boolean;
  /** Couples ajoutés à la sélection sur place (en plus de « À bosser »). */
  picks?: Pair[];
  /** Couples retirés de la sélection pour cette séance (« À bosser » reste intact). */
  hidden?: Pair[];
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

/** Ajoute un couple à la sélection du mode libre (sans doublon) et le prend comme couple travaillé. */
export function addPickState(state: LiveState, pair: Pair): LiveState {
  const picks = state.picks ?? [];
  const has = picks.some((p) => samePair(p, pair));
  return { ...selectState(state, pair), picks: has ? picks : [...picks, pair], hidden: (state.hidden ?? []).filter((p) => !samePair(p, pair)) };
}

/** Retire un couple de la sélection de la séance. Ses posés restent enregistrés. */
export function removePickState(state: LiveState, pair: Pair): LiveState {
  const hidden = state.hidden ?? [];
  return {
    ...state,
    pair: samePair(state.pair, pair) ? null : state.pair,
    picks: (state.picks ?? []).filter((p) => !samePair(p, pair)),
    hidden: hidden.some((p) => samePair(p, pair)) ? hidden : [...hidden, pair],
  };
}

/** Passe l'exam sur `pair` (ou le couple en cours), ou revient au mode libre. L'échauffement s'arrête pour un exam. */
export function examState(state: LiveState, on: boolean, pair?: Pair): LiveState {
  if (!on) return { ...state, exam: false };
  const target = pair ?? currentPair(state);
  return { ...state, pair: target, warmup: pair ? null : state.warmup, exam: true };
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
  /** Couples travaillés dans la session (essais et posés libres), du plus récent au plus ancien. */
  recent: Pair[];
  /** Exam en cours sur le couple travaillé (sinon mode libre). */
  exam: boolean;
  /** Posés libres de la session, chronologiques. */
  sessionLands: Land[];
  /** Dernière action de la session (essai ou posé libre), pour « Annuler ». */
  lastAction: { trickId: string; stance: Pair['stance']; kind: 'land' | 'landed' | 'missed' } | null;
  /** Sélection du mode libre, des moins posés aux plus posés (ordre figé au début de la session). */
  selection: SelectionRow[];
  /** Raccourcis : « À bosser » puis couples récents, sans doublon ni trick archivé. */
  shortcuts: Pair[];
}

export interface SelectionRow extends Pair {
  trick: Trick;
  /** Posés libres de ce couple dans la session. */
  session: number;
  /** Fois posé au total (libre + exam), session comprise. */
  landed: number;
  status: Status;
  /** Le moins posé de la sélection (avant la session) : celui à relancer. */
  least: boolean;
}

export function liveView(
  session: Session,
  state: LiveState | null,
  tricks: Trick[],
  attempts: Attempt[],
  focus: Focus[],
  lands: Land[] = [],
): LiveView {
  const own = state?.sessionId === session.id ? state : null;
  const byId = trickMap(tricks);
  const pair = currentPair(own);
  const trick = pair ? byId.get(pair.trickId) : undefined;
  const valid = !!pair && !!trick && !trick.archived && trick.stances.includes(pair.stance);
  const idx = indexAttempts(attempts);
  const landIdx = indexAttempts(lands);
  const stats = valid ? pairView(idx, pair!.trickId, pair!.stance, landIdx) : null;
  const sessionAttempts = attempts.filter((a) => a.sessionId === session.id).sort((a, b) => a.timestamp - b.timestamp);
  const sessionLands = lands.filter((a) => a.sessionId === session.id).sort((a, b) => a.timestamp - b.timestamp);
  const inPair = stats ? stats.attempts.filter((a) => a.sessionId === session.id) : [];
  const usable = (p: Pair) => {
    const t = byId.get(p.trickId);
    return !!t && !t.archived && t.stances.includes(p.stance);
  };

  const events = [...sessionAttempts, ...sessionLands].sort((a, b) => a.timestamp - b.timestamp);
  const seen = new Set<string>();
  const recent: Pair[] = [];
  for (const a of [...events].reverse()) {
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

  // Sélection : « À bosser », couples ajoutés sur place, puis ceux travaillés dans la session.
  const selKeys = new Set<string>();
  const base: Pair[] = [];
  const hidden = new Set((own?.hidden ?? []).map((p) => pairKey(p.trickId, p.stance)));
  for (const p of [...focus, ...(own?.picks ?? []), ...[...recent].reverse()]) {
    const k = pairKey(p.trickId, p.stance);
    if (selKeys.has(k) || hidden.has(k) || !usable(p)) continue;
    selKeys.add(k);
    base.push({ trickId: p.trickId, stance: p.stance });
  }
  const ordered = leastLanded(base, attempts, lands, session.id);
  const minBefore = ordered[0]?.landed;
  const selection: SelectionRow[] = ordered.map((p) => {
    const k = pairKey(p.trickId, p.stance);
    const st = pairStats(p.trickId, p.stance, idx.get(k) ?? [], landIdx.get(k) ?? []);
    return {
      trickId: p.trickId,
      stance: p.stance,
      trick: byId.get(p.trickId)!,
      session: (landIdx.get(k) ?? []).filter((l) => l.sessionId === session.id).length,
      landed: st.landedTotal,
      status: st.status,
      least: ordered.length > 1 && p.landed === minBefore && ordered[1].landed > minBefore,
    };
  });
  const lastEvent = events.at(-1);
  const lastAction: LiveView['lastAction'] = lastEvent
    ? {
        trickId: lastEvent.trickId,
        stance: lastEvent.stance,
        kind: 'landed' in lastEvent ? (lastEvent.landed ? 'landed' : 'missed') : 'land',
      }
    : null;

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
    exam: !!own?.exam,
    sessionLands,
    lastAction,
    selection,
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
    write({
      sessionId: id,
      pair: opts.pair ?? (await next()),
      warmup: opts.warmup?.length ? { items: opts.warmup, index: 0 } : null,
      // Couple demandé (« Bosser ce trick ») : il entre dans la sélection du mode libre.
      picks: opts.pair ? [opts.pair] : [],
    });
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

    /** Ajoute un couple à la sélection du mode libre. */
    async addPick(pair: Pair) {
      const s = await own();
      if (s) write(addPickState(s, pair));
    },

    /** Retire un couple de la sélection de la séance. */
    async removePick(pair: Pair) {
      const s = await own();
      if (s) write(removePickState(s, pair));
    },

    /** Passer l'exam sur un couple (ou le couple en cours), ou revenir au mode libre. */
    async setExam(on: boolean, pair?: Pair) {
      const s = await own();
      if (s) write(examState(s, on, pair));
    },

    /**
     * Mode libre : note un posé sur `pair` (ou le couple travaillé), qui devient le couple en cours.
     * Ne compte ni raté ni score. Sans effet si le couple n'est pas valide.
     */
    async land(pair?: Pair): Promise<Land | null> {
      const s = await own();
      const target = pair ?? currentPair(s);
      if (!s || !target) return null;
      const trick = await db.tricks.get(target.trickId);
      if (!trick || trick.archived || !trick.stances.includes(target.stance)) return null;
      if (pair && !s.warmup) write(selectState(s, pair));
      const land: Land = { id: newId(), sessionId: s.sessionId, trickId: target.trickId, stance: target.stance, timestamp: stamp() };
      await db.lands.add(land);
      return land;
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
      if (s) write(addPickState(workOnState(s, pair), pair));
      else await start({ pair });
    },

    /** Enregistre un essai d'exam sur le couple travaillé. Sans effet si aucun couple valide. */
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
     * Taps de l'écran verrouillé ou de la montre → tentatives de leur session, à l'heure du tap.
     * Un tap peut arriver après la fin de la session (montre hors de portée) : il y compte quand même.
     * Idempotent : chaque tap donne la tentative « tap-<id> » (bulkPut), rejouer un tap ne double rien.
     * Mode libre : un « posé » devient un posé libre, un « raté » est ignoré. Le mode est celui du tap ; s'il manque
     * (ancienne version), celui de la session en cours, et libre pour une session terminée (le score ne bouge pas).
     * Entrées d'annulation de la montre (undoes) : supprime la tentative « tap-<undoes> ».
     * Taps d'une session supprimée ignorés. N'utilise pas `this` (passé en callback).
     */
    async recordTaps(queue: QueuedTap[]): Promise<(Attempt | Land)[]> {
      const { taps, undone } = splitUndos(queue);
      const current = await active();
      const state = await own();
      const tricks = await db.tricks.toArray();
      const modes = new Map(taps.map((tap) => [tapAttemptId(tap), tap.free]));
      const attempts: Attempt[] = [];
      const lands: Land[] = [];
      for (const session of await db.sessions.bulkGet([...new Set(taps.map((tap) => tap.sessionId))])) {
        if (!session) continue;
        const running = session.id === current?.id;
        for (const attempt of applyTaps(taps, session, running ? currentPair(state) : null, tricks)) {
          const free = modes.get(attempt.id) ?? !(running && state?.exam);
          const { landed, ...land } = attempt;
          if (!free) attempts.push(attempt);
          else if (landed) lands.push(land);
        }
      }
      await db.transaction('rw', db.attempts, db.lands, async () => {
        await Promise.all([db.attempts.bulkDelete(undone), db.lands.bulkDelete(undone)]);
        await db.attempts.bulkPut(attempts);
        await db.lands.bulkPut(lands);
      });
      return [...attempts, ...lands];
    },

    /** Annule la dernière action de la session active : essai d'exam ou posé libre, le plus récent des deux. */
    async undo(): Promise<Attempt | Land | null> {
      const s = await active();
      if (!s) return null;
      const lastAttempt = (await db.attempts.where('sessionId').equals(s.id).sortBy('timestamp')).at(-1);
      const lastLand = (await db.lands.where('sessionId').equals(s.id).sortBy('timestamp')).at(-1);
      if (lastLand && (!lastAttempt || lastLand.timestamp > lastAttempt.timestamp)) {
        await db.lands.delete(lastLand.id);
        return lastLand;
      }
      if (lastAttempt) await db.attempts.delete(lastAttempt.id);
      return lastAttempt ?? null;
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
      await db.transaction('rw', [db.sessions, db.attempts, db.lands, db.clips], async () => {
        await db.attempts.where('sessionId').equals(sessionId).delete();
        await db.lands.where('sessionId').equals(sessionId).delete();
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
  const lands = useLands();
  const [state] = useDevice<LiveState | null>(DEVICE_KEYS.live, null);
  return useMemo(() => {
    if (session === undefined || !tricks || !attempts || !focus || !lands) return undefined;
    if (!session) return null;
    return liveView(session, state, tricks, attempts, focus, lands);
  }, [session, tricks, attempts, focus, lands, state]);
}

