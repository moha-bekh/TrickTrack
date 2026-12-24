/**
 * Liste des couples de l'accueil, filtrée par statut : de quoi choisir quoi bosser en session.
 * Logique pure (aucune base) : chaque filtre a son ordre utile.
 * - Débloqués : posés en libre, jamais évalués ; les moins posés d'abord (ceux à relancer).
 * - Rodage : en cours d'évaluation ; les meilleurs scores d'abord (ceux qui « passent » déjà).
 * - Solides / Acquis : à montrer ; meilleur score, puis le plus récent.
 * - Nouveaux : jamais posés ; dans l'ordre de progression (médaille, niveau, position).
 */
import { STANCE_PROGRESSION, type Status } from './rules';
import { compareByBelt, pairKey, type PairKey, type PairStats } from './stats';
import type { Trick } from './types';

export const SHELF_FILTERS = ['unlocked', 'progress', 'solid', 'acquired', 'never'] as const satisfies readonly Status[];
export type ShelfFilter = (typeof SHELF_FILTERS)[number];

export interface ShelfRow extends PairStats {
  trick: Trick;
}

export function shelf(tricks: Trick[], stats: Map<PairKey, PairStats>, filter: ShelfFilter): ShelfRow[] {
  const rows: ShelfRow[] = [];
  for (const t of tricks) {
    if (t.archived) continue;
    for (const s of t.stances) {
      const st = stats.get(pairKey(t.id, s));
      if (st && st.status === filter) rows.push({ ...st, trick: t });
    }
  }
  const progression = (a: ShelfRow, b: ShelfRow) =>
    compareByBelt(a.trick, b.trick) || STANCE_PROGRESSION.indexOf(a.stance) - STANCE_PROGRESSION.indexOf(b.stance);
  const byScore = (a: ShelfRow, b: ShelfRow) => (b.score ?? 0) - (a.score ?? 0) || (b.lastAt ?? 0) - (a.lastAt ?? 0);
  const order: Record<ShelfFilter, (a: ShelfRow, b: ShelfRow) => number> = {
    unlocked: (a, b) => a.landedTotal - b.landedTotal || (a.lastAt ?? 0) - (b.lastAt ?? 0),
    progress: byScore,
    solid: byScore,
    acquired: byScore,
    never: progression,
  };
  return rows.sort((a, b) => order[filter](a, b) || progression(a, b));
}

/** Nombre de couples par filtre (pour les puces). */
export function shelfCounts(tricks: Trick[], stats: Map<PairKey, PairStats>): Record<ShelfFilter, number> {
  const out = Object.fromEntries(SHELF_FILTERS.map((f) => [f, 0])) as Record<ShelfFilter, number>;
  for (const t of tricks) {
    if (t.archived) continue;
    for (const s of t.stances) {
      const st = stats.get(pairKey(t.id, s))?.status;
      if (st && st in out) out[st as ShelfFilter]++;
    }
  }
  return out;
}

/** Filtre par défaut : le premier qui a quelque chose, dans l'ordre « ce que je bosse » d'abord. */
export function defaultShelf(counts: Record<ShelfFilter, number>): ShelfFilter {
  return SHELF_FILTERS.find((f) => counts[f] > 0) ?? 'never';
}
