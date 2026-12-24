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
/** Révision : jours avant le retour d'un trick selon sa boîte (0 = revient à la prochaine révision). */
export const REVIEW_INTERVALS = [0, 2, 5, 12, 25, 50];
/** Un trick posé mais jamais révisé est proposé tant de jours après sa dernière activité. */
export const REVIEW_FIRST_DAYS = 7;
/** Réglages par défaut : essais par trick, tricks par révision. */
export const REVIEW_TRIES_DEFAULT = 3;
export const REVIEW_SIZE_DEFAULT = 10;
export const REVIEW_TRIES_OPTIONS = [1, 2, 3, 5];
export const REVIEW_SIZE_OPTIONS = [5, 10, 15, 20];

/** Essais minimum sur un couple à un spot pour le classer dans « ce qui passe le mieux ici ». */
export const SPOT_MIN_ATTEMPTS = 5;

/** Nombre minimum de sessions travaillées sans progrès pour parler de plateau. */
export const PLATEAU_SESSIONS = 3;

/** Progrès (en points de score) en dessous duquel le score est jugé immobile. */
export const PLATEAU_TOLERANCE = 0.5;

/** Écart de réussite (en points de %) pour qu'un spot passe « nettement mieux » qu'ailleurs. */
export const PLATEAU_SPOT_GAP = 15;

/** Le bilan du mois précédent est mis en avant sur l'accueil pendant les N premiers jours du mois. */
export const RECAP_HOME_DAYS = 7;

/** Nombre maximum de couples « À bosser ». */
export const MAX_FOCUS = 3;

/** Nombre de tricks proposés dans « Prochains tricks à apprendre » (parcours). */
export const PATH_NEXT_MAX = 3;

/** Ordre de progression des positions pour les suggestions. */
export const STANCE_PROGRESSION: Stance[] = ['regular', 'fakie', 'nollie', 'switch'];

/** Avertissement au-delà de cette taille de vidéo (octets). */
export const CLIP_WARNING_BYTES = 50 * 1024 * 1024;

/** « unlocked » : posé au moins une fois en mode libre, jamais évalué (aucune tentative d'exam). */
export type Status = 'never' | 'unlocked' | 'progress' | 'solid' | 'acquired';

export const STATUS_LABEL: Record<Status, string> = labels({
  never: 'Nouveau',
  unlocked: 'Débloqué',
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

/* ── Game of S.K.A.T.E. ─────────────────────────────────────────────── */
export const SKATE_MIN_PLAYERS = 2;
export const SKATE_MAX_PLAYERS = 4;
/** Statuts proposés par défaut : les tricks que le rider sait vraiment faire. */
export const SKATE_DEFAULT_STATUSES: Status[] = ['solid', 'acquired'];

/* ── Comparaison de clips ───────────────────────────────────────────── */
/** Vitesses de lecture proposées (playbackRate). */
export const COMPARE_SPEEDS = [1, 0.5, 0.25] as const;
/** Durée d'une image pour le pas à pas (vidéos du téléphone : 30 i/s). */
export const FRAME_STEP = 1 / 30;
/** Écart (s) au-delà duquel la seconde vidéo est recalée sur la première pendant la lecture. */
export const RESYNC_TOLERANCE = 0.1;

/* ── Photos de spots ────────────────────────────────────────────────── */
/** Plus grand côté d'une photo de spot après réduction (px). */
export const SPOT_PHOTO_MAX_SIDE = 1600;
/** Qualité JPEG des photos de spots (0–1). */
export const SPOT_PHOTO_QUALITY = 0.82;
/** Nombre maximal de photos envoyées d'un coup quand on partage un spot. */
export const SPOT_SHARE_MAX_PHOTOS = 6;
