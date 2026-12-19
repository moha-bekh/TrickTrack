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
  /** Tours autour de l'axe long : + kickflip (le bord côté orteils monte, la planche roule vers les talons), − heelflip. */
  flip?: number;
  /** Rotation à plat, en degrés : − backside, + frontside. Pour un pivot : angle de chaque pivot. */
  shove?: number;
  /**
   * pop (défaut) : ollie et dérivés. manual : en équilibre sur deux roues, sans pop.
   * pivot : nose levé, la planche tourne sur les roues arrière, à l'arrêt. tictac : petits pivots alternés en roulant.
   * tailstop : le tail frotte au sol et arrête la planche. caveman : la planche tenue à la main est lâchée au sol.
   * grind / slide : sur un muret (50-50 sur les trucks, boardslide sur le plateau).
   */
  kind?: 'pop' | 'manual' | 'pivot' | 'tictac' | 'tailstop' | 'caveman' | 'grind' | 'slide' | 'bodyvarial' | RampKind;
  /** La rotation à plat dure tout le vol (180 : planche et rider tournent ensemble) au lieu d'un coup de pied. */
  slowSpin?: boolean;
  /** Manual sur les roues avant. */
  nose?: boolean;
  /** Hauteur du vol (défaut : ollie). */
  height?: number;
  /** Planche attrapée à la main (boneless) : pas de claquement du tail. */
  grab?: boolean;
}

/**
 * Tricks de rampe (mini-rampe vue de profil) :
 * dropin : départ du deck, tail sur le coping. rampturn : kickturn en haut du mur.
 * stall : les deux trucks sur le coping. rock : le milieu de la planche bascule sur le coping
 * (shove : demi-tour pour redescendre en avant ; sans shove, on redescend en fakie).
 */
export type RampKind = 'dropin' | 'rampturn' | 'stall' | 'rock';
const RAMP_KINDS: string[] = ['dropin', 'rampturn', 'stall', 'rock'];
export const usesRamp = (m: Motion) => !!m.kind && RAMP_KINDS.includes(m.kind);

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
  'body-varial': { kind: 'bodyvarial', shove: -180 },
  'drop-in': { kind: 'dropin' },
  kickturn: { kind: 'rampturn', shove: -180 },
  '50-50-stall': { kind: 'stall', shove: 90 },
  'axle-stall': { kind: 'stall', shove: -90 },
  'rock-and-roll': { kind: 'rock', shove: -180 },
  'rock-to-fakie': { kind: 'rock' },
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

/** Défilement du sol par cycle (les joints du rendu en dépendent) : un pied posé par terre recule d'autant. */
export const GROUND_PER_CYCLE = 2.2;

/** Durée d'un cycle complet à vitesse 1 (s) : élan, pop, vol, réception, roulage. */
export const MOTION_CYCLE = 1.9;
/** Distance parcourue par cycle (défilement du sol). */
export const MOTION_ROLL = 1.4;

/** Muret (curb) des grinds et slides : bloc de béton de 12 × 16 cm, cornière en métal sur l'arête, côté orteils. */
export const CURB_Z = 0.8;
export const CURB_H = 0.3;
export const CURB_W = 0.4;
/** Arête du muret côté planche : le 50-50 s'y fait. */
export const CURB_EDGE = CURB_Z - CURB_W / 2;
export const usesCurb = (m: Motion) => m.kind === 'grind' || m.kind === 'slide';
/** Un trick de rampe dure plus longtemps qu'un trick à plat (montée, figure, descente). */
export const cycleLength = (m: Motion) => MOTION_CYCLE * (usesRamp(m) ? 2.2 : 1);

/** Mini-rampe : deux murs face à face (le droit en +x), fond plat entre les deux, centré en 0. */
export const RAMP_R = 2.2; // rayon de la courbe, 89 cm : le mur fait aussi 89 cm de haut
export const RAMP_FLAT = 1.2; // demi-longueur du fond plat
export const RAMP_DECK = 1.4;
export const RAMP_W = 2.8;
/** Coping : tube de 6 cm au sommet du mur, qui dépasse un peu dans la courbe. */
export const COPING_R = 0.074;
export const COPING_X = RAMP_FLAT + RAMP_R - 0.03;
export const COPING_Y = RAMP_R - 0.02;
const COPING_TOP = COPING_Y + COPING_R;
/** Sur la courbe, les roues sont plus près de la surface que le centre : on remonte la planche d'autant. */
const SAG = RAMP_R - Math.sqrt(RAMP_R ** 2 - TRUCK_X ** 2);
/** Bascule en rock : milieu sur le coping, roues avant sur le deck. */
const ROCK_PITCH = 0.27;
/** Dessous du corps de truck, depuis le centre du plateau (stall : il repose sur le coping). */
const HANGER_BOTTOM = -RIDE_HEIGHT + WHEEL_R - 0.02;
/**
 * 50-50 : les corps de trucks frottent sur l'arête, roues intérieures au-dessus du muret, roues extérieures dans le vide.
 * La planche penche vers l'extérieur juste assez pour que les roues intérieures passent au-dessus du dessus.
 */
