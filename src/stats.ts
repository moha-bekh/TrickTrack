/**
 * Calculs purs (sans base de données) : score, statut, courbes, suggestions, révision.
 * Tout part des tentatives brutes.
 */
import {
  ACQUIRED_SESSIONS,
  MIN_ATTEMPTS_PER_SESSION,
  REVISION_DAYS,
  SCORE_SCALE,
  SCORE_WINDOW,
  SOLID_THRESHOLD,
  STANCE_PROGRESSION,
  BELT_MIN_STATUSES,
  BELT_RULES,
  WARMUP_MAX,
  type Status,
} from './rules';
import { usableFocus } from './focus';
import { BELTS, CATEGORIES, beltRank, type Attempt, type Belt, type Focus, type Land, type Stance, type Trick } from './types';

export type PairKey = `${string}|${Stance}`;
export const pairKey = (trickId: string, stance: Stance): PairKey => `${trickId}|${stance}`;

const byTime = (a: { timestamp: number }, b: { timestamp: number }) => a.timestamp - b.timestamp;

/** Score sur 10 : réussites sur les N dernières tentatives, ramené sur 10 s'il y en a moins. */
export function computeScore(attempts: Attempt[]): number | null {
  if (attempts.length === 0) return null;
  const last = [...attempts].sort(byTime).slice(-SCORE_WINDOW);
  const landed = last.filter((a) => a.landed).length;
  return Math.round((landed / last.length) * SCORE_SCALE * 10) / 10;
}

/** Tentatives regroupées par session, sessions dans l'ordre chronologique. */
export function groupBySession(attempts: Attempt[]): { sessionId: string; attempts: Attempt[] }[] {
  const groups = new Map<string, Attempt[]>();
  for (const a of [...attempts].sort(byTime)) {
    const g = groups.get(a.sessionId);
    if (g) g.push(a);
    else groups.set(a.sessionId, [a]);
  }
  return [...groups].map(([sessionId, list]) => ({ sessionId, attempts: list }));
}

/**
 * Statut d'un couple trick × position.
 * Acquis : les ACQUIRED_SESSIONS dernières sessions « travaillées » (≥ MIN_ATTEMPTS_PER_SESSION
 * tentatives) se terminent toutes avec un score ≥ seuil, et le score actuel est ≥ seuil.
 * Le score de fin de session est le score glissant calculé à la dernière tentative de la session.
 */
export function computeStatus(attempts: Attempt[]): Status {
  const score = computeScore(attempts);
  if (score === null) return 'never';
  if (score < SOLID_THRESHOLD) return 'progress';

  const sorted = [...attempts].sort(byTime);
  const sessions = groupBySession(sorted);
  const worked: number[] = []; // score de fin de chaque session travaillée
  let seen = 0;
  for (const s of sessions) {
    seen += s.attempts.length;
    if (s.attempts.length >= MIN_ATTEMPTS_PER_SESSION) {
      worked.push(computeScore(sorted.slice(0, seen)) ?? 0);
    }
  }
  const lastWorked = worked.slice(-ACQUIRED_SESSIONS);
  if (lastWorked.length === ACQUIRED_SESSIONS && lastWorked.every((s) => s >= SOLID_THRESHOLD)) {
    return 'acquired';
  }
  return 'solid';
}

export interface PairStats {
  trickId: string;
  stance: Stance;
  score: number | null;
  status: Status;
  count: number;
  lastAt: number | null;
  /** Posés en mode libre (hors exam). */
  lands: number;
  /** Fois où le trick a été posé, libre et exam confondus : la stat « combien de fois je l'ai mis ». */
  landedTotal: number;
}

/** Index de toutes les tentatives (ou posés libres) par couple, chronologique. */
export function indexAttempts<T extends Attempt | Land>(attempts: T[]): Map<PairKey, T[]> {
  const map = new Map<PairKey, T[]>();
  for (const a of attempts) {
    const k = pairKey(a.trickId, a.stance);
    const list = map.get(k);
    if (list) list.push(a);
    else map.set(k, [a]);
  }
  for (const list of map.values()) list.sort(byTime);
  return map;
}

/**
 * Stats d'un couple. Le score et le statut ne viennent que des tentatives d'exam ;
 * les posés libres font seulement passer un couple jamais évalué de « Nouveau » à « Débloqué ».
 * `lastAt` couvre les deux : un couple posé en libre a bien été travaillé.
 */
export function pairStats(trickId: string, stance: Stance, attempts: Attempt[], lands: Land[] = []): PairStats {
  const exam = computeStatus(attempts);
  const stamps = [...attempts, ...lands].map((a) => a.timestamp);
  return {
    trickId,
    stance,
    score: computeScore(attempts),
    status: exam === 'never' && lands.length > 0 ? 'unlocked' : exam,
    count: attempts.length,
    lastAt: stamps.length ? Math.max(...stamps) : null,
    lands: lands.length,
    landedTotal: lands.length + attempts.filter((a) => a.landed).length,
  };
}

