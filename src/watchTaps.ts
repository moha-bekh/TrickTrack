/**
 * Annulations venues de l'Apple Watch (« annuler le dernier essai ») : logique pure, sans base ni natif.
 *
 * La file de taps de l'App Group (ios/App/Shared/LiveSessionShared.swift) peut contenir des entrées
 * d'annulation : `{ id, sessionId, landed, timestamp, undoes: '<id du tap annulé>' }`. Le natif en ajoute une
 * quand le tap annulé avait déjà quitté la file (l'app l'a enregistré) : l'app doit alors supprimer la tentative
 * « tap-<undoes> » au lieu d'en créer une. Supprimer une tentative absente ne fait rien, donc rejouer est sans risque.
 */
import { tapAttemptId, type LiveTap } from './liveTaps';

export interface QueuedTap extends LiveTap {
  /** Entrée d'annulation : id du tap à annuler. Absent pour un tap normal. */
  undoes?: string;
}

/**
 * Sépare les taps à enregistrer (pour applyTaps) des tentatives à supprimer (ids « tap-<id> »).
 * Un tap annulé dans le même lot n'est pas enregistré.
 */
export function splitUndos(queue: QueuedTap[]): { taps: LiveTap[]; undone: string[] } {
  const cancelled = new Set(queue.flatMap((q) => (q.undoes ? [q.undoes] : [])));
  const taps = queue.filter((q) => !q.undoes && !cancelled.has(q.id)).map(({ undoes: _undoes, ...tap }) => tap);
  const undone = [...cancelled].map((id) => tapAttemptId({ id }));
  return { taps, undone };
}
