/**
 * Plateaux : couples où le score ne bouge plus. Tout se déduit des tentatives (rien n'est stocké).
 *
 * Un couple stagne quand ses PLATEAU_SESSIONS dernières sessions travaillées (≥ MIN_ATTEMPTS_PER_SESSION
 * essais sur ce couple) se terminent sans que le score actuel dépasse de plus de PLATEAU_TOLERANCE
 * aucun des scores de fin de ces sessions (aucun progrès net depuis le début du plateau), et qu'il
 * n'est pas encore solide. Chaque plateau vient avec des pistes (données, pas du texte) :
 * - easier : un couple plus simple de la même famille, pas encore solide ;
 * - spot : un spot où ce couple passe nettement mieux ;
 * - film : aucun clip de ce couple pour l'instant.
 */
import { MIN_ATTEMPTS_PER_SESSION, PLATEAU_SESSIONS, PLATEAU_SPOT_GAP, PLATEAU_TOLERANCE, SOLID_THRESHOLD, SPOT_MIN_ATTEMPTS, STANCE_PROGRESSION, type Status } from './rules';
import { allStats, computeScore, groupBySession, indexAttempts, pairKey, type PairKey, type PairStats } from './stats';
import type { Attempt, Session, Stance, Trick } from './types';
import { mainStance, PREREQUISITES } from './path';

export { PLATEAU_SESSIONS, PLATEAU_SPOT_GAP, PLATEAU_TOLERANCE } from './rules';

export type PlateauTip =
  | { kind: 'easier'; trickId: string; stance: Stance; status: Status; score: number | null }
  | { kind: 'spot'; spotId: string; rate: number; elsewhere: number }
  | { kind: 'film' };

export interface Plateau {
  trickId: string;
  stance: Stance;
  /** Sessions travaillées d'affilée sans progrès (≥ PLATEAU_SESSIONS). */
  sessions: number;
  /** Plus bas et plus haut score de fin de session sur le plateau. */
  min: number;
  max: number;
  /** Score actuel. */
  score: number;
  lastAt: number;
  tips: PlateauTip[];
}

/** Scores de fin de chaque session travaillée d'un couple (même calcul que computeStatus). */
export function workedEndScores(pairAttempts: Attempt[]): number[] {
  const sorted = [...pairAttempts].sort((a, b) => a.timestamp - b.timestamp);
  const out: number[] = [];
  let seen = 0;
  for (const s of groupBySession(sorted)) {
    seen += s.attempts.length;
    if (s.attempts.length >= MIN_ATTEMPTS_PER_SESSION) out.push(computeScore(sorted.slice(0, seen)) ?? 0);
  }
  return out;
}

/**
 * Longueur du plateau en fin de série : nombre de dernières sessions travaillées dont le score de fin
 * n'est pas dépassé de plus de `tolerance` par le score actuel. 0 si moins de `minSessions`.
 */
export function plateauLength(
  endScores: number[],
  current: number,
  minSessions = PLATEAU_SESSIONS,
  tolerance = PLATEAU_TOLERANCE,
): number {
  let k = 0;
  for (let i = endScores.length - 1; i >= 0; i--) {
    if (current - endScores[i] > tolerance + 1e-9) break;
    k++;
  }
  return k >= minSessions ? k : 0;
}

const notSolid = (s: PairStats | undefined) => !s || s.status === 'never' || s.status === 'unlocked' || s.status === 'progress';

/**
 * Couple plus simple de la même famille, pas encore solide :
 * d'abord le même trick dans une position plus simple, puis un prérequis du parcours pas encore atteint,
 * sinon un trick de la même catégorie
 * de niveau inférieur (le plus proche), dans la même position si possible.
 */