const GRIND_LEAN = -Math.atan((WHEEL_R - 0.02) / WHEEL_Z);
export const GRIND_Z = CURB_EDGE - HANGER_BOTTOM * Math.sin(GRIND_LEAN);
export const GRIND_Y = CURB_H - HANGER_BOTTOM * Math.cos(GRIND_LEAN);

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
/** Body varial : le rider quitte la planche, tourne, retombe. */
const BODY_UP = 0.3;
const BODY_DOWN = 0.62;
/** Caveman : saut du rider, puis réception sur la planche lâchée sous lui. */
const CAVE_JUMP = 0.2;
const CAVE_LAND = 0.52;
/** Boneless : pied avant posé au sol, puis remonté sur la planche en l'air. */
const BONE_PLANT = 0.2;
const BONE_LIFT = 0.36;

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
  /** Pente de la surface (rampe) : bascule du plan de roulage autour de z, appliquée après tout le reste. */
  slope: number;
  /**
   * Orientation du rider, à plat (radians, comme shove). Elle suit la planche quand il tourne avec (180, pivots),
   * reste fixe quand la planche tourne seule sous lui (shove-it), et tourne seule en body varial.
   */
  rider: number;
  /** Opacité (fondu en début et fin de cycle quand la boucle ne peut pas se refermer). */
  fade: number;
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
  const base = { flip: 0, shove: 0, travel, x: 0, z: 0, floor: 0, slope: 0, rider: 0, fade: 1 };
  const flat = (pitch: number, extra: Partial<Pose> = {}): Pose => {
    const y = groundedHeight(pitch);
    return { ...base, y, pitch, lift: 0, rider: extra.shove ?? 0, ...extra };
  };

  if (usesRamp(motion)) return rampPose(motion, u, stance);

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
      // Planche tenue à la main côté talons (nose en l'air, grip vers le rider), lâchée sous les pieds, puis on roule.
      const fall = smooth((t - 0.28) / 0.17);
      const held = 1 - fall;
      const drop = clamp01((t - 0.28) / 0.17);
      const y = Math.max(RIDE_HEIGHT, lerp(0.95 + 0.03 * Math.sin(t * 14), RIDE_HEIGHT, drop * drop));
      // Fondu : la planche réapparaît dans les mains au cycle suivant.
      const fade = smooth(t / 0.06) * (1 - smooth((t - 0.9) / 0.08));
      // Le rider est debout, saute, et ne roule qu'une fois retombé sur la planche.
      const roll = dir * MOTION_ROLL * Math.max(0, t - CAVE_LAND) * (1 + CAVE_LAND);
      return { ...base, travel: roll, y, pitch: popSign * 0.5 * held, flip: -0.45 * held, z: -0.42 * held, lift: y - RIDE_HEIGHT, fade };
    }
    case 'grind':
    case 'slide': {
      // Ollie sur le muret, glisse dessus, puis redescend du même côté.
      // 50-50 : sur l'arête, trucks dessus. Boardslide : en travers, le plateau sur le dessus, un truck de chaque côté.
      const slide = motion.kind === 'slide';
      const on = slide ? CURB_H + DECK_THICK / 2 : GRIND_Y;
      const zOn = slide ? CURB_Z : GRIND_Z;
      const lean = slide ? 0 : GRIND_LEAN;
      const turn = deg(motion.shove ?? 0);
      const pose = (j: { k: number; y: number }, k: number, pitch: number, onCurb: boolean): Pose => {
        const floor = onCurb ? CURB_H : 0;
        const y = Math.max(j.y, onCurb ? on : groundedHeight(pitch));
        return { ...base, y, pitch, flip: lean * k, shove: turn * k, rider: turn * k, z: zOn * k, floor, lift: y - floor - RIDE_HEIGHT };
      };
      if (t < 0.6) {
        const j = hop(t, 0.22, 0.42, RIDE_HEIGHT, on, 0.55, popSign);
        return pose(j, j.k, j.pitch, j.k > 0.5);
      }
      const j = hop(t, 0.7, 0.86, on, RIDE_HEIGHT, 0.3, popSign, slide);
      return pose(j, 1 - j.k, slide ? 0 : j.pitch, j.k < 0.5);
    }
    case 'bodyvarial': {
      // La planche roule, le rider saute et fait un demi-tour au-dessus d'elle : il retombe dans l'autre sens.
      const spin = smooth((t - BODY_UP) / (BODY_DOWN - BODY_UP));
      return flat(0, { shove: 0, rider: deg(motion.shove ?? 0) * (cycle + spin) });
    }
  }

  // Pop : le tail claque au sol, le pied avant ramène la planche à plat en l'air.
  const j = hop(t, POP, LAND, RIDE_HEIGHT, RIDE_HEIGHT, motion.height ?? HEIGHT, popSign, motion.grab);
  const y = Math.max(j.y, groundedHeight(j.pitch));
  const spin = motion.slowSpin ? smooth(j.air) : smooth((t - SPIN_START) / (SPIN_END - SPIN_START));
  // La rotation à plat continue d'un cycle à l'autre : après un shove-it, la planche reste retournée.
  const turn = deg(motion.shove ?? 0);
  const shove = turn * (cycle + spin);
  // 180 : le rider tourne avec la planche. Shove-it : il reste dans l'axe, et une planche retournée
  // a son nose sous le pied arrière : c'est lui qui claque, et le flip garde son sens vu du rider.
  const rider = motion.slowSpin ? shove : 0;
  const under = motion.slowSpin ? 1 : Math.round(Math.cos(turn * cycle));
  return {
    ...base,
    y,
    pitch: j.pitch * under,
    // Rotation autour de +x négative : le grip part côté talons (−z), comme sur un kickflip.
    flip: -(motion.flip ?? 0) * 2 * Math.PI * spin * under,
    shove,
    rider,
    lift: y - RIDE_HEIGHT,
  };
}

