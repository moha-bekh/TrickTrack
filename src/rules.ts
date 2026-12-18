/**
 * Toutes les règles de calcul modifiables. Rien n'est stocké en base :
 * les scores et statuts sont recalculés à partir des tentatives.
 */
import { labels } from './i18n';
import type { Belt, Stance } from './types';

/** Fenêtre glissante du score : les N dernières tentatives. */
export const SCORE_WINDOW = 10;

/** Le score est exprimé sur cette échelle. */
export const SCORE_SCALE = 10;

/** Seuil (inclus) pour passer de « en cours » à « solide ». */
export const SOLID_THRESHOLD = 7;

/** Nombre de sessions consécutives au-dessus du seuil pour « acquis ». */
export const ACQUIRED_SESSIONS = 3;

/** Tentatives minimum dans une session pour qu'elle compte comme « travaillée ». */
export const MIN_ATTEMPTS_PER_SESSION = 5;

/** Un couple solide/acquis non tenté depuis ce nombre de jours part en révision. */
export const REVISION_DAYS = 21;

/** Essais minimum sur un couple à un spot pour le classer dans « ce qui passe le mieux ici ». */
export const SPOT_MIN_ATTEMPTS = 5;

/** Nombre maximum de couples « À bosser ». */
export const MAX_FOCUS = 3;

/** Ordre de progression des positions pour les suggestions. */
export const STANCE_PROGRESSION: Stance[] = ['regular', 'fakie', 'nollie', 'switch'];

/** Avertissement au-delà de cette taille de vidéo (octets). */
export const CLIP_WARNING_BYTES = 50 * 1024 * 1024;

export type Status = 'never' | 'progress' | 'solid' | 'acquired';

export const STATUS_LABEL: Record<Status, string> = labels({
  never: 'Nouveau',
  progress: 'Rodage',
  solid: 'Solide',
  acquired: 'Acquis',
});

/* ── Ceintures ─────────────────────────────────────────────────────────── */


/**
 * Règle de déblocage d'un badge de ceinture.
 * - auto : tous les tricks (non archivés) de la ceinture `source` doivent être au moins
 *   au statut minimum dans les positions demandées ('regular' ou 'all' = toutes les positions applicables).
 *   Un trick sans regular applicable est jugé sur sa première position dans STANCE_PROGRESSION.
 * - manual : objectif personnel, coché à la main.
 */
export type BeltRule = { kind: 'auto'; source: Belt; stances: 'regular' | 'all' } | { kind: 'manual'; hint: string };

export const BELT_RULES: Record<Belt, BeltRule> = {
  blanche: { kind: 'auto', source: 'blanche', stances: 'regular' },
  jaune: { kind: 'auto', source: 'jaune', stances: 'regular' },
  orange: { kind: 'auto', source: 'orange', stances: 'regular' },
  verte: { kind: 'auto', source: 'verte', stances: 'regular' },
  bleue: { kind: 'auto', source: 'bleue', stances: 'regular' },
  marron: { kind: 'auto', source: 'orange', stances: 'all' },
  noire: { kind: 'manual', hint: 'Filmer une vraie part.' }, // traduit à l'affichage
};

/** Statuts qui comptent comme « au moins solide ». */
export const BELT_MIN_STATUSES: Status[] = ['solid', 'acquired'];

/* ── Échauffement ──────────────────────────────────────────────────────── */

/** Nombre maximum d'éléments dans l'échauffement (épinglés compris). */
export const WARMUP_MAX = 10;
