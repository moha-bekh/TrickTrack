/**
 * Focus (« À bosser ») : au plus MAX_FOCUS couples épinglés, présélectionnés en session.
 * Toutes les règles du focus vivent ici : limite, couple suivant à bosser, cohérence quand un trick change.
 */
import type { TrickDB } from './db';
import { MAX_FOCUS } from './rules';
import { samePair, type Focus, type Pair, type Trick } from './types';

/** Couples épinglés encore travaillables (trick présent, non archivé, position applicable), du plus ancien au plus récent. */
export function usableFocus(focus: Focus[], tricks: Trick[]): Focus[] {
  const byId = new Map(tricks.map((t) => [t.id, t]));
  return [...focus]
    .sort((a, b) => a.addedAt - b.addedAt)
    .filter((f) => {
      const t = byId.get(f.trickId);
      return !!t && !t.archived && t.stances.includes(f.stance);
    });
}

/** Le prochain couple à bosser : le plus ancien épinglé encore travaillable. */
export function nextFocus(focus: Focus[], tricks: Trick[]): Pair | null {
  const f = usableFocus(focus, tricks)[0];
  return f ? { trickId: f.trickId, stance: f.stance } : null;
}

export const isPinned = (focus: Focus[], pair: Pair) => focus.some((f) => samePair(f, pair));

/** Peut-on épingler ce couple ? (déjà épinglé : oui, pour pouvoir le retirer). */
export const canPin = (focus: Focus[], pair: Pair) => isPinned(focus, pair) || focus.length < MAX_FOCUS;

export type PinResult = { ok: true; pinned: boolean } | { ok: false; reason: 'full' };

/** Épingle ou retire un couple. Refuse au-delà de MAX_FOCUS. */
export async function togglePin(db: TrickDB, pair: Pair): Promise<PinResult> {
  const key: [string, string] = [pair.trickId, pair.stance];
  if (await db.focus.get(key)) {
    await db.focus.delete(key);
    return { ok: true, pinned: false };
  }
  if ((await db.focus.count()) >= MAX_FOCUS) return { ok: false, reason: 'full' };
  await db.focus.add({ trickId: pair.trickId, stance: pair.stance, addedAt: Date.now() });
  return { ok: true, pinned: true };
}

/** Garde le focus cohérent avec un trick modifié : retire les positions qui n'existent plus, ou tout s'il est archivé. */
export async function pruneFocus(db: TrickDB, trick: Pick<Trick, 'id' | 'stances' | 'archived'>) {
  const entries = await db.focus.where('[trickId+stance]').between([trick.id, ''], [trick.id, '\uffff']).toArray();
  for (const f of entries) {
    if (trick.archived || !trick.stances.includes(f.stance)) await db.focus.delete([f.trickId, f.stance]);
  }
}

/** Range le focus dans l'ordre donné (le premier est le prochain à bosser). Les couples absents gardent leur rang relatif, à la fin. */
export async function setFocusOrder(db: TrickDB, order: Pair[]) {
  await db.transaction('rw', db.focus, async () => {
    const list = await db.focus.orderBy('addedAt').toArray();
    const rank = (f: Focus) => {
      const i = order.findIndex((p) => samePair(p, f));
      return i < 0 ? order.length + list.indexOf(f) : i;
    };
    const sorted = [...list].sort((a, b) => rank(a) - rank(b));
    const base = list.length ? Math.min(...list.map((f) => f.addedAt)) : 0;
    await db.focus.bulkPut(sorted.map((f, k) => ({ ...f, addedAt: base + k })));
  });
}
