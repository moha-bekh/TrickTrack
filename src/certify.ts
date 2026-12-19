/**
 * Certification : un couple trick × position est certifié dès qu'un clip a été filmé avec l'app.
 * Elle s'ajoute au statut sans le modifier (la progression vient toujours des essais).
 * Rien n'est stocké : elle se déduit des clips. La vérité du clip, ce sont les potes qui la jugent.
 */
import { pairKey, type PairKey } from './stats';
import type { Clip } from './types';

export const certifies = (clip: Pick<Clip, 'source'>) => clip.source === 'camera';

export function certifiedPairs(clips: Pick<Clip, 'trickId' | 'stance' | 'source'>[]): Set<PairKey> {
  return new Set(clips.filter(certifies).map((c) => pairKey(c.trickId, c.stance)));
}
