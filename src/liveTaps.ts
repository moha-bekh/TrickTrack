/**
 * Taps venus de l'écran verrouillé (Live Activity) ou de la montre : logique pure, sans base ni natif.
 *
 * - Un tap est posé par le natif dans une file de l'App Group (format : ios/App/Shared/LiveSessionShared.swift).
 * - applyTaps les transforme en tentatives de leur session, même terminée (montre restée loin du téléphone). Chaque tap donne la tentative « tap-<id> » :
 *   rejouer un tap (plantage entre l'écriture et l'acquittement) écrase la même tentative au lieu d'en créer une
 *   seconde. À écrire avec db.attempts.bulkPut.
 * - activityState construit l'état affiché par l'activité à partir de la vue de session.
 */
import { formatScore } from './stats';
import { STANCES, STANCE_SHORT, type Attempt, type Pair, type Session, type Stance, type Trick } from './types';
import type { LiveView } from './session';

export interface LiveTap {
  id: string;
  sessionId: string;
  landed: boolean;
  /** Moment du tap, en millisecondes. La tentative garde cet horodatage. */
  timestamp: number;
  /** Couple affiché au moment du tap ; absent : le couple en cours de la session. */
  trickId?: string;
  stance?: string;
  source?: 'lock' | 'watch' | string;
  /** Mode au moment du tap : libre (true) ou exam (false). Absent sur les taps d'une ancienne version. */
  free?: boolean;
}

/** État affiché par l'activité (ContentState côté Swift). */
export interface LiveActivityState {
  /** « Kickflip R ». */
  trick: string;
  trickId?: string;
  stance?: Stance;
  sessionAttempts: number;
  sessionLanded: number;
  pairAttempts: number;
  pairLanded: number;
  /** « 7/10 » ou « – ». En mode libre : « ×12 » (fois posé au total). */
  score: string;
  /** Mode libre : pas de bouton « Raté », seuls les posés comptent. */
  free: boolean;
}

export const tapAttemptId = (tap: Pick<LiveTap, 'id'>) => `tap-${tap.id}`;

const isStance = (s: string | undefined): s is Stance => !!s && (STANCES as string[]).includes(s);

/**
 * Tentatives à enregistrer pour ces taps.
 * - Seuls les taps de `session` comptent (taps d'une autre session ignorés).
 * - Couple : celui du tap, sinon `currentPair` ; sans couple, le tap est ignoré. Session terminée : passer null.
 * - Avec `tricks`, un couple invalide (trick inconnu, archivé, position non proposée) est ignoré.
 * - Horodatage du tap, jamais avant le début de la session ; ordre chronologique, horodatages strictement croissants.
 * - Un même id n'est compté qu'une fois.
 */
export function applyTaps(taps: LiveTap[], session: Session | null, currentPair: Pair | null, tricks?: Trick[]): Attempt[] {
  if (!session) return [];
  const byId = tricks ? new Map(tricks.map((t) => [t.id, t])) : null;
  const seen = new Set<string>();
  const out: Attempt[] = [];
  for (const tap of [...taps].sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id))) {
    if (tap.sessionId !== session.id || seen.has(tap.id)) continue;
    seen.add(tap.id);
    const pair: Pair | null = tap.trickId && isStance(tap.stance) ? { trickId: tap.trickId, stance: tap.stance } : currentPair;
    if (!pair) continue;
    if (byId) {
      const trick = byId.get(pair.trickId);
      if (!trick || trick.archived || !trick.stances.includes(pair.stance)) continue;
    }
    const prev = out.at(-1)?.timestamp ?? -Infinity;
    const timestamp = Math.max(Math.round(tap.timestamp), session.startedAt, prev + 1);
    out.push({ id: tapAttemptId(tap), sessionId: session.id, trickId: pair.trickId, stance: pair.stance, landed: tap.landed, timestamp });
  }
  return out;
}

/** État de l'activité pour la vue de session ; `noTrick` s'affiche quand aucun couple valide n'est choisi. */
export function activityState(view: LiveView, noTrick: string): LiveActivityState {
  const landed = view.sessionAttempts.filter((a) => a.landed).length;
  const base = { sessionAttempts: view.sessionAttempts.length, sessionLanded: landed, free: !view.exam };
  if (!view.valid || !view.pair || !view.trick) {
    return { ...base, trick: noTrick, pairAttempts: 0, pairLanded: 0, score: '–' };
  }
  if (!view.exam) {
    // Mode libre : pas de raté ni de score, on affiche les posés de la séance et le total.
    const n = view.sessionLands.filter((l) => l.trickId === view.pair!.trickId && l.stance === view.pair!.stance).length;
    return {
      ...base,
      trick: `${view.trick.name} ${STANCE_SHORT[view.pair.stance]}`,
      trickId: view.pair.trickId,
      stance: view.pair.stance,
      sessionAttempts: view.sessionLands.length,
      sessionLanded: view.sessionLands.length,
      pairAttempts: n,
      pairLanded: n,
      score: `×${view.stats?.landedTotal ?? n}`,
    };
  }
  const score = view.stats?.score ?? null;
  return {
    ...base,
    trick: `${view.trick.name} ${STANCE_SHORT[view.pair.stance]}`,
    trickId: view.pair.trickId,
    stance: view.pair.stance,
    pairAttempts: view.pairSession.attempts,
    pairLanded: view.pairSession.landed,
    score: score === null ? '–' : `${formatScore(score)}/10`,
  };
}
