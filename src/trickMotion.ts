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
  flip?: number;
  /** Rotation à plat, en degrés : − backside, + frontside. Pour un pivot : angle de chaque pivot. */
  shove?: number;
  /**
   * pop (défaut) : ollie et dérivés. manual : en équilibre sur deux roues, sans pop.
   * pivot : nose levé, la planche tourne sur les roues arrière, à l'arrêt. tictac : petits pivots alternés en roulant.
   * tailstop : le tail frotte au sol et arrête la planche. caveman : la planche tenue à la main est lâchée au sol.
   * grind / slide : sur un muret (50-50 sur les trucks, boardslide sur le plateau).
   */
  kind?: 'pop' | 'manual' | 'pivot' | 'tictac' | 'tailstop' | 'caveman' | 'grind' | 'slide';
  /** La rotation à plat dure tout le vol (180 : planche et rider tournent ensemble) au lieu d'un coup de pied. */
  slowSpin?: boolean;
  /** Manual sur les roues avant. */
  nose?: boolean;
  /** Hauteur du vol (défaut : ollie). */
  height?: number;
  /** Planche attrapée à la main (boneless) : pas de claquement du tail. */
  grab?: boolean;
}

/** Tricks animés. Absent de la table : pas d'animation sur la fiche. */
export const MOTIONS: Record<string, Motion> = {
  ollie: {},
  kickflip: { flip: 1 },
  heelflip: { flip: -1 },
  'pop-shove-it': { shove: -180 },
  'varial-flip': { flip: 1, shove: -180 },
  'fs-shove-it': { shove: 180 },
  '360-shove-it': { shove: -360 },
  'bs-180': { shove: -180, slowSpin: true },
  'fs-180': { shove: 180, slowSpin: true },
  manual: { kind: 'manual' },
  'nose-manual': { kind: 'manual', nose: true },
  'kickturn-backside': { kind: 'pivot', shove: -90 },
  'kickturn-frontside': { kind: 'pivot', shove: 90 },
  'pivot-bs-180': { kind: 'pivot', shove: -180 },
  'pivot-fs-180': { kind: 'pivot', shove: 180 },
  'tic-tac': { kind: 'tictac' },
  'tail-stop': { kind: 'tailstop' },
  popcorn: { height: 0.45 },
  boneless: { grab: true, height: 1 },
  caveman: { kind: 'caveman' },
  '50-50-grind': { kind: 'grind' },
  boardslide: { kind: 'slide', shove: -90 },
};

export const hasMotion = (trickId: string) => trickId in MOTIONS;

/* ── Géométrie de la planche (partagée avec le rendu) ─────────────────── */

/*
 * Échelle réelle : 1 unité = 40,5 cm (planche de 81 cm, 8,25 pouces de large).
 * Empattement 36 cm, roues de 55 mm × 32 mm, trucks bas de 45 mm, plateau de 13 mm.
 */
/** Demi-longueur de la planche. */
export const BOARD_HALF = 1;
export const BOARD_WIDTH = 0.52;
/** Début des kicktails, depuis le centre. */
export const KICK_START = 0.53;
/** Pente des kicktails (hauteur gagnée par unité de longueur). */
export const KICK_SLOPE = 0.35;
export const DECK_THICK = 0.032;
/** Position des trucks, depuis le centre (empattement 36 cm). */
export const TRUCK_X = 0.445;
/** Roue de 55 mm de diamètre, 32 mm de large. */
export const WHEEL_R = 0.068;
export const WHEEL_W = 0.079;
/** Écart des roues : leur face extérieure arrive au bord du plateau, sans dépasser. */
export const WHEEL_Z = BOARD_WIDTH / 2 - WHEEL_W / 2;
/** Hauteur du centre du plateau quand les quatre roues sont au sol : demi-plateau + truck bas (45 mm) + roue. */
export const RIDE_HEIGHT = DECK_THICK / 2 + 0.112 + WHEEL_R;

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
export const MOTION_CYCLE = 1.9;
/** Distance parcourue par cycle (défilement du sol). */
export const MOTION_ROLL = 1.4;

/** Muret (curb) des grinds et slides : parallèle à la trajectoire, côté orteils. */
export const CURB_Z = 0.85;
export const CURB_H = 0.3;
export const CURB_W = 0.5;
export const usesCurb = (m: Motion) => m.kind === 'grind' || m.kind === 'slide';

