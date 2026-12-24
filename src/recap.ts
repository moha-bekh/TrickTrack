/**
 * Bilan du mois. Tout se déduit des sessions et des essais, comme le reste de l'app : rien n'est
 * stocké. On compare l'état juste avant le 1er du mois à l'état à la fin du mois (ou maintenant, pour
 * le mois en cours) pour trouver les couples gagnés et les médailles débloquées.
 */
import { RECAP_HOME_DAYS, type Status } from './rules';
import { allStats, beltProgress, computeStatus, indexAttempts, unlockedBelts } from './stats';
import { weekStreak } from './streak';
import type { Attempt, Belt, Session, Spot, Stance, Trick } from './types';

export { RECAP_HOME_DAYS };

/** Un mois : année complète, mois de 0 (janvier) à 11 (décembre), comme Date.getMonth. */
export interface Month {
  year: number;
  month: number;
}

export const monthOf = (d: Date | number): Month => {
  const x = new Date(d);
  return { year: x.getFullYear(), month: x.getMonth() };
};
export const monthStart = (m: Month) => new Date(m.year, m.month, 1).getTime();
/** Premier instant du mois suivant (borne exclue). */
export const monthEnd = (m: Month) => new Date(m.year, m.month + 1, 1).getTime();
export const sameMonth = (a: Month, b: Month) => a.year === b.year && a.month === b.month;
export const prevMonth = (m: Month): Month => monthOf(new Date(m.year, m.month - 1, 1));
export const nextMonth = (m: Month): Month => monthOf(new Date(m.year, m.month + 1, 1));
/** Clé stable « 2026-12 » (route, clé React). */
export const monthKey = (m: Month) => `${m.year}-${String(m.month + 1).padStart(2, '0')}`;
export function parseMonthKey(key: string): Month | null {
  const r = /^(\d{4})-(\d{2})$/.exec(key);
  if (!r) return null;
  const month = Number(r[2]) - 1;
  return month >= 0 && month <= 11 ? { year: Number(r[1]), month } : null;
}

/** Nom du mois localisé, avec majuscule : « Décembre 2026 », « December 2026 ». */
export function monthLabel(m: Month, loc: string): string {
  const s = new Date(m.year, m.month, 1).toLocaleDateString(loc, { month: 'long', year: 'numeric' });
  return s.charAt(0).toLocaleUpperCase(loc) + s.slice(1);
}

/** Mois proposés : le mois en cours, puis chaque mois passé qui a au moins une session, du plus récent au plus ancien. */
export function recapMonths(sessions: Pick<Session, 'startedAt'>[], now: Date): Month[] {
  const current = monthOf(now);
  const keys = new Set([monthKey(current)]);
  const out = [current];
  for (const s of [...sessions].sort((a, b) => b.startedAt - a.startedAt)) {
    if (s.startedAt >= monthEnd(current)) continue;
    const m = monthOf(s.startedAt);
    const k = monthKey(m);
    if (!keys.has(k)) {
      keys.add(k);
      out.push(m);
    }
  }
  return out;
}

/** Mois dont le bilan est à annoncer sur l'accueil : le précédent, pendant les premiers jours, s'il a eu des sessions. */
export function homeRecapMonth(sessions: Pick<Session, 'startedAt'>[], now: Date): Month | null {
  if (now.getDate() > RECAP_HOME_DAYS) return null;
  const m = prevMonth(monthOf(now));
  const from = monthStart(m);
  const to = monthEnd(m);
  return sessions.some((s) => s.startedAt >= from && s.startedAt < to) ? m : null;
}

const RANK: Record<Status, number> = { never: 0, unlocked: 1, progress: 2, solid: 3, acquired: 4 };

export interface RecapPair {
  trickId: string;
  stance: Stance;
  from: Status;
  to: Status;
}

export interface RecapSpot {
  spot: Spot;
  sessions: number;
  /** Réussite à ce spot pendant le mois, en %. */
  rate: number;
}

export interface MonthRecap {
  month: Month;
  sessions: number;
  attempts: number;
  landed: number;
  /** Pourcentage 0-100 (0 sans essai). */
  landedRate: number;
  /** Couples passés à solide ou acquis pendant le mois, acquis d'abord. */
  pairsGained: RecapPair[];
  /** Couples tentés pour la première fois pendant le mois. */
  newPairsTried: number;
  /** Série en semaines à la fin du mois (ou maintenant pour le mois en cours). */
  streakWeeks: number;
  /** Médailles absentes au début du mois et présentes à la fin. */
  medalsUnlocked: Belt[];
  /** Spot le plus fréquenté du mois (à égalité : la meilleure réussite). */
  bestSpot: RecapSpot | null;
}

