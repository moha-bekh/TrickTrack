import { describe, expect, it } from 'vitest';
import { COPING_Y, GRIND_Y, GRIND_Z, CURB_H, DECK_THICK, kick, CURB_Z, MOTIONS, MOTION_ROLL, POP_PITCH, RIDE_HEIGHT, TRUCK_X, boardPose, feetPose, groundedHeight, hasMotion, lowestContact, mirrored } from './trickMotion';

const full = (rad: number) => rad / (2 * Math.PI);
const TAIL = 0;

describe('mouvement des tricks', () => {
  it('roule à plat, les quatre roues au sol, avant le pop et après la réception', () => {
    for (const u of [0, 0.1, 0.2, 0.8, 0.95]) {
      const p = boardPose(MOTIONS.kickflip, u);
      expect(p.y).toBeCloseTo(RIDE_HEIGHT);
      expect(p.pitch).toBe(0);
      expect(p.lift).toBeCloseTo(0);
    }
  });

  it('au pop, c’est le tail qui touche le sol, sans passer dessous', () => {
    expect(lowestContact(POP_PITCH)).toBe(TAIL);
    const pop = boardPose(MOTIONS.ollie, 0.2999);
    expect(pop.pitch).toBeCloseTo(POP_PITCH, 1);
    expect(pop.y).toBeCloseTo(groundedHeight(pop.pitch));
    expect(boardPose(MOTIONS.ollie, 0.2999, 'nollie').pitch).toBeLessThan(0);
  });

  it('un kickflip fait un tour complet, un heelflip un tour dans l’autre sens', () => {
    expect(full(boardPose(MOTIONS.kickflip, 0.7).flip)).toBeCloseTo(-1);
    expect(full(boardPose(MOTIONS.heelflip, 0.7).flip)).toBeCloseTo(1);
    expect(boardPose(MOTIONS.ollie, 0.7).flip).toBeCloseTo(0);
  });

  it('shove-its et 180 : demi-tour ou tour complet à plat, dans le bon sens', () => {
    expect(boardPose(MOTIONS['pop-shove-it'], 0.7).shove).toBeCloseTo(-Math.PI);
    expect(boardPose(MOTIONS['fs-shove-it'], 0.7).shove).toBeCloseTo(Math.PI);
    expect(boardPose(MOTIONS['360-shove-it'], 0.7).shove).toBeCloseTo(-2 * Math.PI);
    const v = boardPose(MOTIONS['varial-flip'], 0.7);
    expect(v.shove).toBeCloseTo(-Math.PI);
    expect(full(v.flip)).toBeCloseTo(-1);
  });

  it('un 180 tourne pendant tout le vol, un shove-it d’un coup', () => {
    const early = 0.5;
    expect(Math.abs(boardPose(MOTIONS['bs-180'], early).shove)).toBeLessThan(Math.abs(boardPose(MOTIONS['pop-shove-it'], early).shove));
    expect(boardPose(MOTIONS['bs-180'], 0.7).shove).toBeCloseTo(-Math.PI);
  });

  it('en manual, le nose monte et la planche reste posée sur ses roues arrière', () => {
    const p = boardPose(MOTIONS.manual, 0.5);
    expect(p.pitch).toBeGreaterThan(0);
    expect(p.y).toBeCloseTo(groundedHeight(p.pitch));
    expect(lowestContact(p.pitch)).toBe(2); // roue arrière
    expect(boardPose(MOTIONS.manual, 0.95).pitch).toBeCloseTo(0);
  });

  it('vole entre le pop et la réception, plus haut au milieu', () => {
    expect(boardPose(MOTIONS.ollie, 0.49).lift).toBeGreaterThan(boardPose(MOTIONS.ollie, 0.36).lift);
  });

  it('roule tail devant en fakie, nose devant en switch (rider en miroir)', () => {
    expect(boardPose(MOTIONS.ollie, 0.5).travel).toBeGreaterThan(0);
    expect(boardPose(MOTIONS.ollie, 0.5, 'fakie').travel).toBeLessThan(0);
    expect(boardPose(MOTIONS.ollie, 0.5, 'switch').travel).toBeGreaterThan(0);
    expect(mirrored(false, 'switch')).toBe(true);
    expect(mirrored(true, 'switch')).toBe(false);
    expect(mirrored(true, 'regular')).toBe(true);
  });

  it('pieds : restent sur la planche en ollie, la quittent pendant un kickflip', () => {
    expect(feetPose(MOTIONS.ollie, 0.45)!.back.off).toBe(0);
    const kf = feetPose(MOTIONS.kickflip, 0.45)!;
    expect(kf.back.off).toBeCloseTo(1);
    expect(feetPose(MOTIONS.kickflip, 0.75)!.front.off).toBe(0); // reposés à la réception
    // Kickflip côté talons, heelflip côté orteils.
    expect(feetPose(MOTIONS.kickflip, 0.33)!.front.z).toBeLessThan(0);
    expect(feetPose(MOTIONS.heelflip, 0.33)!.front.z).toBeGreaterThan(0);
  });

  it('pieds : en nollie, le pied avant est sur le nose', () => {
    expect(feetPose(MOTIONS.ollie, 0.1)!.back.x).toBeLessThan(-0.5);
    expect(feetPose(MOTIONS.ollie, 0.1, 'nollie')!.back.x).toBeGreaterThan(0.5);
  });

  it('caveman : debout par terre, saute, retombe sur la planche ; boneless : pied avant posé au sol', () => {
    const onGround = (id: string, u: number, f: 'back' | 'front') => {
      const p = boardPose(MOTIONS[id], u);
      const foot = feetPose(MOTIONS[id], u)[f];
      return foot.rise + p.y + DECK_THICK / 2 + kick(foot.x);
    };
    expect(onGround('caveman', 0.1, 'back')).toBeCloseTo(0);
    expect(onGround('caveman', 0.36, 'back')).toBeGreaterThan(0.4);
    expect(feetPose(MOTIONS.caveman, 0.7).back.off).toBe(0);
    const plant = feetPose(MOTIONS.boneless, 0.28).front;
    expect(plant.off).toBe(1);
    expect(plant.z).toBeGreaterThan(0.4); // à côté de la planche, côté orteils
    expect(onGround('boneless', 0.28, 'front')).toBeCloseTo(0);
    expect(feetPose(MOTIONS.boneless, 0.28).back.off).toBe(0); // le pied arrière reste sur le tail
    expect(feetPose(MOTIONS.boneless, 0.75).front.off).toBe(0);
  });

  it('ne connaît que les tricks de la table', () => {
    expect(hasMotion('kickflip')).toBe(true);
    expect(hasMotion('drop-in')).toBe(true);
    expect(hasMotion('mon-trick-perso')).toBe(false);
  });

  it('nose manual : en équilibre sur les roues avant', () => {
    expect(lowestContact(boardPose(MOTIONS['nose-manual'], 0.5).pitch)).toBe(3);
  });

  it('pivot : le truck arrière reste en place pendant que la planche tourne', () => {
    for (const u of [0.3, 0.5, 0.7, 1.5]) {
      const p = boardPose(MOTIONS['pivot-bs-180'], u);
      // Position du truck arrière (−TRUCK_X, 0, 0) après rotation à plat et décalage du centre : il reste à l'origine.
      const x = p.x - TRUCK_X * Math.cos(p.shove);
      const z = p.z + TRUCK_X * Math.sin(p.shove);
      expect(x).toBeCloseTo(0);
      expect(z).toBeCloseTo(0);
      expect(p.travel).toBe(0);
    }
    // Le cycle suivant repart de là où le précédent s'est arrêté : pas de saut.
    expect(boardPose(MOTIONS['pivot-bs-180'], 0.9999).shove).toBeCloseTo(boardPose(MOTIONS['pivot-bs-180'], 1).shove, 3);
  });

  it('tail stop : le tail frotte au sol et la planche s’arrête', () => {
    const m = MOTIONS['tail-stop'];
    expect(lowestContact(boardPose(m, 0.6).pitch)).toBe(TAIL);
    expect(boardPose(m, 0.8).travel).toBeCloseTo(boardPose(m, 0.95).travel, 3);
    expect(boardPose(m, 0.9999).travel).toBeCloseTo(MOTION_ROLL, 2); // la boucle du sol reste continue
  });

  it('50-50 : sur les trucks, en haut du muret, puis retour au sol', () => {
    const on = boardPose(MOTIONS['50-50-grind'], 0.55);
    // Sur l'arête : corps de trucks au niveau du dessus, roues extérieures dans le vide.
    expect(on.y).toBeCloseTo(GRIND_Y);
    expect(on.z).toBeCloseTo(GRIND_Z);
    expect(on.z).toBeLessThan(CURB_Z);
    expect(on.flip).toBeLessThan(0);
    expect(on.floor).toBe(CURB_H);
    const off = boardPose(MOTIONS['50-50-grind'], 0.95);
    expect(off.y).toBeCloseTo(RIDE_HEIGHT);
    expect(off.z).toBeCloseTo(0);
  });

  it('boardslide : en travers du muret, plateau dessus', () => {
    const p = boardPose(MOTIONS.boardslide, 0.55);
    expect(Math.abs(p.shove)).toBeCloseTo(Math.PI / 2);
    expect(p.y).toBeLessThan(CURB_H + RIDE_HEIGHT);
    expect(boardPose(MOTIONS.boardslide, 0.95).shove).toBeCloseTo(0);
  });

  it('caveman : lâchée de la main, la planche finit au sol', () => {
    expect(boardPose(MOTIONS.caveman, 0.1).y).toBeGreaterThan(0.8);
    expect(boardPose(MOTIONS.caveman, 0.7).y).toBeCloseTo(RIDE_HEIGHT);
  });

  it('la boucle se referme sans saut d’un cycle à l’autre (sauf fondu)', () => {
    const same = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 0.03;
    for (const [id, m] of Object.entries(MOTIONS)) {
      if (m.kind === 'dropin' || m.kind === 'caveman') continue;
      for (const stance of ['regular', 'fakie'] as const)
        for (const n of [1, 2]) {
          const a = boardPose(m, n - 1e-4, stance);
          const b = boardPose(m, n, stance);
          for (const k of ['x', 'y', 'z', 'slope'] as const) expect(Math.abs(a[k] - b[k]), `${id} ${stance} ${k}`).toBeLessThan(0.03);
          for (const k of ['shove', 'rider', 'pitch', 'flip'] as const) expect(same(a[k], b[k]), `${id} ${stance} ${k}`).toBe(true);
        }
    }
  });

  it('pop shove-it : la planche reste retournée, le pied arrière claque le nose au tour suivant', () => {
    const m = MOTIONS['pop-shove-it'];
    const landed = boardPose(m, 0.9);
    expect(landed.shove).toBeCloseTo(-Math.PI);
    expect(landed.rider).toBe(0);
    // Second pop : le bout sous le pied arrière (le nose, maintenant) descend.
    expect(boardPose(m, 1.2999).pitch).toBeLessThan(0);
    expect(boardPose(m, 1.9).shove).toBeCloseTo(-2 * Math.PI);
  });

  it('body varial : la planche roule tout droit, le rider fait un demi-tour au-dessus', () => {
    const m = MOTIONS['body-varial'];
    expect(boardPose(m, 0.9).shove).toBe(0);
    expect(boardPose(m, 0.9).rider).toBeCloseTo(-Math.PI);
    expect(feetPose(m, 0.46)!.back.off).toBeCloseTo(1);
    expect(feetPose(m, 0.9)!.back.off).toBe(0);
  });

  it('rampe : kickturn en haut du mur, stall au-dessus du coping, drop in en fondu', () => {
    const turn = boardPose(MOTIONS.kickturn, 0.5);
    expect(turn.slope).toBeGreaterThan(0.8);
    expect(boardPose(MOTIONS.kickturn, 0.9).shove).toBeCloseTo(-Math.PI);
    const stall = boardPose(MOTIONS['axle-stall'], 0.5);
    expect(stall.y).toBeGreaterThan(COPING_Y);
    expect(stall.shove).toBeCloseTo(-Math.PI / 2);
    expect(boardPose(MOTIONS['drop-in'], 0).fade).toBe(0);
    expect(boardPose(MOTIONS['drop-in'], 0.2).fade).toBe(1);
    // Rock to fakie : redescend sans tourner.
    expect(boardPose(MOTIONS['rock-to-fakie'], 0.75).shove).toBe(0);
  });
});