const POP = 0.3; // le tail frappe le sol
const LAND = 0.68; // retour au sol
const SPIN_START = 0.34; // un flip ou un shove commence juste après le pop
const SPIN_END = 0.6; // et finit avant la réception
const HEIGHT = 0.9; // hauteur max du vol
/** Bascule au pop : assez pour que le tail touche le sol (voir lowestContact). */
export const POP_PITCH = (34 * Math.PI) / 180;
const MANUAL_PITCH = (11 * Math.PI) / 180;
const PIVOT_PITCH = (13 * Math.PI) / 180;
const GRAB_PITCH = (14 * Math.PI) / 180;
const deg = (d: number) => (d * Math.PI) / 180;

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
  /** Décalage du centre dans le plan du sol (pivot sur un truck, montée sur le muret). */
  x: number;
  z: number;
  /** Hauteur de la surface sous la planche (0 au sol, CURB_H sur le muret). */
  floor: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => {
  const x = clamp01(v);
  return x * x * (3 - 2 * x);
};

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** Petite bosse 0 → 1 → 0 entre a et b, montée et descente en `ramp`. */
const bump = (t: number, a: number, b: number, ramp = 0.05) => smooth((t - a) / ramp) * (1 - smooth((t - b) / ramp));

/** Un saut entre deux hauteurs de centre (sol → muret, muret → sol) : vol, bascule du pop, avancement 0 → 1. */
function hop(t: number, pop: number, land: number, from: number, to: number, height: number, popSign: number, grab = false) {
  const air = (t - pop) / (land - pop);
  const airborne = air > 0 && air < 1;
  let pitch = 0;
  if (grab) pitch = airborne ? GRAB_PITCH * Math.sin(Math.PI * air) : 0;
  else if (t >= pop - 0.03 && t < pop) pitch = POP_PITCH * smooth((t - (pop - 0.03)) / 0.03);
  else if (airborne) pitch = POP_PITCH * (1 - smooth(air / 0.35));
  const k = smooth(air);
  const y = lerp(from, to, k) + (airborne ? height * Math.sin(Math.PI * air) : 0);
  return { air, k, y, pitch: pitch * popSign };
}

/**
 * Décalage du centre pour que le point (px, 0, 0) de la planche reste fixe quand elle tourne de `h` à plat.
 * `atOrigin` : ce point est placé à l'origine (pivots enchaînés : la planche tourne sur place, sans sortir du cadre).
 */
const pivotAround = (px: number, h: number, atOrigin = false) => ({ x: (atOrigin ? 0 : px) - px * Math.cos(h), z: px * Math.sin(h) });

/** Avancement 0 → 1 sur le cycle à partir d'un profil de vitesse (intégré une fois). */
function profile(speed: (t: number) => number): (t: number) => number {
  const N = 400;
  const acc = [0];
  for (let i = 1; i <= N; i++) acc.push(acc[i - 1] + speed((i - 0.5) / N));
  const total = acc[N];
  return (t) => {
    const f = clamp01(t) * N;
    const i = Math.floor(f);
    return i >= N ? 1 : (acc[i] + (acc[i + 1] - acc[i]) * (f - i)) / total;
  };
}
/** Tail stop : poussée, roulage, le tail frotte et freine, arrêt. */
const TAILSTOP_TRAVEL = profile((t) => smooth(t / 0.15) * (1 - smooth((t - 0.4) / 0.32)));

const TICS: [number, number, number, number][] = [
  // début, fin, cap de départ, cap d'arrivée (degrés)
  [0.08, 0.24, 0, 28],
  [0.4, 0.6, 28, -28],
  [0.76, 0.92, -28, 0],
];

/**
 * Pose de la planche à l'instant `u` du cycle (0 ≤ u < 1).
 * Nollie : le pop se fait sur le nose (bascule inversée). Fakie : la planche roule tail devant.
 * Switch : même planche qu'en regular, rider en miroir (voir mirrored).
 */