export interface RecapInput {
  tricks: Trick[];
  attempts: Attempt[];
  sessions: Session[];
  spots: Spot[];
  /** Médailles cochées à la main (ex. Légende) : sans date, elles comptent avant comme après. */
  manualDone?: Partial<Record<Belt, boolean>>;
  /** Pour le mois en cours, l'état « fin » est pris à cet instant. */
  now?: Date;
}

export function monthRecap(month: Month, input: RecapInput): MonthRecap {
  const { tricks, attempts, sessions, spots, manualDone = {}, now = new Date() } = input;
  const from = monthStart(month);
  const to = Math.min(monthEnd(month), Math.max(from, now.getTime() + 1));
  const inMonth = (t: number) => t >= from && t < monthEnd(month);

  const monthSessions = sessions.filter((s) => inMonth(s.startedAt));
  // Un essai appartient au mois de sa session (une session du 31 qui finit après minuit reste dans son mois).
  const sessionStart = new Map(sessions.map((s) => [s.id, s.startedAt]));
  const when = (a: Attempt) => sessionStart.get(a.sessionId) ?? a.timestamp;
  const before = attempts.filter((a) => when(a) < from);
  const monthAttempts = attempts.filter((a) => inMonth(when(a)));
  const upToEnd = [...before, ...monthAttempts];
  const landed = monthAttempts.filter((a) => a.landed).length;

  // Couples gagnés et nouveaux couples.
  const idxBefore = indexAttempts(before);
  const idxAfter = indexAttempts(upToEnd);
  const order = new Map(tricks.map((t, i) => [t.id, i]));
  const pairsGained: RecapPair[] = [];
  let newPairsTried = 0;
  for (const [key, list] of idxAfter) {
    const prev = idxBefore.get(key) ?? [];
    if (list.length === prev.length) continue; // pas travaillé ce mois-ci
    if (prev.length === 0) newPairsTried++;
    const { trickId, stance } = list[0];
    if (!order.has(trickId)) continue;
    const fromStatus = computeStatus(prev);
    const toStatus = computeStatus(list);
    if (RANK[toStatus] >= RANK.solid && RANK[toStatus] > RANK[fromStatus]) {
      pairsGained.push({ trickId, stance, from: fromStatus, to: toStatus });
    }
  }
  pairsGained.sort((a, b) => RANK[b.to] - RANK[a.to] || order.get(a.trickId)! - order.get(b.trickId)!);

  // Médailles.
  const beltsBefore = new Set(unlockedBelts(beltProgress(tricks, allStats(tricks, before), manualDone)));
  const medalsUnlocked = unlockedBelts(beltProgress(tricks, allStats(tricks, upToEnd), manualDone)).filter((b) => !beltsBefore.has(b));

  // Série à la fin du mois.
  const streakAt = new Date(to - 1);
  const streakWeeks = weekStreak(sessions.filter((s) => s.startedAt < to), streakAt).weeks;

  // Meilleur spot.
  const spotById = new Map(spots.map((s) => [s.id, s]));
  const bySpot = new Map<string, { sessions: number; attempts: number; landed: number }>();
  for (const s of monthSessions) {
    if (!s.spotId || !spotById.has(s.spotId)) continue;
    const e = bySpot.get(s.spotId) ?? { sessions: 0, attempts: 0, landed: 0 };
    e.sessions++;
    bySpot.set(s.spotId, e);
  }
  const spotOfSession = new Map(monthSessions.map((s) => [s.id, s.spotId]));
  for (const a of monthAttempts) {
    const spotId = spotOfSession.get(a.sessionId);
    const e = spotId ? bySpot.get(spotId) : undefined;
    if (!e) continue;
    e.attempts++;
    if (a.landed) e.landed++;
  }
  let bestSpot: RecapSpot | null = null;
  for (const [id, e] of bySpot) {
    const rate = e.attempts ? Math.round((e.landed / e.attempts) * 100) : 0;
    if (!bestSpot || e.sessions > bestSpot.sessions || (e.sessions === bestSpot.sessions && rate > bestSpot.rate)) {
      bestSpot = { spot: spotById.get(id)!, sessions: e.sessions, rate };
    }
  }

  return {
    month,
    sessions: monthSessions.length,
    attempts: monthAttempts.length,
    landed,
    landedRate: monthAttempts.length ? Math.round((landed / monthAttempts.length) * 100) : 0,
    pairsGained,
    newPairsTried,
    streakWeeks,
    medalsUnlocked,
    bestSpot,
  };
}
