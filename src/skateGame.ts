/**
 * Game of S.K.A.T.E. hors ligne, sur un seul téléphone (logique pure, sans base).
 *
 * Règles classiques : le poseur choisit un trick et le tente. S'il le pose, chaque autre joueur encore
 * en jeu doit le refaire à son tour ; chaque raté donne la lettre suivante de S-K-A-T-E. S'il le rate,
 * la main passe au joueur suivant. Cinq lettres : éliminé. Le dernier joueur en jeu gagne.
 *
 * Rien n'est enregistré : une partie ne crée aucune tentative et ne touche pas à la progression.
 */
import { pairKey, sortTricks, type PairKey, type PairStats } from './stats';
import { SKATE_DEFAULT_STATUSES, SKATE_MAX_PLAYERS, SKATE_MIN_PLAYERS, type Status } from './rules';
import type { Pair, Stance, Trick } from './types';

export const SKATE_WORD = 'SKATE';
export const SKATE_LETTERS = SKATE_WORD.length;
export { SKATE_DEFAULT_STATUSES, SKATE_MAX_PLAYERS, SKATE_MIN_PLAYERS };

export interface SkatePlayer {
  name: string;
  /** Lettres prises, de 0 à SKATE_LETTERS. */
  letters: number;
}

export type SkatePhase = 'set' | 'match' | 'over';

/** Instantané d'une partie (immuable). */
export interface SkateState {
  players: SkatePlayer[];
  /** Index du poseur. */
  setter: number;
  phase: SkatePhase;
  /** Trick à poser (phase set, null tant qu'il n'est pas choisi) ou à refaire (phase match). */
  trick: Pair | null;
  /** Joueurs qui doivent encore refaire le trick, dans l'ordre ; le premier joue. */
  queue: number[];
  winner: number | null;
  /** Tricks déjà posés pendant la partie (le tirage au hasard les évite). */
  used: PairKey[];
}

/** Une partie : l'état courant et les états précédents, pour annuler. */
export interface SkateGame {
  now: SkateState;
  past: SkateState[];
}

export type SkateRole = 'setter' | 'matcher';

/** Nom affiché : le nom saisi, ou « Joueur n » passé par fallback. */
export function cleanNames(names: string[], fallback: (i: number) => string): string[] {
  return names.map((n, i) => n.trim().replace(/\s+/g, ' ') || fallback(i));
}

export function newGame(names: string[]): SkateGame {
  if (names.length < SKATE_MIN_PLAYERS || names.length > SKATE_MAX_PLAYERS)
    throw new Error(`S.K.A.T.E. : ${SKATE_MIN_PLAYERS} à ${SKATE_MAX_PLAYERS} joueurs`);
  return {
    now: {
      players: names.map((name) => ({ name, letters: 0 })),
      setter: 0,
      phase: 'set',
      trick: null,
      queue: [],
      winner: null,
      used: [],
    },
    past: [],
  };
}

/** Mêmes joueurs, partie neuve : le gagnant de la précédente pose en premier. */
export function rematch(game: SkateGame): SkateGame {
  const g = newGame(game.now.players.map((p) => p.name));
  return { ...g, now: { ...g.now, setter: game.now.winner ?? 0 } };
}

export const isOut = (p: SkatePlayer) => p.letters >= SKATE_LETTERS;
export const alivePlayers = (s: SkateState) => s.players.map((_, i) => i).filter((i) => !isOut(s.players[i]));

/** Lettres prises, ex. 2 → « SK ». */
export const lettersOf = (n: number) => SKATE_WORD.slice(0, Math.min(n, SKATE_LETTERS));

/** Joueurs encore en jeu après `from`, dans l'ordre du tour (sans `from`). */
function othersAfter(s: SkateState, from: number): number[] {
  const n = s.players.length;
  const out: number[] = [];
  for (let k = 1; k < n; k++) {
    const i = (from + k) % n;
    if (!isOut(s.players[i])) out.push(i);
  }
  return out;
}