export function boardPose(motion: Motion, u: number, stance: Stance = 'regular'): Pose {
  const t = ((u % 1) + 1) % 1;
  const cycle = Math.floor(u);
  const popSign = stance === 'nollie' ? -1 : 1;
  // Fakie : la planche recule, tail devant. Switch : elle avance nose devant, c'est le rider qui est inversé (miroir).
  const dir = stance === 'fakie' ? -1 : 1;
  const travel = dir * MOTION_ROLL * t;
  const base = { flip: 0, shove: 0, travel, x: 0, z: 0, floor: 0 };
  const flat = (pitch: number, extra: Partial<Pose> = {}): Pose => {
    const y = groundedHeight(pitch);
    return { ...base, y, pitch, lift: 0, ...extra };
  };

  switch (motion.kind) {
    case 'manual': {
      // Le nose (ou le tail) se lève, la planche tient sur deux roues avec de petites corrections, puis retombe.
      const up = smooth((t - 0.22) / 0.08) * (1 - smooth((t - 0.8) / 0.06));
      const wobble = Math.sin(t * Math.PI * 10) * 0.12 * up;
      return flat(popSign * (motion.nose ? -1 : 1) * MANUAL_PITCH * (up + wobble * (up > 0.98 ? 1 : 0)));
    }
    case 'pivot': {
      // À l'arrêt : nose levé, la planche tourne sur le truck arrière. Les tours s'enchaînent d'un cycle à l'autre.
      const pitch = popSign * PIVOT_PITCH * bump(t, 0.2, 0.75, 0.08);
      const h = deg(motion.shove ?? 0) * (cycle + smooth((t - 0.3) / 0.4));
      return flat(pitch, { travel: 0, shove: h, ...pivotAround(-popSign * TRUCK_X, h, true) });
    }
    case 'tictac': {
      // En roulant : petits pivots gauche-droite sur le truck arrière, nose levé à chaque pivot.
      let h = 0;
      let up = 0;
      for (const [a, b, from, to] of TICS) {
        if (t >= a) h = deg(lerp(from, to, smooth((t - a) / (b - a))));
        up = Math.max(up, bump(t, a - 0.02, b, 0.04));
      }
      return flat(popSign * PIVOT_PITCH * up, { shove: h, ...pivotAround(-popSign * TRUCK_X, h) });
    }
    case 'tailstop': {
      // Le tail descend au sol et frotte jusqu'à l'arrêt, puis le nose redescend.
      const pitch = popSign * POP_PITCH * bump(t, 0.36, 0.84, 0.06);
      return flat(pitch, { travel: dir * MOTION_ROLL * TAILSTOP_TRAVEL(t) });
    }
    case 'caveman': {
      // Planche tenue à la main (nose en l'air, penchée), lâchée sous les pieds, puis on roule.
      const fall = smooth((t - 0.28) / 0.17);
      const held = 1 - fall;
      const drop = clamp01((t - 0.28) / 0.17);
      const y = Math.max(RIDE_HEIGHT, lerp(0.95 + 0.03 * Math.sin(t * 14), RIDE_HEIGHT, drop * drop));
      return { ...base, y, pitch: popSign * 0.5 * held, flip: 0.4 * held, z: 0.35 * held, lift: y - RIDE_HEIGHT };
    }
    case 'grind':
    case 'slide': {
      // Ollie sur le muret, glisse dessus, puis redescend du même côté.
      const slide = motion.kind === 'slide';
      const on = slide ? CURB_H + DECK_THICK / 2 : CURB_H + RIDE_HEIGHT;
      const turn = deg(motion.shove ?? 0);
      if (t < 0.6) {
        const j = hop(t, 0.22, 0.42, RIDE_HEIGHT, on, 0.55, popSign);
        const floor = j.k > 0.5 ? CURB_H : 0;
        const y = Math.max(j.y, floor + (floor ? (slide ? DECK_THICK / 2 : RIDE_HEIGHT) : groundedHeight(j.pitch)));
        return { ...base, y, pitch: j.pitch, shove: turn * j.k, z: CURB_Z * j.k, floor, lift: y - floor - RIDE_HEIGHT };
      }
      const j = hop(t, 0.7, 0.86, on, RIDE_HEIGHT, 0.3, popSign, slide);
      const floor = j.k < 0.5 ? CURB_H : 0;
      const pitch = slide ? 0 : j.pitch;
      const y = Math.max(j.y, floor ? floor + (slide ? DECK_THICK / 2 : groundedHeight(pitch)) : groundedHeight(pitch));
      return { ...base, y, pitch, shove: turn * (1 - j.k), z: CURB_Z * (1 - j.k), floor, lift: y - floor - RIDE_HEIGHT };
    }
  }

  // Pop : le tail claque au sol, le pied avant ramène la planche à plat en l'air.
  const j = hop(t, POP, LAND, RIDE_HEIGHT, RIDE_HEIGHT, motion.height ?? HEIGHT, popSign, motion.grab);
  const y = Math.max(j.y, groundedHeight(j.pitch));
  const spin = motion.slowSpin ? smooth(j.air) : smooth((t - SPIN_START) / (SPIN_END - SPIN_START));
  return {
    ...base,
    y,
    pitch: j.pitch,
    flip: (motion.flip ?? 0) * 2 * Math.PI * spin,
    shove: deg(motion.shove ?? 0) * spin,
    lift: y - RIDE_HEIGHT,
  };
}

/* ── Pieds ───────────────────────────────────────────────────────────── */

/**
 * Le rendu est-il en miroir ? Un goofy est le reflet d'un regular (pied droit devant) ;
 * en switch, on ride dans la position inverse de la sienne.
 */
