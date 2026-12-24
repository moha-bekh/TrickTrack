/**
 * Révision façon flashcards : l'app demande un trick, tu as N essais pour le plaquer.
 *
 * Une révision ne punit pas : elle ne crée aucune tentative d'exam (score, statuts et médailles
 * ne bougent pas). Un trick plaqué compte comme un posé (table `lands`) ; chaque carte laisse une
 * trace dans `reviews`, qui sert seulement à décider quand le trick revient (boîtes de Leitner).
 * La boîte d'un couple se déduit de son historique de révisions, elle n'est jamais stockée.
 */
import { REVIEW_FIRST_DAYS, REVIEW_INTERVALS } from './rules';
import { pairKey, type PairKey, type PairStats } from './stats';
import type { Pair, Review, Trick } from './types';

const DAY = 86_400_000;

export type ReviewSource = 'stats' | 'picks' | 'both';
export const REVIEW_SOURCES: ReviewSource[] = ['both', 'stats', 'picks'];

export interface ReviewMemory {
  /** Boîte de Leitner : 0 = à revoir vite, monte d'un cran à chaque carte plaquée. */
  box: number;
  /** Nombre de révisions de ce couple. */
  reviews: number;
  lastAt: number | null;
  /** Le couple redevient « à réviser » à partir de cette date. */
  dueAt: number;
}

/** Mémoire de révision par couple (reviews dans n'importe quel ordre). */
export function reviewMemory(reviews: Review[]): Map<PairKey, ReviewMemory> {
  const out = new Map<PairKey, ReviewMemory>();
  for (const r of [...reviews].sort((a, b) => a.timestamp - b.timestamp)) {
    const k = pairKey(r.trickId, r.stance);
    const m = out.get(k) ?? { box: 0, reviews: 0, lastAt: null, dueAt: 0 };
    // Plaqué du premier coup : on monte d'un cran. Plaqué en galérant : on reste. Raté : retour en boîte 0.
    m.box = !r.landed ? 0 : r.tries === 1 ? Math.min(m.box + 1, REVIEW_INTERVALS.length - 1) : m.box;
    m.reviews++;
    m.lastAt = r.timestamp;
    m.dueAt = r.timestamp + REVIEW_INTERVALS[m.box] * DAY;
    out.set(k, m);
  }
  return out;
}

export interface DeckCard extends Pair {
  dueAt: number;
  /** Ajouté à la main (« Ma sélection »). */
  picked: boolean;
  /** Jamais révisé. */
  fresh: boolean;
}

/**
 * Le paquet de la prochaine révision : les couples les plus en retard d'abord, `size` au plus.
 * Stats = tout couple déjà posé au moins une fois (en libre ou en exam) ; jamais révisé, il est dû
 * REVIEW_FIRST_DAYS jours après sa dernière activité. Sélection = les couples choisis à la main,
 * dus tout de suite tant qu'ils n'ont pas été révisés.
 */
export function buildDeck(opts: {
  tricks: Trick[];
  stats: Map<PairKey, PairStats>;
  reviews: Review[];
  picks: Pair[];
  source: ReviewSource;
  size: number;
}): DeckCard[] {
  const { tricks, stats, reviews, picks, source, size } = opts;
  const active = new Set(tricks.filter((t) => !t.archived).map((t) => t.id));
  const memory = reviewMemory(reviews);
  const cards = new Map<PairKey, DeckCard>();
  const add = (p: Pair, picked: boolean) => {
    if (!active.has(p.trickId)) return;
    const k = pairKey(p.trickId, p.stance);
    const m = memory.get(k);
    const last = stats.get(k)?.lastAt ?? null;
    const dueAt = m ? m.dueAt : picked ? 0 : (last ?? 0) + REVIEW_FIRST_DAYS * DAY;
    const prev = cards.get(k);
    cards.set(k, { trickId: p.trickId, stance: p.stance, dueAt, picked: picked || !!prev?.picked, fresh: !m });
  };
  if (source !== 'picks') for (const s of stats.values()) if (s.landedTotal > 0) add(s, false);
  if (source !== 'stats') for (const p of picks) add(p, true);
  return [...cards.values()].sort((a, b) => a.dueAt - b.dueAt || Number(b.picked) - Number(a.picked)).slice(0, size);
}

/** Combien de cartes du paquet sont dues maintenant. */
export const dueCount = (deck: DeckCard[], now: number) => deck.filter((c) => c.dueAt <= now).length;

/* ── Déroulé d'une révision (pur) ─────────────────────────────────────── */

export interface CardResult extends Pair {
  landed: boolean;
  /** Essais utilisés (1..maxTries). */
  tries: number;
  /** Carte remise en jeu après un raté. */
  retry: boolean;
}

export interface RunState {
  queue: (Pair & { retry: boolean })[];
  /** Essais déjà faits sur la carte en cours. */
  tries: number;
  maxTries: number;
  results: CardResult[];
}

/** Un trick raté revient une fois, quelques cartes plus loin. */
export const RETRY_GAP = 3;

export function startRun(deck: Pair[], maxTries: number): RunState {
  return { queue: deck.map((p) => ({ trickId: p.trickId, stance: p.stance, retry: false })), tries: 0, maxTries, results: [] };
}

export const currentCard = (s: RunState) => s.queue[0] ?? null;
export const runOver = (s: RunState) => s.queue.length === 0;

/** Un essai. Renvoie le nouvel état et, si la carte est finie, son résultat. */
export function tryCard(s: RunState, landed: boolean): { state: RunState; done: CardResult | null } {
  const card = s.queue[0];
  if (!card) return { state: s, done: null };
  const tries = s.tries + 1;
  if (!landed && tries < s.maxTries) return { state: { ...s, tries }, done: null };
  const done: CardResult = { trickId: card.trickId, stance: card.stance, landed, tries, retry: card.retry };
  const rest = s.queue.slice(1);
  if (!landed && !card.retry) rest.splice(Math.min(RETRY_GAP, rest.length), 0, { ...card, retry: true });
  return { state: { ...s, queue: rest, tries: 0, results: [...s.results, done] }, done };
}

/** Passer la carte sans la noter. */
export function skipCard(s: RunState): RunState {
  return { ...s, queue: s.queue.slice(1), tries: 0 };
}

/** Bilan : cartes distinctes plaquées (une carte rattrapée au second passage compte). */
export function runSummary(results: CardResult[]) {
  const best = new Map<PairKey, CardResult>();
  for (const r of results) {
    const k = pairKey(r.trickId, r.stance);
    if (!best.get(k)?.landed) best.set(k, r);
  }
  const cards = [...best.values()];
  return { cards, landed: cards.filter((c) => c.landed).length, total: cards.length, firstTry: cards.filter((c) => c.landed && c.tries === 1 && !c.retry).length };
}
