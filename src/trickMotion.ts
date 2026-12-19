/**
 * Mouvement d'un trick : la pose de la planche à chaque instant, sans rider (logique pure).
 * Le composant TrickMotion la dessine en 3D. Un trick se décrit en quelques nombres
 * (tours de flip, degrés de shove) : ajouter un trick, c'est ajouter une ligne à MOTIONS.
 *
 * Repère (celui de three.js) : x = axe long de la planche (nose vers +x), y = vers le haut,
 * z = côté orteils du rider (regular). Angles en radians, longueurs en demi-planches.
 */
import type { Stance } from './types';

export interface Motion {
  /** Tours autour de l'axe long : + kickflip, − heelflip. */
  flip: number;
  /** Rotation à plat, en degrés : − backside, + frontside. */
  shove: number;
  /** « pop » (défaut) : ollie et dérivés. « manual » : en équilibre sur les roues arrière, sans pop. */
  kind?: 'pop' | 'manual';
  /** La rotation à plat dure tout le vol (180 : planche et rider tournent ensemble) au lieu d'un coup de pied. */
  slowSpin?: boolean;
}

/** Tricks animés. Absent de la table : pas d'animation sur la fiche. */
export const MOTIONS: Record<string, Motion> = {
  ollie: { flip: 0, shove: 0 },
  kickflip: { flip: 1, shove: 0 },
  heelflip: { flip: -1, shove: 0 },
  'pop-shove-it': { flip: 0, shove: -180 },
  'varial-flip': { flip: 1, shove: -180 },
  'fs-shove-it': { flip: 0, shove: 180 },
  '360-shove-it': { flip: 0, shove: -360 },
  'bs-180': { flip: 0, shove: -180, slowSpin: true },
  'fs-180': { flip: 0, shove: 180, slowSpin: true },
  manual: { flip: 0, shove: 0, kind: 'manual' },
};

export const hasMotion = (trickId: string) => trickId in MOTIONS;

/* ── Géométrie de la planche (partagée avec le rendu) ─────────────────── */

/** Demi-longueur de la planche. */
export const BOARD_HALF = 1;
export const BOARD_WIDTH = 0.52;
/** Début des kicktails, depuis le centre. */
export const KICK_START = 0.56;
/** Pente des kicktails (hauteur gagnée par unité de longueur). */
export const KICK_SLOPE = 0.35;
export const DECK_THICK = 0.045;
/** Position des trucks, depuis le centre. */
export const TRUCK_X = KICK_START - 0.08;
export const WHEEL_R = 0.065;
/** Hauteur du centre du plateau quand les quatre roues sont au sol. */
export const RIDE_HEIGHT = 0.2;

/** Relevé de la fibre neutre du plateau à l'abscisse x (0 au centre, monte sur les kicktails). */
export const kick = (x: number) => Math.max(0, Math.abs(x) - KICK_START) * KICK_SLOPE;

/** Points qui peuvent toucher le sol : bouts des kicktails (dessous) et bas des roues. */
const CONTACTS: [number, number][] = [
  [-BOARD_HALF, kick(BOARD_HALF) - DECK_THICK / 2],
  [BOARD_HALF, kick(BOARD_HALF) - DECK_THICK / 2],
  [-TRUCK_X, -RIDE_HEIGHT],
  [TRUCK_X, -RIDE_HEIGHT],
];

/** Hauteur minimale du centre pour qu'aucun point ne passe sous le sol, planche basculée de `pitch`. */
export function groundedHeight(pitch: number): number {
  const s = Math.sin(pitch);
  const c = Math.cos(pitch);
  return -Math.min(...CONTACTS.map(([x, y]) => x * s + y * c));
}

/** Point le plus bas de la planche (sert aux tests : le tail touche-t-il au pop ?). */
export function lowestContact(pitch: number): number {
  const s = Math.sin(pitch);
  const c = Math.cos(pitch);
  const ys = CONTACTS.map(([x, y]) => x * s + y * c);
  return ys.indexOf(Math.min(...ys));
}

/* ── Cycle ───────────────────────────────────────────────────────────── */

/** Durée d'un cycle complet à vitesse 1 (s) : élan, pop, vol, réception, roulage. */
export const MOTION_CYCLE = 2.2;
/** Distance parcourue par cycle (défilement du sol). */
export const MOTION_ROLL = 1.4;

const POP = 0.3; // le tail frappe le sol
const LAND = 0.68; // retour au sol
const SPIN_START = 0.34; // un flip ou un shove commence juste après le pop
const SPIN_END = 0.6; // et finit avant la réception
const HEIGHT = 0.9; // hauteur max du vol
/** Bascule au pop : assez pour que le tail touche le sol (voir lowestContact). */
export const POP_PITCH = (34 * Math.PI) / 180;
const MANUAL_PITCH = (11 * Math.PI) / 180;

export interface Pose {
  /** Hauteur du centre du plateau au-dessus du sol. */
  y: number;
  /** Bascule nose/tail (rotation autour de z) : + nose en l'air. */
  pitch: number;
  /** Rotation autour de l'axe long (rotation autour de x). */
  flip: number;
  /** Rotation à plat (rotation autour de y). */
  shove: number;
  /** Décalage du sol sous la planche, pour donner la vitesse (croissant). */
  travel: number;
  /** Hauteur de vol au-dessus de la position roulante (ombre plus petite). */
  lift: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => {
  const x = clamp01(v);
  return x * x * (3 - 2 * x);
};

/**
 * Pose de la planche à l'instant `u` du cycle (0 ≤ u < 1).
 * Nollie : le pop se fait sur le nose (bascule inversée). Fakie et switch : la planche roule tail devant.
 */
export function boardPose(motion: Motion, u: number, stance: Stance = 'regular'): Pose {
  const t = ((u % 1) + 1) % 1;
  const popSign = stance === 'nollie' ? -1 : 1;
  const dir = stance === 'fakie' || stance === 'switch' ? -1 : 1;
  const travel = dir * MOTION_ROLL * t;

  if (motion.kind === 'manual') {
    // Le nose se lève, la planche tient sur les roues arrière avec de petites corrections, puis retombe.
    const up = smooth((t - 0.22) / 0.08) * (1 - smooth((t - 0.8) / 0.06));
    const wobble = Math.sin(t * Math.PI * 10) * 0.12 * up;
    const pitch = popSign * MANUAL_PITCH * (up + wobble * (up > 0.98 ? 1 : 0));
    return { y: groundedHeight(pitch), pitch, flip: 0, shove: 0, travel, lift: 0 };
  }

  // Vol : parabole entre le pop et la réception.
  const air = (t - POP) / (LAND - POP);
  const airborne = air > 0 && air < 1;
  const flight = airborne ? HEIGHT * Math.sin(Math.PI * air) : 0;

  // Bascule : le tail claque au sol au pop, le pied avant ramène la planche à plat en l'air.
  let pitch = 0;
  if (t >= POP - 0.05 && t < POP) pitch = POP_PITCH * smooth((t - (POP - 0.05)) / 0.05);
  else if (airborne) pitch = POP_PITCH * (1 - smooth(air / 0.45));
  pitch *= popSign;

  const y = Math.max(RIDE_HEIGHT + flight, groundedHeight(pitch));
  const spin = motion.slowSpin ? smooth(air) : smooth((t - SPIN_START) / (SPIN_END - SPIN_START));
  return {
    y,
    pitch,
    flip: motion.flip * 2 * Math.PI * spin,
    shove: ((motion.shove * Math.PI) / 180) * spin,
    travel,
    lift: y - RIDE_HEIGHT,
  };
}