export const mirrored = (goofy: boolean, stance: Stance) => goofy !== (stance === 'switch');

/** Placement d'un pied : sur le plateau (repère de la planche), ou décollé au-dessus. */
export interface Foot {
  /** Position sur la planche : x le long (nose +), z en travers (orteils +). */
  x: number;
  z: number;
  /** Orientation de la chaussure, en radians, autour de la verticale : 0 = orteils côté orteils. */
  turn: number;
  /**
   * 0 : posé sur la planche, suit tous ses mouvements. 1 : décollé (la planche tourne seule sous lui),
   * il suit une planche fictive restée à plat et dans l'axe.
   */
  off: number;
  /** Hauteur au-dessus du plateau quand le pied est décollé. */
  rise: number;
}

/** Le tail, sous le pied arrière, et les vis avant, sous le pied avant. */
const BACK_X = -0.74;
const FRONT_X = 0.24;
/** Pied arrière presque en travers, pied avant tourné vers le nose. */
const BACK_TURN = 0.18;
const FRONT_TURN = 0.55;

/** Tricks où la planche part en l'air sans le rider (on voit ses pieds) ; sinon, pas de pieds. */
export const hasFeet = (m: Motion) => m.kind !== 'caveman' && !m.grab;

/**
 * Pieds arrière et avant à l'instant u. Nollie : les rôles s'inversent sur la longueur (pop du pied avant sur le nose).
 * Le pied qui glisse remonte vers le bout opposé au pop pendant la montée, comme sur une vraie planche.
 */
export function feetPose(motion: Motion, u: number, stance: Stance = 'regular'): { back: Foot; front: Foot } | null {
  // back : le pied qui pop (sur le tail ; sur le nose en nollie). front : celui qui glisse et guide la planche.
  if (!hasFeet(motion)) return null;
  const t = ((u % 1) + 1) % 1;
  const ends = stance === 'nollie' ? -1 : 1;
  const back: Foot = { x: BACK_X, z: 0, turn: BACK_TURN, off: 0, rise: 0 };
  const front: Foot = { x: FRONT_X, z: 0, turn: FRONT_TURN, off: 0, rise: 0 };
  const done = () => {
    for (const f of [back, front]) f.x *= ends;
    if (ends < 0) [back.turn, front.turn] = [-back.turn, -front.turn];
    return { back, front };
  };

  if (motion.kind === 'manual') {
    if (motion.nose) {
      front.x = 0.66;
      back.x = -0.1;
    } else {
      back.x = -0.6;
      front.x = 0.12;
    }
    return done();
  }
  if (motion.kind === 'pivot' || motion.kind === 'tictac' || motion.kind === 'tailstop') return done();

  // Glisse du pied avant pendant la montée d'un saut [pop, land] : vers le nose, puis retour aux vis.
  const slide = (pop: number, land: number) => {
    const k = smooth((t - pop) / ((land - pop) * 0.4)) * (1 - smooth((t - (pop + (land - pop) * 0.55)) / ((land - pop) * 0.45)));
    front.x = lerp(FRONT_X, 0.64, k);
    front.turn = lerp(FRONT_TURN, 0.95, k);
  };
  if (motion.kind === 'grind' || motion.kind === 'slide') {
    slide(0.22, 0.42);
    slide(0.7, 0.86);
    return done();
  }

  slide(POP, LAND);
  const flip = motion.flip ?? 0;
  const shove = motion.shove ?? 0;
  // Le rider saute au-dessus d'une planche qui tourne sans lui : flip, shove-it (pas le 180, où il tourne avec).
  if (flip || (shove && !motion.slowSpin)) {
    const off = smooth((t - (POP + 0.01)) / 0.05) * (1 - smooth((t - (SPIN_END - 0.03)) / 0.06));
    for (const f of [back, front]) {
      f.off = off;
      f.rise = 0.28 * off;
    }
    // Kickflip : le pied avant part en diagonale côté talons. Heelflip : côté orteils, avec le talon.
    if (flip) {
      const flick = smooth((t - POP) / 0.06) * (1 - smooth((t - (POP + 0.12)) / 0.12));
      front.z = -Math.sign(flip) * 0.32 * flick;
      front.x += 0.12 * flick;
    }
    // Shove-it : le pied arrière racle le tail vers l'arrière (côté talons en backside, orteils en frontside).
    if (shove && !flip) {
      const scoop = smooth((t - (POP - 0.01)) / 0.05) * (1 - smooth((t - (POP + 0.12)) / 0.12));
      back.z = Math.sign(shove) * 0.26 * scoop;
      back.x -= 0.1 * scoop;
    }
  }
  return done();
}
