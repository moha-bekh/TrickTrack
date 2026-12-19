import { describe, expect, it } from 'vitest';
import { BOARD_HALF, MOTIONS, boardPose, hasMotion } from './trickMotion';

const full = (rad: number) => rad / (2 * Math.PI);

describe('mouvement des tricks', () => {
  it('la planche est au sol à plat avant le pop et après la réception', () => {
    for (const u of [0, 0.1, 0.2, 0.8, 0.95]) {
      const p = boardPose(MOTIONS.kickflip, u);
      expect(p.y).toBe(0);
      expect(p.pitch).toBe(0);
      expect(p.airborne).toBe(false);
    }
  });

  it('un kickflip fait un tour complet, un heelflip un tour dans l’autre sens', () => {
    expect(full(boardPose(MOTIONS.kickflip, 0.7).flip)).toBeCloseTo(1);
    expect(full(boardPose(MOTIONS.heelflip, 0.7).flip)).toBeCloseTo(-1);
    expect(boardPose(MOTIONS.ollie, 0.7).flip).toBe(0);
  });

  it('un pop shove-it pivote d’un demi-tour à plat, le varial flip aussi en plus du flip', () => {
    expect(boardPose(MOTIONS['pop-shove-it'], 0.7).shove).toBeCloseTo(-Math.PI);
    const v = boardPose(MOTIONS['varial-flip'], 0.7);
    expect(v.shove).toBeCloseTo(-Math.PI);
    expect(full(v.flip)).toBeCloseTo(1);
  });

  it('au pop, le tail reste au sol et le nose monte ; en nollie c’est l’inverse', () => {
    const pop = boardPose(MOTIONS.ollie, 0.3);
    expect(pop.pitch).toBeGreaterThan(0);
    expect(pop.y).toBeCloseTo(BOARD_HALF * Math.sin(pop.pitch));
    expect(boardPose(MOTIONS.ollie, 0.3, 'nollie').pitch).toBeLessThan(0);
  });

  it('vole entre le pop et la réception, plus haut au milieu', () => {
    const mid = boardPose(MOTIONS.ollie, 0.49);
    expect(mid.airborne).toBe(true);
    expect(mid.y).toBeGreaterThan(boardPose(MOTIONS.ollie, 0.35).y);
  });

  it('roule tail devant en fakie et en switch', () => {
    expect(boardPose(MOTIONS.ollie, 0.5).travel).toBeGreaterThan(0);
    expect(boardPose(MOTIONS.ollie, 0.5, 'fakie').travel).toBeLessThan(0);
  });

  it('ne connaît que les tricks de la table', () => {
    expect(hasMotion('kickflip')).toBe(true);
    expect(hasMotion('manual')).toBe(false);
  });
});