/** Statistiques de tous les couples applicables des tricks fournis. */
export function allStats(tricks: Trick[], attempts: Attempt[], lands: Land[] = []): Map<PairKey, PairStats> {
  const idx = indexAttempts(attempts);
  const landIdx = indexAttempts(lands);
  const out = new Map<PairKey, PairStats>();
  for (const t of tricks) {
    for (const s of t.stances) {
      const k = pairKey(t.id, s);
      out.set(k, pairStats(t.id, s, idx.get(k) ?? [], landIdx.get(k) ?? []));
    }
  }
  return out;
}

/**
 * Les couples à relancer : parmi `pairs`, ceux qu'on a le moins posés (libre + exam), du moins au plus posé.
 * `before` exclut une session (celle en cours) : l'ordre ne bouge pas pendant qu'on tape.
 */
export function leastLanded<P extends { trickId: string; stance: Stance }>(
  pairs: P[],
  attempts: Attempt[],
  lands: Land[],
  before?: string,
): (P & { landed: number })[] {
  const keep = <T extends Attempt | Land>(l: T[]) => (before ? l.filter((a) => a.sessionId !== before) : l);
  const idx = indexAttempts(keep(attempts));
  const landIdx = indexAttempts(keep(lands));
  return pairs
    .map((p, i) => {
      const k = pairKey(p.trickId, p.stance);
      const landed = (landIdx.get(k)?.length ?? 0) + (idx.get(k) ?? []).filter((a) => a.landed).length;
      return { ...p, landed, i };
    })
    .sort((a, b) => a.landed - b.landed || a.i - b.i)
    .map(({ i: _i, ...p }) => p as P & { landed: number });
}

export interface SessionPoint {
  sessionId: string;
  date: number;
  attempts: number;
  landed: number;
  rate: number; // pourcentage 0-100
}

/** Taux de réussite par session (courbe). */
export function sessionSeries(attempts: Attempt[]): SessionPoint[] {
  return groupBySession(attempts).map(({ sessionId, attempts: list }) => {
    const landed = list.filter((a) => a.landed).length;
    return {
      sessionId,
      date: list[0].timestamp,
      attempts: list.length,
      landed,
      rate: Math.round((landed / list.length) * 100),
    };
  });
}

export interface Suggestion {
  trickId: string;
  from: Stance;
  stance: Stance;
}

/**
 * Pour chaque couple solide ou acquis, propose la position suivante applicable
 * (regular → fakie → nollie → switch) si elle est jamais tentée ou en cours.
 */
export function suggestions(
  tricks: Trick[],
  stats: Map<PairKey, PairStats>,
  focus: Focus[] = [],
): Suggestion[] {
  const focused = new Set(focus.map((f) => pairKey(f.trickId, f.stance)));
  const out: Suggestion[] = [];
  const seen = new Set<PairKey>();
  for (const t of tricks) {
    if (t.archived) continue;
    const order = STANCE_PROGRESSION.filter((s) => t.stances.includes(s));
    for (let i = 0; i < order.length - 1; i++) {
      const cur = stats.get(pairKey(t.id, order[i]));
      if (!cur || (cur.status !== 'solid' && cur.status !== 'acquired')) continue;
      const next = order[i + 1];
      const nk = pairKey(t.id, next);
      const ns = stats.get(nk);
      if (!ns || (ns.status !== 'never' && ns.status !== 'progress')) continue;
      if (focused.has(nk) || seen.has(nk)) continue;
      seen.add(nk);
      out.push({ trickId: t.id, from: order[i], stance: next });
    }
  }
  return out;
}

/** Couples solides ou acquis non tentés depuis REVISION_DAYS jours, du plus ancien au plus récent. */
export function revisionList(
  tricks: Trick[],
  stats: Map<PairKey, PairStats>,
  now: number = Date.now(),
): PairStats[] {
  const limit = now - REVISION_DAYS * 24 * 3600 * 1000;
  const active = new Set(tricks.filter((t) => !t.archived).map((t) => t.id));
  return [...stats.values()]
    .filter(
      (p) =>
        active.has(p.trickId) &&
        (p.status === 'solid' || p.status === 'acquired') &&
        p.lastAt !== null &&
        p.lastAt < limit,
    )
    .sort((a, b) => (a.lastAt ?? 0) - (b.lastAt ?? 0));
}

