import { describe, expect, it } from 'vitest';
import { MOTIONS, POP_PITCH, RIDE_HEIGHT, boardPose, groundedHeight, hasMotion, lowestContact } from './trickMotion';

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
    expect(full(boardPose(MOTIONS.kickflip, 0.7).flip)).toBeCloseTo(1);
    expect(full(boardPose(MOTIONS.heelflip, 0.7).flip)).toBeCloseTo(-1);
    expect(boardPose(MOTIONS.ollie, 0.7).flip).toBe(0);
  });

  it('shove-its et 180 : demi-tour ou tour complet à plat, dans le bon sens', () => {
    expect(boardPose(MOTIONS['pop-shove-it'], 0.7).shove).toBeCloseTo(-Math.PI);
    expect(boardPose(MOTIONS['fs-shove-it'], 0.7).shove).toBeCloseTo(Math.PI);
    expect(boardPose(MOTIONS['360-shove-it'], 0.7).shove).toBeCloseTo(-2 * Math.PI);
    const v = boardPose(MOTIONS['varial-flip'], 0.7);
    expect(v.shove).toBeCloseTo(-Math.PI);
    expect(full(v.flip)).toBeCloseTo(1);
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

  it('roule tail devant en fakie et en switch', () => {
    expect(boardPose(MOTIONS.ollie, 0.5).travel).toBeGreaterThan(0);
    expect(boardPose(MOTIONS.ollie, 0.5, 'fakie').travel).toBeLessThan(0);
  });

  it('ne connaît que les tricks de la table', () => {
    expect(hasMotion('kickflip')).toBe(true);
    expect(hasMotion('boardslide')).toBe(false);
  });
});
