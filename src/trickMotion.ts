/**
 * Mouvement d'un trick : la pose de la planche à chaque instant, sans rider (logique pure).
 * Le composant TrickMotion la dessine en 3D. Un trick se décrit en quelques nombres
 * (tours de flip, degrés de shove) : ajouter un trick, c'est ajouter une ligne à MOTIONS.
 *
 * Repère (celui de three.js) : x = axe long de la planche (nose vers +x), y = vers le haut,
 * z = côté orteils du rider (regular). Angles en radians.
 */
import type { Stance } from './types';

export interface Motion {
  /** Tours autour de l'axe long : + kickflip, − heelflip. */
  flip: number;
  /** Rotation à plat, en degrés : − backside (pop shove-it), + frontside. */
  shove: number;
}

/** Tricks animés. Absent de la table : pas d'animation sur la fiche. */
export const MOTIONS: Record<string, Motion> = {
  ollie: { flip: 0, shove: 0 },
  kickflip: { flip: 1, shove: 0 },
  heelflip: { flip: -1, shove: 0 },
  'pop-shove-it': { flip: 0, shove: -180 },
  'varial-flip': { flip: 1, shove: -180 },
};

export const hasMotion = (trickId: string) => trickId in MOTIONS;

/** Durée d'un cycle complet à vitesse 1 (s) : élan, pop, vol, réception, roulage. */
export const MOTION_CYCLE = 2.2;
/** Demi-longueur de la planche, en unités de la scène (sert au pivot du pop). */
export const BOARD_HALF = 1;

// Découpage du cycle (fractions de 0 à 1).
const POP = 0.3; // le tail frappe le sol
const LAND = 0.68; // retour au sol
const SPIN_START = 0.34; // le flip et le shove commencent juste après le pop
const SPIN_END = 0.6; // et finissent avant la réception
const HEIGHT = 0.9; // hauteur max du vol
const POP_PITCH = (24 * Math.PI) / 180; // nose relevé au pop
/** Distance parcourue par cycle (défilement du sol). */
export const MOTION_ROLL = 1.4;

export interface Pose {
  /** Hauteur du centre de la planche au-dessus du sol. */
  y: number;
  /** Bascule nose/tail (rotation autour de z) : + nose en l'air. */
  pitch: number;
  /** Rotation autour de l'axe long (rotation autour de x). */
  flip: number;
  /** Rotation à plat (rotation autour de y). */
  shove: number;
  /** Décalage du sol sous la planche, pour donner la vitesse (unités, croissant). */
  travel: number;
  /** Vrai pendant le vol (ombre plus petite). */
  airborne: boolean;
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

  // Vol : parabole entre le pop et la réception.
  const air = (t - POP) / (LAND - POP);
  const airborne = air > 0 && air < 1;
  const flight = airborne ? HEIGHT * Math.sin(Math.PI * air) : 0;

  // Bascule : le nose monte d'un coup au pop, le pied avant le ramène à plat en l'air.
  let pitch = 0;
  if (t >= POP - 0.04 && t < POP) pitch = POP_PITCH * smooth((t - (POP - 0.04)) / 0.04);
  else if (airborne) pitch = POP_PITCH * (1 - smooth(air / 0.45));
  pitch *= popSign;

  // Au pop, la planche pivote sur son tail (ou son nose) posé au sol.
  const pivotLift = BOARD_HALF * Math.sin(Math.abs(pitch));
  const y = Math.max(flight, pivotLift);

  const spin = smooth((t - SPIN_START) / (SPIN_END - SPIN_START));
  return {
    y,
    pitch,
    flip: motion.flip * 2 * Math.PI * spin,
    shove: ((motion.shove * Math.PI) / 180) * spin,
    travel: dir * MOTION_ROLL * t,
    airborne,
  };
}
