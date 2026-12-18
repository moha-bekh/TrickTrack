/**
 * Spots perso. Un spot est ajouté par le rider (nom, type, note) ; tout le reste — sessions, réussite,
 * tricks qui passent le mieux là-bas — se déduit des sessions et des essais, comme le reste de l'app.
 */
import { SPOT_MIN_ATTEMPTS } from './rules';
import { pairKey } from './stats';
import type { Attempt, Session, Spot, Stance } from './types';

/** Clé de comparaison : « Bercy », « bercy » et « Bercy » (espaces en trop) sont le même spot. */
export const spotKey = (name: string) =>
  name.normalize('NFD').replace(/\p{M}/gu, '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();

export const cleanSpotName = (name: string) => name.trim().replace(/\s+/g, ' ');

/**
 * Ancien format → spots : chaque texte de spot devient un spot (un seul par nom), la session le
 * référence. Sert à la migration de la base et à l'import d'une ancienne sauvegarde.
 */
export function migrateLegacySpots(
  sessions: Session[],
  existing: Spot[],
  newId: () => string,
): { spots: Spot[]; sessions: Session[] } {
  const byKey = new Map(existing.map((s) => [spotKey(s.name), s]));
  const created: Spot[] = [];
  const updated = [...sessions]
    .sort((a, b) => a.startedAt - b.startedAt)
    .map((session) => {
      const { spot: legacy, ...rest } = session;
      if (!legacy?.trim() || rest.spotId) return rest;
      const key = spotKey(legacy);
      let spot = byKey.get(key);
      if (!spot) {
        spot = { id: newId(), name: cleanSpotName(legacy), createdAt: session.startedAt };
        byKey.set(key, spot);
        created.push(spot);
      }
      return { ...rest, spotId: spot.id };
    });
  return { spots: created, sessions: updated };
}

export interface SpotSummary {
  spot: Spot;
  sessions: number;
  lastVisit: number | null;
}

/** Spots du plus récemment pratiqué au plus ancien ; les spots jamais utilisés à la fin, par date d'ajout. */
export function spotSummaries(spots: Spot[], sessions: Session[]): SpotSummary[] {
  return spots
    .map((spot) => {
      const here = sessions.filter((s) => s.spotId === spot.id);
      return { spot, sessions: here.length, lastVisit: here.length ? Math.max(...here.map((s) => s.startedAt)) : null };
    })
    .sort((a, b) => (b.lastVisit ?? b.spot.createdAt - 1e15) - (a.lastVisit ?? a.spot.createdAt - 1e15));
}

export interface SpotPair {
  trickId: string;
  stance: Stance;
  attempts: number;
  /** Réussite à ce spot, en %. */
  rate: number;
  /** Réussite partout ailleurs, en % (null si jamais tenté ailleurs). */
  elsewhere: number | null;
}

export interface SpotStats {
  sessions: number;
  attempts: number;
  landed: number;
  rate: number;
  lastVisit: number | null;
  /** Couples assez tentés ici, du meilleur taux au moins bon. */
  pairs: SpotPair[];
}

export function spotStats(spotId: string, sessions: Session[], attempts: Attempt[]): SpotStats {
  const here = new Set(sessions.filter((s) => s.spotId === spotId).map((s) => s.id));
  const visits = sessions.filter((s) => here.has(s.id));
  const groups = new Map<string, { trickId: string; stance: Stance; in: Attempt[]; out: Attempt[] }>();
  let landed = 0;
  let count = 0;
  for (const a of attempts) {
    const k = pairKey(a.trickId, a.stance);
    const g = groups.get(k) ?? { trickId: a.trickId, stance: a.stance, in: [], out: [] };
    if (here.has(a.sessionId)) {
      g.in.push(a);
      count++;
      if (a.landed) landed++;
    } else g.out.push(a);
    groups.set(k, g);
  }
  const pct = (list: Attempt[]) => Math.round((list.filter((a) => a.landed).length / list.length) * 100);
  const pairs = [...groups.values()]
    .filter((g) => g.in.length >= SPOT_MIN_ATTEMPTS)
    .map((g) => ({ trickId: g.trickId, stance: g.stance, attempts: g.in.length, rate: pct(g.in), elsewhere: g.out.length ? pct(g.out) : null }))
    .sort((a, b) => b.rate - a.rate || b.attempts - a.attempts);
  return {
    sessions: visits.length,
    attempts: count,
    landed,
    rate: count ? Math.round((landed / count) * 100) : 0,
    lastVisit: visits.length ? Math.max(...visits.map((s) => s.startedAt)) : null,
    pairs,
  };
}

/** Lien vers Plans (recherche par nom) : pas de coordonnées stockées, rien à géolocaliser. */
/** Lien Plans : l'adresse si elle est renseignée (le nom sert d'étiquette), sinon une recherche du nom. */
export const mapsUrl = (spot: Pick<Spot, 'name' | 'address'>) => {
  const address = spot.address?.trim();
  return address
    ? `https://maps.apple.com/?address=${encodeURIComponent(address)}&q=${encodeURIComponent(spot.name)}`
    : `https://maps.apple.com/?q=${encodeURIComponent(spot.name)}`;
};
