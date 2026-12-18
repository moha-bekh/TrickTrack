/**
 * Comparaison de deux clips : logique pure (ordre, choix par défaut, temps partagé).
 * Le composant ClipCompare s'en sert pour lire les deux vidéos ensemble.
 */

import { COMPARE_SPEEDS, FRAME_STEP, RESYNC_TOLERANCE } from './rules';

export { COMPARE_SPEEDS, FRAME_STEP, RESYNC_TOLERANCE };
export type CompareSpeed = (typeof COMPARE_SPEEDS)[number];


interface Dated {
  id: string;
  createdAt: number;
}

/** Du plus ancien au plus récent (l'id départage deux clips de même date). */
export const chronological = <C extends Dated>(clips: readonly C[]): C[] =>
  [...clips].sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/** Choix par défaut : le plus ancien contre le plus récent. null s'il y a moins de deux clips. */
export function defaultSelection(clips: readonly Dated[]): { before: string; after: string } | null {
  if (clips.length < 2) return null;
  const s = chronological(clips);
  return { before: s[0].id, after: s[s.length - 1].id };
}

/**
 * Clips proposés dans chaque sélecteur : « avant » ne propose que des clips plus anciens que « après »,
 * et inversement. Les deux étiquettes restent ainsi toujours vraies.
 */
export function pickerOptions<C extends Dated>(clips: readonly C[], beforeId: string, afterId: string) {
  const s = chronological(clips);
  const bi = s.findIndex((c) => c.id === beforeId);
  const ai = s.findIndex((c) => c.id === afterId);
  return {
    before: s.filter((_, i) => ai < 0 || i < ai),
    after: s.filter((_, i) => bi < 0 || i > bi),
  };
}

/** Durée utilisable (0 tant que la vidéo n'a pas livré ses métadonnées). */
export const usableDuration = (d: number | undefined) => (d !== undefined && Number.isFinite(d) && d > 0 ? d : 0);

/** Longueur de la frise commune : la plus longue des deux vidéos. */
export const timelineLength = (a: number | undefined, b: number | undefined) => Math.max(usableDuration(a), usableDuration(b));

/** Position d'une vidéo pour un temps commun : elle s'arrête sur sa dernière image si elle est plus courte. */
export const clampTime = (t: number, duration: number) => Math.min(Math.max(0, t), Math.max(0, duration));

/** Avance ou recule d'une image, sans sortir de la frise. */
export const stepTime = (t: number, dir: 1 | -1, total: number) =>
  clampTime(Math.round((t + dir * FRAME_STEP) * 1000) / 1000, total);

/** La vidéo suiveuse doit-elle être recalée ? Non si elle a déjà fini (temps commun au-delà de sa durée). */
export const needsResync = (followerTime: number, masterTime: number, followerDuration: number) =>
  masterTime < followerDuration && Math.abs(followerTime - masterTime) > RESYNC_TOLERANCE;

/** Chrono court : « 0:03.27 ». */
export function fmtClock(sec: number): string {
  const cs = Math.max(0, Math.round(sec * 100));
  const m = Math.floor(cs / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `${m}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
}

/** Libellé d'une vitesse : « 1× », « 0,5× » (virgule en français). */
export const fmtSpeed = (s: number, lang: 'fr' | 'en') => `${lang === 'fr' ? String(s).replace('.', ',') : String(s)}×`;