/** Qui a le téléphone, et pour quoi faire. */
export function currentTurn(s: SkateState): { player: number; role: SkateRole } | null {
  if (s.phase === 'over') return null;
  if (s.phase === 'match') return { player: s.queue[0], role: 'matcher' };
  return { player: s.setter, role: 'setter' };
}

/** Choisir (ou changer) le trick à poser. Pas une action annulable : seul le poseur, avant d'essayer. */
export function pickTrick(game: SkateGame, trick: Pair | null): SkateGame {
  if (game.now.phase !== 'set') return game;
  return { ...game, now: { ...game.now, trick } };
}

/** Le joueur dont c'est le tour pose (true) ou rate (false). */
export function attempt(game: SkateGame, landed: boolean): SkateGame {
  const s = game.now;
  if (s.phase === 'over') return game;
  if (s.phase === 'set' && !s.trick) return game;
  const next = s.phase === 'set' ? setterAttempt(s, landed) : matcherAttempt(s, landed);
  return { now: next, past: [...game.past, s] };
}

function setterAttempt(s: SkateState, landed: boolean): SkateState {
  if (!landed) {
    const nextSetter = othersAfter(s, s.setter)[0] ?? s.setter;
    return { ...s, setter: nextSetter, trick: null };
  }
  const used = s.trick ? [...s.used, pairKey(s.trick.trickId, s.trick.stance)] : s.used;
  return { ...s, phase: 'match', queue: othersAfter(s, s.setter), used };
}

function matcherAttempt(s: SkateState, landed: boolean): SkateState {
  const [who, ...rest] = s.queue;
  const players = landed ? s.players : s.players.map((p, i) => (i === who ? { ...p, letters: p.letters + 1 } : p));
  const after: SkateState = { ...s, players, queue: rest };
  const alive = alivePlayers(after);
  if (alive.length <= 1) return { ...after, phase: 'over', queue: [], winner: alive[0] ?? s.setter, trick: s.trick };
  if (rest.length > 0) return after;
  // Tout le monde a tenté : le poseur garde la main et choisit un nouveau trick.
  return { ...after, phase: 'set', trick: null };
}

export const canUndo = (game: SkateGame) => game.past.length > 0;

export function undo(game: SkateGame): SkateGame {
  if (!game.past.length) return game;
  return { now: game.past[game.past.length - 1], past: game.past.slice(0, -1) };
}

/* ── Tricks proposés ───────────────────────────────────────────────────── */

export interface SkatePool {
  pairs: Pair[];
  /** true : couples filtrés par statut ; false : repli sur tous les tricks non archivés. */
  fromStatus: boolean;
}

/** Position par défaut d'un trick : regular si possible, sinon sa première position. */
const defaultStance = (t: Trick): Stance => (t.stances.includes('regular') ? 'regular' : t.stances[0]);

/**
 * Tricks proposés au poseur : les couples du répertoire dont le statut est dans `statuses`
 * (solides et acquis par défaut), sinon tous les tricks non archivés dans leur position par défaut.
 */
export function skatePool(
  tricks: Trick[],
  stats: Map<PairKey, PairStats>,
  statuses: Status[] = SKATE_DEFAULT_STATUSES,
): SkatePool {
  const active = sortTricks(tricks.filter((t) => !t.archived && t.stances.length > 0));
  const pairs: Pair[] = [];
  for (const t of active)
    for (const stance of t.stances) {
      const st = stats.get(pairKey(t.id, stance));
      if (st && statuses.includes(st.status)) pairs.push({ trickId: t.id, stance });
    }
  if (pairs.length) return { pairs, fromStatus: true };
  return { pairs: active.map((t) => ({ trickId: t.id, stance: defaultStance(t) })), fromStatus: false };
}

/** Un trick au hasard dans la liste, en évitant ceux déjà posés et le trick courant quand c'est possible. */
export function randomTrick(pool: Pair[], avoid: PairKey[] = [], rng: () => number = Math.random): Pair | null {
  if (!pool.length) return null;
  const skip = new Set(avoid);
  const fresh = pool.filter((p) => !skip.has(pairKey(p.trickId, p.stance)));
  const list = fresh.length ? fresh : pool;
  return list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
}