export function easierPair(
  trick: Trick,
  stance: Stance,
  tricks: Trick[],
  stats: Map<PairKey, PairStats>,
): { trickId: string; stance: Stance } | null {
  const order = STANCE_PROGRESSION.filter((s) => trick.stances.includes(s));
  const idx = order.indexOf(stance);
  for (let i = idx - 1; i >= 0; i--) {
    if (notSolid(stats.get(pairKey(trick.id, order[i])))) return { trickId: trick.id, stance: order[i] };
  }
  // Ensuite un vrai prérequis du parcours (« ollie solide → kickflip ») pas encore au niveau exigé.
  const rank: Record<string, number> = { never: 0, unlocked: 1, progress: 2, solid: 3, acquired: 4 };
  for (const pre of PREREQUISITES[trick.id] ?? []) {
    const t = tricks.find((x) => x.id === pre.trickId && !x.archived);
    if (!t) continue;
    const s = pre.stance && t.stances.includes(pre.stance) ? pre.stance : mainStance(t);
    const st = stats.get(pairKey(t.id, s));
    if (rank[st?.status ?? 'never'] < rank[pre.min]) return { trickId: t.id, stance: s };
  }
  const candidates = tricks
    .filter((t) => !t.archived && t.id !== trick.id && t.category === trick.category && t.level < trick.level)
    .map((t) => {
      const s = t.stances.includes(stance) ? stance : STANCE_PROGRESSION.find((p) => t.stances.includes(p));
      return s ? { t, s, st: stats.get(pairKey(t.id, s)) } : null;
    })
    .filter((c): c is NonNullable<typeof c> => !!c && notSolid(c.st))
    .sort(
      (a, b) =>
        b.t.level - a.t.level ||
        Number(b.s === stance) - Number(a.s === stance) ||
        Number(b.st?.status === 'progress') - Number(a.st?.status === 'progress') ||
        a.t.name.localeCompare(b.t.name, 'fr'),
    );
  return candidates[0] ? { trickId: candidates[0].t.id, stance: candidates[0].s } : null;
}

/**
 * Spot où ce couple passe nettement mieux : au moins 2 spots avec SPOT_MIN_ATTEMPTS essais chacun,
 * et le meilleur dépasse la réussite partout ailleurs d'au moins PLATEAU_SPOT_GAP points.
 */
export function betterSpot(
  pairAttempts: Attempt[],
  spotOfSession: Map<string, string | undefined>,
  gap = PLATEAU_SPOT_GAP,
): { spotId: string; rate: number; elsewhere: number } | null {
  const bySpot = new Map<string, Attempt[]>();
  for (const a of pairAttempts) {
    const spot = spotOfSession.get(a.sessionId);
    if (!spot) continue;
    bySpot.set(spot, [...(bySpot.get(spot) ?? []), a]);
  }
  const pct = (list: Attempt[]) => Math.round((list.filter((a) => a.landed).length / list.length) * 100);
  const ranked = [...bySpot]
    .filter(([, list]) => list.length >= SPOT_MIN_ATTEMPTS)
    .map(([spotId, list]) => ({ spotId, rate: pct(list), n: list.length }))
    .sort((a, b) => b.rate - a.rate || b.n - a.n);
  if (ranked.length < 2) return null;
  const best = ranked[0];
  const rest = pairAttempts.filter((a) => spotOfSession.get(a.sessionId) !== best.spotId);
  if (!rest.length) return null;
  const elsewhere = pct(rest);
  return best.rate - elsewhere >= gap ? { spotId: best.spotId, rate: best.rate, elsewhere } : null;
}

/**
 * Tous les plateaux en cours, du plus récemment travaillé au plus ancien.
 * `clipKeys` : clés des couples qui ont déjà au moins un clip.
 */
export function plateaus(
  tricks: Trick[],
  attempts: Attempt[],
  sessions: Session[],
  clipKeys: ReadonlySet<string> = new Set(),
): Plateau[] {
  const idx = indexAttempts(attempts);
  const stats = allStats(tricks, attempts);
  const spotOfSession = new Map(sessions.map((s) => [s.id, s.spotId]));
  const out: Plateau[] = [];
  for (const trick of tricks) {
    if (trick.archived) continue;
    for (const stance of trick.stances) {
      const key = pairKey(trick.id, stance);
      const st = stats.get(key);
      if (!st || st.status !== 'progress' || st.score === null || st.score >= SOLID_THRESHOLD) continue;
      const list = idx.get(key) ?? [];
      const ends = workedEndScores(list);
      const k = plateauLength(ends, st.score);
      if (!k) continue;
      const window = ends.slice(-k);
      const tips: PlateauTip[] = [];
      const easy = easierPair(trick, stance, tricks, stats);
      if (easy) {
        const es = stats.get(pairKey(easy.trickId, easy.stance));
        tips.push({ kind: 'easier', ...easy, status: es?.status ?? 'never', score: es?.score ?? null });
      }
      const spot = betterSpot(list, spotOfSession);
      if (spot) tips.push({ kind: 'spot', ...spot });
      if (!clipKeys.has(key)) tips.push({ kind: 'film' });
      out.push({
        trickId: trick.id,
        stance,
        sessions: k,
        min: Math.min(...window),
        max: Math.max(...window),
        score: st.score,
        lastAt: st.lastAt ?? 0,
        tips,
      });
    }
  }
  return out.sort((a, b) => b.lastAt - a.lastAt);
}