export interface SessionPairSummary {
  trickId: string;
  stance: Stance;
  attempts: number;
  landed: number;
  rate: number; // pourcentage dans la session
  scoreBefore: number | null; // score glissant juste avant la session (null : jamais tenté)
  scoreAfter: number | null; // score glissant à la fin de la session
  delta: number | null; // scoreAfter − scoreBefore (null : premier essai)
  statusAfter: Status; // statut du couple à la fin de la session
}

/** Résumé d'une session : couples travaillés, réussite et score en fin de session. */
export function sessionSummary(sessionId: string, allAttempts: Attempt[]): SessionPairSummary[] {
  const inSession = allAttempts.filter((a) => a.sessionId === sessionId);
  const keys = new Map<PairKey, Attempt[]>();
  for (const a of [...inSession].sort(byTime)) {
    const k = pairKey(a.trickId, a.stance);
    keys.set(k, [...(keys.get(k) ?? []), a]);
  }
  const idx = indexAttempts(allAttempts);
  return [...keys].map(([k, list]) => {
    const { trickId, stance } = list[0];
    const end = list[list.length - 1].timestamp;
    const upTo = (idx.get(k) ?? []).filter((a) => a.timestamp <= end);
    const start = list[0].timestamp;
    const before = (idx.get(k) ?? []).filter((a) => a.timestamp < start && a.sessionId !== sessionId);
    const landed = list.filter((a) => a.landed).length;
    const scoreBefore = computeScore(before);
    const scoreAfter = computeScore(upTo);
    return {
      trickId,
      stance,
      attempts: list.length,
      landed,
      rate: Math.round((landed / list.length) * 100),
      scoreBefore,
      scoreAfter,
      delta: scoreBefore !== null && scoreAfter !== null ? Math.round((scoreAfter - scoreBefore) * 10) / 10 : null,
      statusAfter: computeStatus(upTo),
    };
  });
}

/* ── Bilan de session ──────────────────────────────────────────────────── */

export interface SessionTotals {
  attempts: number;
  landed: number;
  rate: number; // pourcentage 0-100
  pairs: number; // couples distincts travaillés
}

/** Totaux d'une liste de tentatives (une session). */
export function sessionTotals(list: Attempt[]): SessionTotals {
  const landed = list.filter((a) => a.landed).length;
  return {
    attempts: list.length,
    landed,
    rate: list.length ? Math.round((landed / list.length) * 100) : 0,
    pairs: new Set(list.map((a) => pairKey(a.trickId, a.stance))).size,
  };
}

export interface SessionReport {
  totals: SessionTotals;
  rows: SessionPairSummary[];
  /** Médailles débloquées par cette session : absentes juste avant elle, présentes juste après. */
  medalsUnlocked: Belt[];
}

/** Bilan complet d'une session : totaux, progression par couple, médailles débloquées. */
export function sessionReport(
  sessionId: string,
  tricks: Trick[],
  allAttempts: Attempt[],
  manualDone: Partial<Record<Belt, boolean>> = {},
): SessionReport {
  const inSession = allAttempts.filter((a) => a.sessionId === sessionId);
  // Chronologique : l'état juste avant la session, puis le même plus la session.
  const start = inSession.length ? Math.min(...inSession.map((a) => a.timestamp)) : Infinity;
  const earlier = allAttempts.filter((a) => a.sessionId !== sessionId && a.timestamp < start);
  const before = new Set(unlockedBelts(beltProgress(tricks, allStats(tricks, earlier), manualDone)));
  const after = unlockedBelts(beltProgress(tricks, allStats(tricks, [...earlier, ...inSession]), manualDone));
  return {
    totals: sessionTotals(inSession),
    rows: sessionSummary(sessionId, allAttempts),
    medalsUnlocked: after.filter((b) => !before.has(b)),
  };
}

/* ── Vue d'un couple ───────────────────────────────────────────────────── */

export interface PairView extends PairStats {
  attempts: Attempt[]; // toutes les tentatives du couple, chronologiques
  window: Attempt[]; // les SCORE_WINDOW dernières (base du score)
  windowLanded: number;
  last: Attempt | null;
  series: SessionPoint[];
}

/** Tout ce qu'un écran affiche pour un couple, à partir de l'index des tentatives. */
export function pairView(
  index: Map<PairKey, Attempt[]>,
  trickId: string,
  stance: Stance,
  landIndex: Map<PairKey, Land[]> = new Map(),
): PairView {
  const attempts = index.get(pairKey(trickId, stance)) ?? [];
  const window = attempts.slice(-SCORE_WINDOW);
  return {
    ...pairStats(trickId, stance, attempts, landIndex.get(pairKey(trickId, stance)) ?? []),
    attempts,
    window,
    windowLanded: window.filter((a) => a.landed).length,
    last: attempts.at(-1) ?? null,
    series: sessionSeries(attempts),
  };
}

