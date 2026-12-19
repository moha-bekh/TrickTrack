import { describe, expect, it } from 'vitest';
import { certifiedPairs } from './certify';
import { pairKey } from './stats';

describe('certification', () => {
  it('certifie un couple seulement avec un clip filmé dans l’app', () => {
    const set = certifiedPairs([
      { trickId: 'kickflip', stance: 'regular', source: 'camera' },
      { trickId: 'heelflip', stance: 'regular', source: 'library' },
      { trickId: 'ollie', stance: 'fakie' }, // ancien clip, origine inconnue
    ]);
    expect([...set]).toEqual([pairKey('kickflip', 'regular')]);
  });

  it('la position compte : un kickflip regular filmé ne certifie pas le fakie', () => {
    const set = certifiedPairs([{ trickId: 'kickflip', stance: 'regular', source: 'camera' }]);
    expect(set.has(pairKey('kickflip', 'fakie'))).toBe(false);
  });
});
