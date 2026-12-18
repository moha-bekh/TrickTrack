/** Lecture réactive du bilan d'un mois (aucune écriture). */
import { useMemo } from 'react';
import { useAttempts, useBlackBelt, useSessions, useSpots, useTricks } from './hooks';
import { homeRecapMonth, monthRecap, recapMonths, type Month } from './recap';

export function useMonthRecap(month: Month | null) {
  const tricks = useTricks();
  const attempts = useAttempts();
  const sessions = useSessions();
  const spots = useSpots();
  const black = useBlackBelt();
  const year = month?.year;
  const m = month?.month;
  return useMemo(
    () =>
      tricks && attempts && sessions && spots && black && year !== undefined && m !== undefined
        ? monthRecap({ year, month: m }, { tricks, attempts, sessions, spots, manualDone: { noire: black.done } })
        : undefined,
    [tricks, attempts, sessions, spots, black, year, m],
  );
}

/** Mois proposés dans l'écran Bilan (le mois en cours, puis les mois passés avec des sessions). */
export function useRecapMonths() {
  const sessions = useSessions();
  return useMemo(() => (sessions ? recapMonths(sessions, new Date()) : undefined), [sessions]);
}

/** Mois à annoncer sur l'accueil (le précédent, pendant les premiers jours du mois), ou null. */
export function useHomeRecapMonth() {
  const sessions = useSessions();
  return useMemo(() => (sessions ? homeRecapMonth(sessions, new Date()) : undefined), [sessions]);
}
