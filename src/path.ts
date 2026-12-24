/**
 * Parcours de progression : des tricks prérequis (« ollie solide → kickflip »).
 * Rien n'est stocké : l'état de chaque étape se déduit des statuts (donc des tentatives).
 */
import { BELT_MIN_STATUSES, PATH_NEXT_MAX, STANCE_PROGRESSION, type Status } from './rules';
import { pairKey, type PairKey, type PairStats } from './stats';
import { beltRank, type Stance, type Trick } from './types';

export { PATH_NEXT_MAX };

/** Statut minimum exigé d'un prérequis (jamais « never »). */
export type MinStatus = Exclude<Status, 'never'>;

export interface Prerequisite {
  trickId: string;
  /** Position exigée ; par défaut la position principale du trick (regular, sinon la première applicable). */
  stance?: Stance;
  min: MinStatus;
}

const solid = (trickId: string, stance?: Stance): Prerequisite => ({ trickId, min: 'solid', ...(stance ? { stance } : {}) });

/**
 * Prérequis des tricks du répertoire de départ (ids de src/seed.ts).
 * Un trick absent de la table n'a aucun prérequis.
 */
export const PREREQUISITES: Record<string, Prerequisite[]> = {
  // Fer : bases de l'équilibre
  'tic-tac': [solid('kickturn-backside'), solid('kickturn-frontside')],
  'pivot-bs-180': [solid('kickturn-backside')],
  'pivot-fs-180': [solid('kickturn-frontside')],
  // Bronze : premières impulsions
  popcorn: [solid('tail-stop')],
  boneless: [solid('tail-stop')],
  'body-varial': [solid('popcorn')],
  // Argent : l'ollie ouvre tout le reste
  ollie: [solid('popcorn')],
  'fs-180': [solid('ollie')],
  'bs-180': [solid('ollie')],
  'pop-shove-it': [solid('ollie')],
  'fs-shove-it': [solid('pop-shove-it')],
  kickflip: [solid('ollie')],
  heelflip: [solid('ollie')],
  // Or et au-delà
  'varial-flip': [solid('pop-shove-it'), solid('kickflip')],
  '360-shove-it': [solid('pop-shove-it')],
  // Manual
  'nose-manual': [solid('manual')],
  // Curb
  '50-50-grind': [solid('ollie')],
  boardslide: [solid('50-50-grind')],
  // Rampe
  'drop-in': [solid('kickturn')],
  'rock-to-fakie': [solid('drop-in')],
  'rock-and-roll': [solid('rock-to-fakie')],
  '50-50-stall': [solid('drop-in')],
  'axle-stall': [solid('50-50-stall')],
};

const STATUS_RANK: Record<Status, number> = { never: 0, unlocked: 1, progress: 2, solid: 3, acquired: 4 };

/** Position principale d'un trick : regular, sinon la première applicable. */
export function mainStance(t: Pick<Trick, 'stances'>): Stance {
  if (t.stances.includes('regular')) return 'regular';
  return STANCE_PROGRESSION.find((s) => t.stances.includes(s)) ?? 'regular';
}

export type PathState = 'done' | 'unlocked' | 'locked';

export interface PathNode {
  trick: Trick;
  stance: Stance; // position principale, celle qui compte pour le parcours
  state: PathState;
  status: Status;
  score: number | null;
  /** Prérequis pas encore atteints (vide sauf si locked). Position résolue. */
  missing: (Prerequisite & { stance: Stance })[];
  /** Profondeur dans la chaîne de prérequis (0 = aucun prérequis) : sert au tri, pour lire le fil de haut en bas. */
  depth: number;
}

const statusOf = (stats: Map<PairKey, PairStats>, trickId: string, stance: Stance): Status =>
  stats.get(pairKey(trickId, stance))?.status ?? 'never';

/**
 * Étapes du parcours pour les tricks non archivés, triées par médaille, niveau, rang dans la chaîne de prérequis, puis nom.
 * - done : position principale au moins solide ;
 * - unlocked : tous les prérequis atteints (ou aucun : tricks perso, tricks hors table) ;
 * - locked : au moins un prérequis manquant.
 * Un prérequis dont le trick n'existe plus ou est archivé est ignoré.
 */
export function pathNodes(
  tricks: Trick[],
  stats: Map<PairKey, PairStats>,
  prerequisites: Record<string, Prerequisite[]> = PREREQUISITES,
): PathNode[] {
  const active = new Map(tricks.filter((t) => !t.archived).map((t) => [t.id, t]));
  const depths = new Map<string, number>();
  const depth = (id: string, seen: Set<string> = new Set()): number => {
    const known = depths.get(id);
    if (known !== undefined) return known;
    const t = active.get(id);
    if (!t || t.custom || seen.has(id)) return 0;
    seen.add(id);
    const reqs = (prerequisites[id] ?? []).filter((p) => active.has(p.trickId));
    const d = reqs.length ? 1 + Math.max(...reqs.map((p) => depth(p.trickId, seen))) : 0;
    depths.set(id, d);
    return d;
  };
  const nodes: PathNode[] = [];
  for (const trick of active.values()) {
    const stance = mainStance(trick);
    const status = statusOf(stats, trick.id, stance);
    const score = stats.get(pairKey(trick.id, stance))?.score ?? null;
    const missing: PathNode['missing'] = [];
    if (!trick.custom) {
      for (const p of prerequisites[trick.id] ?? []) {
        const req = active.get(p.trickId);
        if (!req) continue;
        const s = p.stance && req.stances.includes(p.stance) ? p.stance : mainStance(req);
        if (STATUS_RANK[statusOf(stats, req.id, s)] < STATUS_RANK[p.min]) missing.push({ ...p, stance: s });
      }
    }
    const state: PathState = BELT_MIN_STATUSES.includes(status) ? 'done' : missing.length ? 'locked' : 'unlocked';
    nodes.push({ trick, stance, state, status, score, missing: state === 'done' ? [] : missing, depth: depth(trick.id) });
  }
  return nodes.sort(compareNodes);
}

const compareNodes = (a: PathNode, b: PathNode) =>
  beltRank(a.trick.belt) - beltRank(b.trick.belt) ||
  a.trick.level - b.trick.level ||
  a.depth - b.depth ||
  a.trick.name.localeCompare(b.trick.name, 'fr');

/**
 * Les meilleurs prochains tricks : débloqués et pas encore faits, la médaille et le niveau les plus bas d'abord ;
 * à rang égal, un trick déjà en rodage passe devant un trick jamais tenté.
 */
export function nextUnlocked(nodes: PathNode[], max: number = PATH_NEXT_MAX): PathNode[] {
  return nodes
    .filter((n) => n.state === 'unlocked')
    .sort(
      (a, b) =>
        beltRank(a.trick.belt) - beltRank(b.trick.belt) ||
        a.trick.level - b.trick.level ||
        STATUS_RANK[b.status] - STATUS_RANK[a.status] ||
        a.trick.name.localeCompare(b.trick.name, 'fr'),
    )
    .slice(0, max);
}

/** Vrai si la table contient un cycle (A exige B qui exige … A). */
export function hasCycle(prerequisites: Record<string, Prerequisite[]>): boolean {
  const state = new Map<string, 1 | 2>(); // 1 = en cours de visite, 2 = terminé
  const visit = (id: string): boolean => {
    const s = state.get(id);
    if (s === 1) return true;
    if (s === 2) return false;
    state.set(id, 1);
    for (const p of prerequisites[id] ?? []) if (visit(p.trickId)) return true;
    state.set(id, 2);
    return false;
  };
  return Object.keys(prerequisites).some(visit);
}
