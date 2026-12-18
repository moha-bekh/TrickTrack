/** Lectures réactives de la base (useLiveQuery) et dérivations mémorisées. Aucune écriture ici. */
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { db, META_KEYS, type BlackBelt } from './db';
import { spotStats, spotSummaries } from './spots';
import { allStats, beltProgress, indexAttempts, pairView, sessionReport } from './stats';
import type { Spot, Stance, Trick } from './types';

export const useTricks = () => useLiveQuery(() => db.tricks.toArray(), []);
export const useAttempts = () => useLiveQuery(() => db.attempts.toArray(), []);
export const useFocus = () => useLiveQuery(() => db.focus.orderBy('addedAt').toArray(), []);
export const useSessions = () => useLiveQuery(() => db.sessions.orderBy('startedAt').reverse().toArray(), []);

export function useStats() {
  const tricks = useTricks();
  const attempts = useAttempts();
  const stats = useMemo(() => (tricks && attempts ? allStats(tricks, attempts) : undefined), [tricks, attempts]);
  return { tricks, attempts, stats };
}

export function trickMap(tricks: Trick[] | undefined): Map<string, Trick> {
  return new Map((tricks ?? []).map((t) => [t.id, t]));
}

/** Tout ce qu'un écran affiche pour un couple trick × position. */
export function usePairView(trickId: string, stance: Stance) {
  const attempts = useAttempts();
  return useMemo(() => (attempts ? pairView(indexAttempts(attempts), trickId, stance) : undefined), [attempts, trickId, stance]);
}

/* ── Médailles ─────────────────────────────────────────────────────────── */

export const useBlackBelt = () =>
  useLiveQuery(async () => ((await db.meta.get(META_KEYS.blackBelt))?.value as BlackBelt | undefined) ?? { done: false }, []);

export function useBeltProgress() {
  const { tricks, stats } = useStats();
  const black = useBlackBelt();
  return useMemo(
    () => (tricks && stats && black ? beltProgress(tricks, stats, { noire: black.done }) : undefined),
    [tricks, stats, black],
  );
}

/** Bilan complet d'une session (totaux, progression par couple, médailles débloquées). */
export function useSessionReport(sessionId: string) {
  const tricks = useTricks();
  const attempts = useAttempts();
  const black = useBlackBelt();
  return useMemo(
    () => (tricks && attempts && black ? sessionReport(sessionId, tricks, attempts, { noire: black.done }) : undefined),
    [tricks, attempts, black, sessionId],
  );
}

/* ── Clips ─────────────────────────────────────────────────────────────── */

export const useClips = (trickId: string, stance: Stance) =>
  useLiveQuery(() => db.clips.where('[trickId+stance]').equals([trickId, stance]).reverse().sortBy('createdAt'), [trickId, stance]);

export const useClipCount = () => useLiveQuery(() => db.clips.count(), []);

export const useSpots = () => useLiveQuery(() => db.spots.toArray(), []);

/** Spots du plus récemment pratiqué au plus ancien, avec leur nombre de sessions. */
export function useSpotSummaries() {
  const spots = useSpots();
  const sessions = useSessions();
  return useMemo(() => (spots && sessions ? spotSummaries(spots, sessions) : undefined), [spots, sessions]);
}

export function useSpotStats(spotId: string) {
  const sessions = useSessions();
  const attempts = useAttempts();
  return useMemo(() => (sessions && attempts ? spotStats(spotId, sessions, attempts) : undefined), [spotId, sessions, attempts]);
}

export const spotMap = (spots: Spot[] | undefined) => new Map((spots ?? []).map((s) => [s.id, s]));