/* ── Rampe ───────────────────────────────────────────────────────────── */

/** Point de la surface à l'abscisse curviligne s depuis le centre du fond plat (s < 0 : mur gauche) et sa pente. */
function rampAt(s: number) {
  const sg = s < 0 ? -1 : 1;
  const m = Math.abs(s);
  if (m <= RAMP_FLAT) return { x: s, y: 0, a: 0 };
  const a = Math.min(Math.PI / 2, (m - RAMP_FLAT) / RAMP_R);
  return { x: sg * (RAMP_FLAT + RAMP_R * Math.sin(a)), y: RAMP_R * (1 - Math.cos(a)), a: sg * a };
}

/** Planche qui roule sur la rampe, centre en s. along / side : décalage dans le plan de roulage (pivot). */
function ride(s: number, heading: number, pitch = 0, along = 0, side = 0): Pose {
  const { x, y, a } = rampAt(s);
  const h = groundedHeight(pitch) + SAG * smooth(Math.abs(a) / 0.35);
  const c = Math.cos(a);
  const sn = Math.sin(a);
  return { x: x + c * along - sn * h, y: y + sn * along + c * h, z: side, slope: a, shove: heading, rider: heading, pitch, flip: 0, travel: 0, lift: 0, floor: 0, fade: 1 };
}

/** Pose figée hors de la courbe (deck, coping). */
const still = (x: number, y: number, heading: number, pitch = 0): Pose => ({ x, y, z: 0, slope: 0, shove: heading, rider: heading, pitch, flip: 0, travel: 0, lift: 0, floor: 0, fade: 1 });

/** Passage d'une pose à l'autre (k de 0 à 1), avec un petit arc vers le haut pour ne pas traverser le coping. */
function blend(p: Pose, q: Pose, k: number, arc = 0): Pose {
  const out = { ...p };
  for (const key of ['x', 'y', 'z', 'slope', 'shove', 'rider', 'pitch', 'flip', 'fade'] as const) out[key] = lerp(p[key], q[key], k);
  out.y += arc * Math.sin(Math.PI * k);
  return out;
}

/** Montée qui ralentit jusqu'à l'arrêt (s0 → s1 sur [a, b]), et descente qui accélère. */
const climb = (t: number, a: number, b: number, s0: number, s1: number) => lerp(s0, s1, Math.sin((Math.PI / 2) * clamp01((t - a) / (b - a))));
const descend = (t: number, a: number, b: number, s0: number, s1: number) => lerp(s0, s1, 1 - Math.cos((Math.PI / 2) * clamp01((t - a) / (b - a))));