/** Affichage d'un score : entier si rond, sinon une décimale. */
export function formatScore(score: number | null): string {
  if (score === null) return '–';
  return Number.isInteger(score) ? String(score) : score.toFixed(1);
}

/* ── Ceintures ─────────────────────────────────────────────────────────── */

export interface BeltMissing {
  trickId: string;
  stances: Stance[]; // positions pas encore au niveau requis
}
export interface BeltProgress {
  belt: Belt;
  manual: boolean;
  unlocked: boolean;
  total: number; // tricks concernés
  done: number; // tricks validés
  missing: BeltMissing[];
}

/** Positions exigées pour un trick selon la règle. */
function requiredStances(t: Trick, mode: 'regular' | 'all'): Stance[] {
  if (mode === 'all') return STANCE_PROGRESSION.filter((s) => t.stances.includes(s));
  if (t.stances.includes('regular')) return ['regular'];
  const first = STANCE_PROGRESSION.find((s) => t.stances.includes(s));
  return first ? [first] : [];
}

/** Progression de chaque ceinture, calculée à partir des stats (rien n'est stocké). */
export function beltProgress(
  tricks: Trick[],
  stats: Map<PairKey, PairStats>,
  manualDone: Partial<Record<Belt, boolean>> = {},
): BeltProgress[] {
  return BELTS.map((belt) => {
    const rule = BELT_RULES[belt];
    if (rule.kind === 'manual') {
      const unlocked = !!manualDone[belt];
      return { belt, manual: true, unlocked, total: 1, done: unlocked ? 1 : 0, missing: [] };
    }
    const concerned = sortTricks(tricks.filter((t) => !t.archived && t.belt === rule.source));
    const missing: BeltMissing[] = [];
    for (const t of concerned) {
      const stances = requiredStances(t, rule.stances).filter((s) => {
        const st = stats.get(pairKey(t.id, s));
        return !st || !BELT_MIN_STATUSES.includes(st.status);
      });
      if (stances.length) missing.push({ trickId: t.id, stances });
    }
    const total = concerned.length;
    return { belt, manual: false, unlocked: total > 0 && missing.length === 0, total, done: total - missing.length, missing };
  });
}

export function unlockedBelts(progress: BeltProgress[]): Belt[] {
  return progress.filter((p) => p.unlocked).map((p) => p.belt);
}

/* ── Tri ───────────────────────────────────────────────────────────────── */

/** Ceinture (blanche → … → sans ceinture), puis niveau, puis nom. */
export const compareByBelt = (a: Trick, b: Trick) =>
  beltRank(a.belt) - beltRank(b.belt) || a.level - b.level || a.name.localeCompare(b.name, 'fr');

/** Catégorie, puis ceinture, niveau, nom. */
export function sortTricks(tricks: Trick[]): Trick[] {
  return [...tricks].sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) || compareByBelt(a, b));
}

/* ── Échauffement ──────────────────────────────────────────────────────── */

export interface WarmupItem {
  trickId: string;
  stance: Stance;
  pinned: boolean;
}

/**
 * Liste d'échauffement : couples solides/acquis triés par ceinture puis niveau,
 * suivis des couples épinglés. Limitée à `max` éléments : les épinglés sont toujours gardés,
 * les places restantes vont aux couples solides les plus récemment travaillés.
 */
export function warmupList(
  tricks: Trick[],
  stats: Map<PairKey, PairStats>,
  focus: Focus[],
  max: number = WARMUP_MAX,
): WarmupItem[] {
  const byId = new Map(tricks.map((t) => [t.id, t]));
  const usable = (trickId: string, stance: Stance) => {
    const t = byId.get(trickId);
    return !!t && !t.archived && t.stances.includes(stance);
  };
  const pinned = usableFocus(focus, tricks).slice(0, max);
  const pinnedKeys = new Set(pinned.map((f) => pairKey(f.trickId, f.stance)));
  const slots = Math.max(0, max - pinned.length);
  const known = [...stats.values()]
    .filter(
      (p) =>
        (p.status === 'solid' || p.status === 'acquired') &&
        usable(p.trickId, p.stance) &&
        !pinnedKeys.has(pairKey(p.trickId, p.stance)),
    )
    .sort((a, b) => (b.lastAt ?? 0) - (a.lastAt ?? 0))
    .slice(0, slots)
    .sort(
      (a, b) =>
        compareByBelt(byId.get(a.trickId)!, byId.get(b.trickId)!) ||
        STANCE_PROGRESSION.indexOf(a.stance) - STANCE_PROGRESSION.indexOf(b.stance),
    );
  return [
    ...known.map((p) => ({ trickId: p.trickId, stance: p.stance, pinned: false })),
    ...pinned.map((f) => ({ trickId: f.trickId, stance: f.stance, pinned: true })),
  ];
}
