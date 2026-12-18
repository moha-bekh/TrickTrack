import { describe, expect, it } from 'vitest';
import {
  FRAME_STEP,
  chronological,
  clampTime,
  defaultSelection,
  fmtClock,
  fmtSpeed,
  needsResync,
  pickerOptions,
  stepTime,
  timelineLength,
  usableDuration,
} from './clipCompare';

const clip = (id: string, createdAt: number) => ({ id, createdAt });
const ids = (cs: { id: string }[]) => cs.map((c) => c.id);

describe('comparaison de clips', () => {
  it('trie du plus ancien au plus récent, l’id départage', () => {
    expect(ids(chronological([clip('c', 3), clip('b', 1), clip('a', 1)]))).toEqual(['a', 'b', 'c']);
  });

  it('compare par défaut le plus ancien au plus récent', () => {
    expect(defaultSelection([clip('mid', 5), clip('new', 9), clip('old', 1)])).toEqual({ before: 'old', after: 'new' });
    expect(defaultSelection([clip('seul', 1)])).toBeNull();
    expect(defaultSelection([])).toBeNull();
  });

  it('les sélecteurs gardent « avant » plus ancien que « après »', () => {
    const cs = [clip('a', 1), clip('b', 2), clip('c', 3), clip('d', 4)];
    const o = pickerOptions(cs, 'b', 'c');
    expect(ids(o.before)).toEqual(['a', 'b']);
    expect(ids(o.after)).toEqual(['c', 'd']);
    const full = pickerOptions(cs, 'a', 'd');
    expect(ids(full.before)).toEqual(['a', 'b', 'c']);
    expect(ids(full.after)).toEqual(['b', 'c', 'd']);
  });

  it('la frise commune suit la vidéo la plus longue, en ignorant les durées inconnues', () => {
    expect(timelineLength(3.2, 5)).toBe(5);
    expect(timelineLength(NaN, 4)).toBe(4);
    expect(timelineLength(Infinity, undefined)).toBe(0);
    expect(usableDuration(-1)).toBe(0);
  });

  it('une vidéo plus courte reste sur sa dernière image', () => {
    expect(clampTime(4, 3)).toBe(3);
    expect(clampTime(-1, 3)).toBe(0);
    expect(clampTime(1.5, 3)).toBe(1.5);
  });

  it('avance et recule d’une image sans sortir de la frise', () => {
    expect(stepTime(1, 1, 5)).toBeCloseTo(1 + FRAME_STEP, 3);
    expect(stepTime(1, -1, 5)).toBeCloseTo(1 - FRAME_STEP, 3);
    expect(stepTime(0, -1, 5)).toBe(0);
    expect(stepTime(5, 1, 5)).toBe(5);
  });

  it('recale la vidéo suiveuse seulement si elle dérive et n’a pas fini', () => {
    expect(needsResync(1.0, 1.05, 4)).toBe(false);
    expect(needsResync(1.0, 1.3, 4)).toBe(true);
    expect(needsResync(2.0, 3.5, 3)).toBe(false);
  });

  it('formate le chrono et la vitesse', () => {
    expect(fmtClock(3.27)).toBe('0:03.27');
    expect(fmtClock(65.5)).toBe('1:05.50');
    expect(fmtClock(-2)).toBe('0:00.00');
    expect(fmtSpeed(0.25, 'fr')).toBe('0,25×');
    expect(fmtSpeed(0.5, 'en')).toBe('0.5×');
    expect(fmtSpeed(1, 'fr')).toBe('1×');
  });
});