/** Abscisse curviligne du point de la courbe à l'angle a. */
const atAngle = (a: number) => RAMP_FLAT + RAMP_R * a;

function rampPose(motion: Motion, u: number, stance: Stance): Pose {
  const t = ((u % 1) + 1) % 1;
  const cycle = Math.floor(u);
  const turn = deg(motion.shove ?? 0);
  const h0 = stance === 'fakie' ? Math.PI : 0;
  let p: Pose;
  // Demi-tour complet sur le mur : on redescend vers l'autre mur, où se fait le cycle suivant (rampe vue tournée).
  let total = 0;

  switch (motion.kind) {
    case 'dropin': {
      // Tail sur le coping, nose au-dessus du vide, puis la planche bascule dans la courbe et descend.
      const top = setupDropIn();
      const s1 = atAngle(1.3);
      if (t < 0.3) p = { ...top, pitch: top.pitch + 0.015 * Math.sin(t * 30) * smooth((t - 0.1) / 0.1) };
      else if (t < 0.42) p = blend(top, ride(s1, Math.PI), smooth((t - 0.3) / 0.12));
      else if (t < 0.62) p = ride(descend(t, 0.42, 0.62, s1, RAMP_FLAT), Math.PI);
      // Traverse le fond plat et remonte un peu le mur d'en face, en s'effaçant.
      else p = ride(climb(t, 0.62, 0.98, RAMP_FLAT, -atAngle(0.7)), Math.PI);
      p.fade = smooth(t / 0.06) * (1 - smooth((t - 0.86) / 0.1));
      break;
    }
    case 'rampturn': {
      // Monte, kickturn sur les roues arrière, redescend.
      total = turn;
      const sTop = atAngle(1.0);
      const pivotX = -TRUCK_X * Math.cos(h0);
      const k = smooth((t - 0.42) / 0.18);
      const off = pivotAround(pivotX, turn * k);
      const pitch = PIVOT_PITCH * bump(t, 0.4, 0.62, 0.05);
      if (t < 0.4) p = ride(climb(t, 0, 0.4, 0, sTop), h0);
      else if (t < 0.62) p = ride(sTop, h0 + turn * k, pitch, off.x, off.z);
      else p = ride(descend(t, 0.62, 1, sTop + off.x, 0), h0 + turn);
      break;
    }
    case 'stall': {
      // Monte, quart de tour pour poser les deux trucks sur le coping, tient, quart de tour pour redescendre.
      total = 2 * turn;
      const sUp = atAngle(1.22);
      const sit = still(COPING_X, COPING_TOP - HANGER_BOTTOM, turn);
      const back = ride(sUp, 2 * turn);
      if (t < 0.32) p = ride(climb(t, 0, 0.32, 0, sUp), 0);
      else if (t < 0.44) p = blend(ride(sUp, 0), sit, smooth((t - 0.32) / 0.12), 0.18);
      else if (t < 0.6) p = { ...sit, pitch: 0.02 * Math.sin((t - 0.44) * 40) };
      else if (t < 0.72) p = blend(sit, back, smooth((t - 0.6) / 0.12), 0.12);
      else p = ride(descend(t, 0.72, 1, sUp, 0), 2 * turn);
      break;
    }
    default: {
      // Rock : roues avant par-dessus le coping, le milieu de la planche bascule dessus, puis on rentre dans la courbe.
      total = turn;
      const sUp = atAngle(1.25);
      const rock = still(COPING_X + 0.04, COPING_TOP + DECK_THICK / 2 + 0.005, 0, ROCK_PITCH);
      const lifted = { ...rock, pitch: ROCK_PITCH + 0.3 };
      const out = ride(sUp, turn);
      const returnFakie = !turn;
      if (t < 0.3) p = ride(climb(t, 0, 0.3, 0, sUp), 0);
      else if (t < 0.4) p = blend(ride(sUp, 0), rock, smooth((t - 0.3) / 0.1), 0.2);
      else if (t < 0.5) p = { ...rock, pitch: ROCK_PITCH - 0.04 * bump(t, 0.42, 0.48, 0.02) };
      else if (t < 0.56) p = blend(rock, lifted, smooth((t - 0.5) / 0.06));
      else if (t < 0.68) p = blend(lifted, out, smooth((t - 0.56) / 0.12), 0.08);
      else if (!returnFakie) p = ride(descend(t, 0.68, 1, sUp, 0), turn);
      else {
        // Rock to fakie : redescend en fakie, remonte un peu le mur d'en face, revient au centre en avant.
        const sL = -atAngle(0.6);
        const s = t < 0.8 ? descend(t, 0.68, 0.8, sUp, 0) : t < 0.9 ? climb(t, 0.8, 0.9, 0, sL) : descend(t, 0.9, 1, sL, 0);
        p = ride(s, 0);
      }
    }
  }

  p = settle(p);
  // Cycle suivant sur l'autre mur : toute la scène tournée d'un demi-tour (ou plusieurs).
  const r = total * cycle;
  if (r) {
    const c = Math.round(Math.cos(r));
    p = { ...p, x: p.x * c, z: p.z * c, slope: p.slope * c, shove: p.shove + r, rider: p.rider + r };
  }
  return p;
}

