/** Lectures réactives de la base (useLiveQuery) et dérivations mémorisées. Aucune écriture ici. */
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { safetySummary } from './backup';
import { db, META_KEYS, type BlackBelt } from './db';
import { certifiedPairs } from './certify';
import { spotStats, spotSummaries } from './spots';
import { plateaus, type Plateau } from './plateau';
import { allStats, beltProgress, indexAttempts, pairKey, pairView, sessionReport } from './stats';
import type { Spot, SpotPhoto, Stance, Trick } from './types';

export const useTricks = () => useLiveQuery(() => db.tricks.toArray(), []);
export const useAttempts = () => useLiveQuery(() => db.attempts.toArray(), []);
/** Posés du mode libre. */
export const useLands = () => useLiveQuery(() => db.lands.toArray(), []);
export const useReviews = () => useLiveQuery(() => db.reviews.toArray(), []);
export const useFocus = () => useLiveQuery(() => db.focus.orderBy('addedAt').toArray(), []);
export const useSessions = () => useLiveQuery(() => db.sessions.orderBy('startedAt').reverse().toArray(), []);

export function useStats() {
  const tricks = useTricks();
  const attempts = useAttempts();
  const lands = useLands();
  const stats = useMemo(() => (tricks && attempts && lands ? allStats(tricks, attempts, lands) : undefined), [tricks, attempts, lands]);
  return { tricks, attempts, lands, stats };
}

export function trickMap(tricks: Trick[] | undefined): Map<string, Trick> {
  return new Map((tricks ?? []).map((t) => [t.id, t]));
}

/** Tout ce qu'un écran affiche pour un couple trick × position. */
export function usePairView(trickId: string, stance: Stance) {
  const attempts = useAttempts();
  const lands = useLands();
  return useMemo(
    () => (attempts && lands ? pairView(indexAttempts(attempts), trickId, stance, indexAttempts(lands)) : undefined),
    [attempts, lands, trickId, stance],
  );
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
/** Couples certifiés (un clip filmé avec l'app). */
export const useCertified = () => useLiveQuery(async () => certifiedPairs(await db.clips.toArray()), []);

export const useSpots = () => useLiveQuery(() => db.spots.toArray(), []);
/** Photos d'un spot, la plus récente d'abord. */
export const useSpotPhotos = (spotId: string) =>
  useLiveQuery(async () => (await db.spotPhotos.where('spotId').equals(spotId).sortBy('createdAt')).reverse(), [spotId]);
/** Photo de couverture de chaque spot (la plus récente). */
export const useSpotCovers = () =>
  useLiveQuery(async () => {
    const covers = new Map<string, SpotPhoto>();
    await db.spotPhotos.orderBy('createdAt').each((p) => void covers.set(p.spotId, p));
    return covers;
  }, []);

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

/* ── Plateaux ── */

/** Clés des couples qui ont au moins un clip (lit l'index, pas les vidéos). */
export const useClipKeys = () =>
  useLiveQuery(async () => {
    const keys = await db.clips.orderBy('[trickId+stance]').uniqueKeys();
    return new Set(keys.map((k) => pairKey(...(k as unknown as [string, Stance]))));
  }, []);

/** Tous les plateaux en cours, du plus récemment travaillé au plus ancien. */
export function usePlateaus(): Plateau[] | undefined {
  const tricks = useTricks();
  const attempts = useAttempts();
  const sessions = useSessions();
  const clipKeys = useClipKeys();
  return useMemo(
    () => (tricks && attempts && sessions && clipKeys ? plateaus(tricks, attempts, sessions, clipKeys) : undefined),
    [tricks, attempts, sessions, clipKeys],
  );
}

/** Le plateau d'un couple, ou null s'il ne stagne pas (undefined pendant le chargement). */
export function usePlateau(trickId: string, stance: Stance): Plateau | null | undefined {
  const list = usePlateaus();
  return list && (list.find((p) => p.trickId === trickId && p.stance === stance) ?? null);
}

/** Résumé de la copie faite avant le dernier import (null s'il n'y en a pas). */
export const useSafetyCopy = () => useLiveQuery(() => safetySummary(db), []);
