import { describe, expect, it } from 'vitest';
import { splitUndos, type QueuedTap } from './watchTaps';

const tap = (id: string, extra: Partial<QueuedTap> = {}): QueuedTap => ({ id, sessionId: 's1', landed: true, timestamp: 1000, ...extra });

describe('splitUndos', () => {
  it('laisse passer les taps normaux tels quels', () => {
    expect(splitUndos([tap('a'), tap('b', { source: 'watch' })])).toEqual({ taps: [tap('a'), tap('b', { source: 'watch' })], undone: [] });
  });

  it("transforme une entrée d'annulation en tentative à supprimer", () => {
    const out = splitUndos([tap('b'), tap('undo-a', { undoes: 'a' })]);
    expect(out.taps.map((t) => t.id)).toEqual(['b']);
    expect(out.undone).toEqual(['tap-a']);
  });

  it("n'enregistre pas un tap annulé dans le même lot", () => {
    const out = splitUndos([tap('a'), tap('undo-a', { undoes: 'a' })]);
    expect(out.taps).toEqual([]);
    expect(out.undone).toEqual(['tap-a']);
  });

  it('ne compte une annulation rejouée qu’une fois', () => {
    expect(splitUndos([tap('u1', { undoes: 'a' }), tap('u2', { undoes: 'a' })]).undone).toEqual(['tap-a']);
  });

  it('ne garde pas le champ undoes sur les taps enregistrés', () => {
    expect('undoes' in splitUndos([tap('a', { undoes: undefined })]).taps[0]).toBe(false);
  });
});
