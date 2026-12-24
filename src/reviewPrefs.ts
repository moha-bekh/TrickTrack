/** Réglages de la révision (sur l'appareil) et enregistrement d'une carte. */
import { db, newId } from './db';
import { DEVICE_KEYS, useDevice } from './device';
import { labels } from './i18n';
import type { CardResult, ReviewSource } from './revision';
import { REVIEW_SIZE_DEFAULT, REVIEW_SIZE_OPTIONS, REVIEW_TRIES_DEFAULT, REVIEW_TRIES_OPTIONS } from './rules';
import { findActive } from './session';
import type { Pair } from './types';

/** Libellés courts (sélecteur des réglages). */
export const REVIEW_SOURCE_LABEL: Record<ReviewSource, string> = labels({
  both: 'Les deux',
  stats: 'Mes stats',
  picks: 'Sélection',
});

/** En phrase (résumé de l'écran de révision). */
export const REVIEW_SOURCE_SUMMARY: Record<ReviewSource, string> = labels({
  both: 'stats + sélection',
  stats: 'd’après tes stats',
  picks: 'ta sélection',
});

const pick = <T,>(v: unknown, options: readonly T[], fallback: T): T => (options.includes(v as T) ? (v as T) : fallback);

export function useReviewPrefs() {
  const [tries, setTries] = useDevice<number>(DEVICE_KEYS.reviewTries, REVIEW_TRIES_DEFAULT);
  const [size, setSize] = useDevice<number>(DEVICE_KEYS.reviewSize, REVIEW_SIZE_DEFAULT);
  const [source, setSource] = useDevice<ReviewSource>(DEVICE_KEYS.reviewSource, 'both');
  return {
    tries: pick(tries, REVIEW_TRIES_OPTIONS, REVIEW_TRIES_DEFAULT),
    size: pick(size, REVIEW_SIZE_OPTIONS, REVIEW_SIZE_DEFAULT),
    source: pick<ReviewSource>(source, ['both', 'stats', 'picks'], 'both'),
    setTries,
    setSize,
    setSource,
  };
}

const samePair = (a: Pair, b: Pair) => a.trickId === b.trickId && a.stance === b.stance;

/** « Ma sélection » : les tricks choisis à la main pour la révision. */
export function useReviewPicks() {
  const [raw, set] = useDevice<Pair[]>(DEVICE_KEYS.reviewPicks, []);
  const picks = Array.isArray(raw) ? raw : [];
  return {
    picks,
    has: (p: Pair) => picks.some((x) => samePair(x, p)),
    toggle: (p: Pair) => set(picks.some((x) => samePair(x, p)) ? picks.filter((x) => !samePair(x, p)) : [...picks, { trickId: p.trickId, stance: p.stance }]),
    remove: (p: Pair) => set(picks.filter((x) => !samePair(x, p))),
  };
}

/**
 * Enregistre une carte. La révision se range dans la session en cours s'il y en a une ; sinon dans
 * une séance à elle, créée à la première carte et toujours close (elle ne devient jamais « en cours »).
 * Plaqué : un posé (comme en libre). Jamais de tentative d'exam.
 */
export function createReviewRecorder() {
  let own: string | null = null;
  return async function record(r: CardResult): Promise<string> {
    const now = Date.now();
    let sessionId = own;
    if (!sessionId) {
      const active = findActive(await db.sessions.toArray());
      if (active) sessionId = active.id;
      else {
        sessionId = own = newId();
        await db.sessions.add({ id: sessionId, startedAt: now, endedAt: now });
      }
    } else await db.sessions.update(sessionId, { endedAt: now });
    await db.reviews.add({ id: newId(), sessionId, trickId: r.trickId, stance: r.stance, landed: r.landed, tries: r.tries, timestamp: now });
    if (r.landed) await db.lands.add({ id: newId(), sessionId, trickId: r.trickId, stance: r.stance, timestamp: now });
    return sessionId;
  };
}