/* ── Contact avec la rampe ───────────────────────────────────────────── */

/** Points de la planche qui peuvent toucher : dessous du plateau (bords et milieu), tour des roues. */
const SAMPLES: [number, number, number][] = [];
for (let i = 0; i <= 20; i++) {
  const x = -BOARD_HALF * 0.98 + (1.96 * BOARD_HALF * i) / 20;
  for (const z of [-0.8, 0, 0.8]) SAMPLES.push([x, kick(x) - DECK_THICK / 2, (z * BOARD_WIDTH) / 2]);
}
for (const x of [-TRUCK_X, TRUCK_X])
  for (const z of [-WHEEL_Z, WHEEL_Z])
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * 2 * Math.PI;
      SAMPLES.push([x + WHEEL_R * Math.cos(a), -RIDE_HEIGHT + WHEEL_R + WHEEL_R * Math.sin(a), z]);
    }

/** Point de la planche (repère planche) dans le décor, sans la translation : flip, bascule, shove, puis pente. */
function orient(p: Pose, [x0, y0, z0]: [number, number, number]): [number, number] {
  let [x, y, z] = [x0, y0, z0];
  let c = Math.cos(p.flip);
  let s = Math.sin(p.flip);
  [y, z] = [y * c - z * s, y * s + z * c];
  c = Math.cos(p.pitch);
  s = Math.sin(p.pitch);
  [x, y] = [x * c - y * s, x * s + y * c];
  c = Math.cos(p.shove);
  s = Math.sin(p.shove);
  x = x * c + z * s;
  c = Math.cos(p.slope);
  s = Math.sin(p.slope);
  return [x * c - y * s, x * s + y * c];
}

/** Profondeur d'un point dans la rampe (fond, courbes, decks, copings) ; 0 s'il est dehors. */
function rampDepth(px: number, py: number): number {
  const x = Math.abs(px);
  let d = Math.max(0, COPING_R - Math.hypot(x - COPING_X, py - COPING_Y));
  if (py < 0 && x < RAMP_FLAT + RAMP_R) d = Math.max(d, -py);
  if (x > RAMP_FLAT && x < RAMP_FLAT + RAMP_R && py >= 0 && py < RAMP_R) d = Math.max(d, Math.hypot(x - RAMP_FLAT, py - RAMP_R) - RAMP_R);
  if (x >= RAMP_FLAT + RAMP_R && py < RAMP_R) d = Math.max(d, Math.min(RAMP_R - py, x - (RAMP_FLAT + RAMP_R)));
  return d;
}

/**
 * Sort la planche de la rampe si un de ses points y est entré : on la soulève le long de sa propre normale
 * (perpendiculaire au plateau), juste assez. C'est ce qui se passe en vrai : les roues se posent sur la surface,
 * la planche passe par-dessus le coping au lieu de le traverser.
 */
function settle(p: Pose): Pose {
  const pts = SAMPLES.map((pt) => orient(p, pt));
  const [ux, uy] = orient(p, [0, 1, 0]);
  const deepest = (k: number) => {
    let d = 0;
    for (const [px, py] of pts) d = Math.max(d, rampDepth(px + p.x + ux * k, py + p.y + uy * k));
    return d;
  };
  const OK = 0.002;
  if (deepest(0) < OK) return p;
  let lo = 0;
  let hi = 0.04;
  while (deepest(hi) >= OK && hi < 2) [lo, hi] = [hi, hi + 0.04];
  for (let i = 0; i < 7; i++) {
    const mid = (lo + hi) / 2;
    if (deepest(mid) < OK) hi = mid;
    else lo = mid;
  }
  return { ...p, x: p.x + ux * hi, y: p.y + uy * hi };
}

/** Drop in, au départ : heading demi-tour (nose vers la rampe), bout du tail posé sur le deck juste derrière le coping. */
function setupDropIn(): Pose {
  // La planche repose sur le coping (dessous, au niveau du truck arrière) et sur le bout du tail.
  const pitch = 0.5;
  const c = Math.cos(pitch);
  const s = Math.sin(pitch);
  // Bout du tail (repère planche, x = −1), une fois la planche basculée puis tournée d'un demi-tour.
  const tx = -BOARD_HALF;
  const ty = kick(BOARD_HALF) - DECK_THICK / 2;
  const wx = -(tx * c - ty * s);
  const wy = tx * s + ty * c;
  return still(COPING_X + 0.16 - wx, RAMP_R - wy, Math.PI, pitch);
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

/**
 * Pieds arrière et avant à l'instant u. Nollie : les rôles s'inversent sur la longueur (pop du pied avant sur le nose).
 * Le pied qui glisse remonte vers le bout opposé au pop pendant la montée, comme sur une vraie planche.
 */
export function feetPose(motion: Motion, u: number, stance: Stance = 'regular'): { back: Foot; front: Foot } {
  // back : le pied qui pop (sur le tail ; sur le nose en nollie). front : celui qui glisse et guide la planche.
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
  if (motion.kind === 'pivot' || motion.kind === 'tictac' || motion.kind === 'tailstop' || usesRamp(motion)) return done();
  /**
   * Pied hors de la planche, placé dans le décor : (x, z) au sol, `h` au-dessus du sol.
   * Converti dans le repère du pied décollé (centré sur la planche, sans sa bascule).
   */
  const board = boardPose(motion, u, stance);
  const place = (f: Foot, x: number, z: number, h: number) => {
    f.x = x - board.x;
    f.z = z - board.z;
    f.rise = h - board.y - DECK_THICK / 2 - kick(f.x);
  };

  if (motion.kind === 'caveman') {
    // Debout par terre, planche à la main ; il saute, la lâche sous lui et retombe dessus (pieds au-dessus des vis).
    back.x = -0.45;
    front.x = 0.3;
    const top = RIDE_HEIGHT + DECK_THICK / 2;
    const k = clamp01((t - CAVE_JUMP) / (CAVE_LAND - CAVE_JUMP));
    const h = lerp(0, top, smooth(k)) + 0.5 * Math.sin(Math.PI * k);
    for (const f of [back, front]) {
      f.off = 1 - smooth((t - CAVE_LAND) / 0.04);
      place(f, f.x, 0, h);
    }
    return done();
  }
  if (motion.grab) {
    // Boneless : le pied avant descend se poser par terre côté orteils, le rider saute dessus en attrapant la planche,
    // le pied revient sur la planche en l'air, réception à deux pieds. Le pied posé recule avec le sol.
    const gx = 0.3;
    const gz = 0.5;
    const drift = (k: number) => -GROUND_PER_CYCLE * Math.max(0, Math.min(t, BONE_LIFT) - k);
    const out = smooth((t - 0.08) / (BONE_PLANT - 0.08));
    const home = smooth((t - BONE_LIFT) / 0.2);
    front.off = smooth((t - 0.06) / 0.03) * (1 - smooth((t - 0.58) / 0.06));
    const sx = gx + drift(BONE_PLANT);
    const step = 0.14 * Math.sin(Math.PI * out);
    // Du dessus du plateau jusqu'au sol, puis retour au-dessus des vis (repère du pied décollé).
    place(front, lerp(FRONT_X, sx, out), lerp(0, gz, out), lerp(board.y + DECK_THICK / 2, 0, out) + step);
    front.x = lerp(front.x, FRONT_X, home);
    front.z = lerp(front.z, 0, home);
    front.rise = lerp(front.rise, 0, home) + 0.2 * Math.sin(Math.PI * home);
    front.turn = lerp(FRONT_TURN, 0.2, out * (1 - home));
    return done();
  }
  if (motion.kind === 'bodyvarial') {
    // Les deux pieds quittent la planche ensemble ; le rider tourne au-dessus (voir Pose.rider).
    const off = bump(t, BODY_UP - 0.02, BODY_DOWN, 0.04);
    for (const f of [back, front]) {
      f.off = off;
      f.rise = 0.3 * Math.sin(Math.PI * clamp01((t - (BODY_UP - 0.02)) / (BODY_DOWN + 0.04 - BODY_UP)));
    }
    return done();
  }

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
