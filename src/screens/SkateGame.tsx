/**
 * Game of S.K.A.T.E. sur un seul téléphone : les joueurs se le passent.
 * La partie vit en mémoire seulement (jamais en base) et ne crée aucune tentative.
 */
import { useMemo, useState, useSyncExternalStore } from 'react';
import { BeltDot, Button, Card, Empty, TopBar, cx } from '../components/ui';
import { Icon } from '../components/icons';
import { trickMap, useStats } from '../hooks';
import { t, tn } from '../i18n';
import { haptic } from '../native';
import { go } from '../router';
import {
  SKATE_LETTERS,
  SKATE_MAX_PLAYERS,
  SKATE_MIN_PLAYERS,
  SKATE_WORD,
  alivePlayers,
  attempt,
  canUndo,
  cleanNames,
  currentTurn,
  newGame,
  pickTrick,
  randomTrick,
  rematch,
  skatePool,
  undo,
  type SkateGame as Game,
  type SkatePlayer,
  type SkateState,
} from '../skateGame';
import { pairKey, sortTricks } from '../stats';
import { STANCE_LABEL, STANCE_SHORT, samePair, type Pair, type Trick } from '../types';

/* Partie et noms gardés en mémoire le temps de l'ouverture de l'app : passer d'un onglet à l'autre ne la perd pas. */
let savedGame: Game | null = null;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn));
/** Vrai pendant une manche : l'écran passe alors en plein écran, sans barre d'onglets. */
export const useSkateInProgress = () =>
  useSyncExternalStore(subscribe, () => !!savedGame && savedGame.now.phase !== 'over');
let savedNames: string[] = ['', ''];

const playerFallback = (i: number) => t('Joueur {n}', { n: i + 1 });

export function SkateGame() {
  const [game, setGameState] = useState<Game | null>(savedGame);
  const setGame = (g: Game | null) => {
    savedGame = g;
    setGameState(g);
    listeners.forEach((fn) => fn());
  };
  if (!game) return <Setup onStart={(names) => setGame(newGame(names))} />;
  if (game.now.phase === 'over') return <Winner game={game} setGame={setGame} />;
  return <Turn game={game} setGame={setGame} />;
}

/* ── Préparation ───────────────────────────────────────────────────────── */

function Setup({ onStart }: { onStart: (names: string[]) => void }) {
  const [names, setNamesState] = useState<string[]>(savedNames);
  const setNames = (n: string[]) => {
    savedNames = n;
    setNamesState(n);
  };

  return (
    <div>
      <TopBar title={t('Game of S.K.A.T.E.')} meta={t('Un téléphone, de 2 à 4 joueurs')} backTo="/session" />
      <div className="grid gap-5 px-4 py-4">
        <Card className="p-4">
          <h2 className="text-lg font-extrabold">{t('Les règles')}</h2>
          <ul className="mt-2 grid gap-1.5 text-ink-soft">
            <li>{t('Le poseur choisit un trick et le tente.')}</li>
            <li>{t('Posé : chaque autre joueur doit le refaire. Raté = une lettre.')}</li>
            <li>{t('Raté par le poseur : la main passe au joueur suivant.')}</li>
            <li>{t('S-K-A-T-E complet : éliminé. Le dernier en jeu gagne.')}</li>
          </ul>
          <p className="mt-3 text-sm font-semibold text-ink-soft">{t('Rien n’est compté dans ta progression.')}</p>
        </Card>

        <div className="grid gap-2">
          <span className="eyebrow px-1">{t('Joueurs')}</span>
          {names.map((name, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="num w-6 shrink-0 text-center text-sm font-bold text-ink-soft">{i + 1}</span>
              <input
                value={name}
                maxLength={16}
                onChange={(e) => setNames(names.map((n, j) => (j === i ? e.target.value : n)))}
                placeholder={playerFallback(i)}
                aria-label={t('Nom du joueur {n}', { n: i + 1 })}
                className="h-14 min-w-0 flex-1 rounded-[14px] border-2 border-line bg-card px-4 text-lg font-bold outline-none placeholder:font-semibold placeholder:text-faint focus:border-ink"
              />
              <button
                type="button"
                disabled={names.length <= SKATE_MIN_PLAYERS}
                onClick={() => setNames(names.filter((_, j) => j !== i))}
                aria-label={t('Retirer le joueur {n}', { n: i + 1 })}
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[14px] border border-line bg-card active:bg-card-soft disabled:opacity-35"
              >
                <Icon name="close" size={20} />
              </button>
            </div>
          ))}
          {names.length < SKATE_MAX_PLAYERS && (
            <Button className="w-full" onClick={() => setNames([...names, ''])}>
              <Icon name="plus" size={18} />
              {t('Ajouter un joueur')}
            </Button>
          )}
        </div>

        <Button variant="primary" big arrow className="min-h-20 text-xl" onClick={() => onStart(cleanNames(names, playerFallback))}>
          {t('Lancer la partie')}
        </Button>
      </div>
    </div>
  );
}

/* ── Lettres ───────────────────────────────────────────────────────────── */

function Letters({ letters, size = 'md' }: { letters: number; size?: 'md' | 'lg' }) {
  return (
    <span className="flex gap-1" aria-label={tn(letters, '{n} lettre sur {max}', '{n} lettres sur {max}', { max: SKATE_LETTERS })}>
      {[...SKATE_WORD].map((l, i) => (
        <span
          key={i}
          aria-hidden
          className={cx(
            'num flex items-center justify-center rounded-[7px] border font-bold',
            size === 'lg' ? 'h-10 w-10 text-lg' : 'h-8 w-8 text-sm',
            i < letters ? 'border-ink bg-ink text-white' : 'border-ink/30 text-ink/35',
          )}
        >
          {l}
        </span>
      ))}
    </span>
  );
}

function Scoreboard({ state, active }: { state: SkateState; active: number | null }) {
  return (
    <ul className="grid gap-1.5" aria-label={t('Lettres des joueurs')}>
      {state.players.map((p, i) => {
        const out = p.letters >= SKATE_LETTERS;
        const on = i === active;
        return (
          <li
            key={i}
            aria-current={on ? 'true' : undefined}
            className={cx(
              'flex min-h-12 items-center gap-2 rounded-[13px] border px-3 py-1.5',
              on ? 'border-ink bg-card ring-2 ring-ink' : 'border-line bg-card/60',
              out && 'opacity-55',
            )}
          >
            <span className={cx('min-w-0 flex-1 truncate font-bold', out && 'line-through')}>{p.name}</span>
            {i === state.setter && state.phase !== 'over' && (
              <span className="num rounded-[6px] bg-ink px-1.5 py-0.5 text-[10px] font-bold text-white">{t('POSEUR')}</span>
            )}
            {out && <span className="num text-[10px] font-bold">{t('ÉLIMINÉ')}</span>}
            <Letters letters={p.letters} />
          </li>
        );
      })}
    </ul>
  );
}

/* ── Tour de jeu ───────────────────────────────────────────────────────── */

function TrickName({ pair, byId, className }: { pair: Pair; byId: Map<string, Trick>; className?: string }) {
  const trick = byId.get(pair.trickId);
  return (
    <span className={cx('flex min-w-0 items-center gap-2', className)}>
      <BeltDot belt={trick?.belt} size={14} />
      <span className="truncate">{trick?.name ?? t('Trick supprimé')}</span>
    </span>
  );
}

function Turn({ game, setGame }: { game: Game; setGame: (g: Game | null) => void }) {
  const { tricks, stats } = useStats();
  const [flash, setFlash] = useState<{ landed: boolean; n: number } | null>(null);
  const [quitting, setQuitting] = useState(false);
  const pool = useMemo(() => (tricks && stats ? skatePool(tricks, stats) : null), [tricks, stats]);
  const sorted = useMemo(() => sortTricks((tricks ?? []).filter((x) => !x.archived)), [tricks]);
  if (!tricks || !pool) return null;

  const byId = trickMap(tricks);
  const s = game.now;
  const turn = currentTurn(s)!;
  const player: SkatePlayer = s.players[turn.player];
  const setterName = s.players[s.setter].name;
  const picked = s.trick;
  const valid = !!picked;

  const tap = (landed: boolean) => {
    if (!valid) return;
    const next = attempt(game, landed);
    const eliminated = next.now.players.some((p, i) => p.letters >= SKATE_LETTERS && s.players[i].letters < SKATE_LETTERS);
    haptic(landed && !eliminated ? 'landed' : 'missed');
    setFlash({ landed, n: Date.now() });
    setGame(next);
  };

  const choose = (p: Pair | null) => {
    haptic('tap');
    setGame(pickTrick(game, p));
  };

  const lastPrev = game.past[game.past.length - 1];

  return (
    <div className="flex min-h-dvh flex-col">
      {flash && (
        <div
          key={flash.n}
          className={cx('flash pointer-events-none fixed inset-0 z-50', flash.landed ? 'bg-landed/50' : 'bg-missed/50')}
          onAnimationEnd={() => setFlash(null)}
        />
      )}
      <header className="flex items-center gap-2 px-3 pt-[calc(env(safe-area-inset-top)+0.5rem)]">
        <button
          type="button"
          onClick={() => go('/session')}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] border border-line bg-card active:bg-card-soft"
          aria-label={t('Retour')}
        >
          <Icon name="arrowLeft" size={22} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="eyebrow">{t('Game of S.K.A.T.E.')}</div>
          <div className="truncate font-bold">{tn(alivePlayers(s).length, '{n} joueur en jeu', '{n} joueurs en jeu')}</div>
        </div>
        <Button onClick={() => setQuitting(true)}>{t('Quitter')}</Button>
      </header>

      {quitting && (
        <div className="px-4 pt-3">
          <Card className="grid gap-3 p-4">
            <p className="font-bold">{t('Abandonner la partie en cours ?')}</p>
            <div className="grid grid-cols-2 gap-2">
              <Button onClick={() => setQuitting(false)}>{t('Continuer')}</Button>
              <Button
                variant="danger"
                onClick={() => {
                  setQuitting(false);
                  setGame(null);
                }}
              >
                {t('Abandonner')}
              </Button>
            </div>
          </Card>
        </div>
      )}

      <div className="px-4 pt-3">
        <Scoreboard state={s} active={turn.player} />
      </div>

      <div className="grid gap-2 px-4 pt-4">
        <div className="px-1">
          <div className="eyebrow">{turn.role === 'setter' ? t('Pose un trick') : t('Refais le trick de {name}', { name: setterName })}</div>
          <div className="truncate text-3xl leading-tight font-extrabold tracking-tight">{t('À {name}', { name: player.name })}</div>
        </div>

        {turn.role === 'matcher' && picked ? (
          <Card className="flex min-h-16 items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <TrickName pair={picked} byId={byId} className="text-2xl font-extrabold" />
              <div className="eyebrow mt-0.5">{STANCE_LABEL[picked.stance]}</div>
            </div>
          </Card>
        ) : (
          <SetterPicker
            picked={picked}
            pool={pool.pairs}
            fromStatus={pool.fromStatus}
            used={s.used}
            sorted={sorted}
            byId={byId}
            onPick={choose}
          />
        )}
      </div>

      <div className="grid min-h-36 flex-1 grid-cols-2 gap-2 px-3 pt-4">
        <button
          type="button"
          disabled={!valid}
          onClick={() => tap(false)}
          aria-label={t('{name} a raté', { name: player.name })}
          className="key rounded-[22px] border-ink bg-missed text-4xl font-extrabold tracking-wide text-ink [--edge:8px] disabled:opacity-35"
        >
          {t('RATÉ')}
        </button>
        <button
          type="button"
          disabled={!valid}
          onClick={() => tap(true)}
          aria-label={t('{name} a posé', { name: player.name })}
          className="key rounded-[22px] border-ink bg-landed text-4xl font-extrabold tracking-wide text-ink [--edge:8px] disabled:opacity-35"
        >
          {t('POSÉ')}
        </button>
      </div>
      <div className="pb-safe px-3 pt-2 pb-2">
        <Button
          className="min-h-16 w-full"
          disabled={!canUndo(game)}
          onClick={() => {
            haptic('tap');
            setGame(undo(game));
          }}
        >
          <Icon name="undo" size={18} />
          {lastPrev ? t('Annuler · {name}', { name: lastPrev.players[currentTurn(lastPrev)!.player].name }) : t('Annuler le dernier essai')}
        </Button>
      </div>
    </div>
  );
}

function SetterPicker({
  picked,
  pool,
  fromStatus,
  used,
  sorted,
  byId,
  onPick,
}: {
  picked: Pair | null;
  pool: Pair[];
  fromStatus: boolean;
  used: ReturnType<typeof pairKey>[];
  sorted: Trick[];
  byId: Map<string, Trick>;
  onPick: (p: Pair | null) => void;
}) {
  const pickedTrick = picked ? byId.get(picked.trickId) : undefined;
  if (!sorted.length) return <Empty>{t('Ajoute des tricks au répertoire pour jouer.')}</Empty>;
  const usedSet = new Set(used);

  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-2 px-1">
        <span className="eyebrow">{fromStatus ? t('Tes tricks solides') : t('Ton répertoire')}</span>
        <button
          type="button"
          onClick={() => onPick(randomTrick(pool, picked ? [...used, pairKey(picked.trickId, picked.stance)] : used))}
          className="flex min-h-11 items-center gap-1.5 rounded-[13px] border border-ink bg-ink px-3 text-sm font-bold text-white active:opacity-80"
        >
          {t('Au hasard')}
        </button>
      </div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="radiogroup" aria-label={t('Tricks proposés')}>
        {pool.map((p) => {
          const on = samePair(picked, p);
          const done = usedSet.has(pairKey(p.trickId, p.stance));
          return (
            <button
              key={pairKey(p.trickId, p.stance)}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onPick(p)}
              className={cx(
                'h-12 shrink-0 rounded-[13px] border px-3 text-sm font-bold whitespace-nowrap',
                on ? 'border-ink bg-ink text-white' : 'border-line bg-card',
                done && !on && 'opacity-60',
              )}
            >
              {byId.get(p.trickId)?.name} <span className="num opacity-70">{STANCE_SHORT[p.stance]}</span>
            </button>
          );
        })}
      </div>
      <div className="grid gap-2">
        <select
          aria-label={t('Autre trick')}
          value={pickedTrick ? pickedTrick.id : ''}
          onChange={(e) => {
            const tr = byId.get(e.target.value);
            if (!tr) return;
            const stance = picked && tr.stances.includes(picked.stance) ? picked.stance : tr.stances.includes('regular') ? 'regular' : tr.stances[0];
            onPick({ trickId: tr.id, stance });
          }}
          className="h-14 w-full min-w-0 rounded-[14px] border-2 border-line bg-card px-4 pr-10 text-lg font-bold outline-none focus:border-ink"
        >
          <option value="" disabled>
            {t('Autre trick…')}
          </option>
          {sorted.map((tr) => (
            <option key={tr.id} value={tr.id}>
              {tr.name}
            </option>
          ))}
        </select>
        {pickedTrick && pickedTrick.stances.length > 1 ? (
          <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${pickedTrick.stances.length}, minmax(0, 1fr))` }} role="radiogroup" aria-label={t('Position')}>
            {pickedTrick.stances.map((st) => {
              const on = picked?.stance === st;
              return (
                <button
                  key={st}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => onPick({ trickId: pickedTrick.id, stance: st })}
                  className={cx('h-12 rounded-[13px] border text-[13px] font-bold uppercase', on ? 'border-ink bg-ink text-white' : 'border-line bg-card')}
                >
                  {STANCE_LABEL[st]}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* ── Fin de partie ─────────────────────────────────────────────────────── */

function Winner({ game, setGame }: { game: Game; setGame: (g: Game | null) => void }) {
  const s = game.now;
  const winner = s.players[s.winner ?? 0];
  const ranking = s.players.map((p, i) => ({ ...p, i })).sort((a, b) => a.letters - b.letters);

  return (
    <div>
      <TopBar title={t('Game of S.K.A.T.E.')} meta={t('Partie terminée')} backTo="/session" />
      <div className="grid gap-5 px-4 py-4">
        <Card className="grid justify-items-center gap-2 px-4 py-8 text-center">
          <span className="eyebrow">{t('Vainqueur')}</span>
          <h2 className="max-w-full truncate text-5xl leading-tight font-extrabold tracking-tight">{winner.name}</h2>
          <Letters letters={winner.letters} size="lg" />
          <p className="mt-1 font-semibold text-ink-soft">
            {winner.letters === 0 ? t('Sans prendre une lettre.') : tn(winner.letters, 'Avec {n} lettre.', 'Avec {n} lettres.')}
          </p>
        </Card>

        <ol className="grid gap-1.5" aria-label={t('Classement')}>
          {ranking.map((p, rank) => (
            <li key={p.i} className="flex min-h-12 items-center gap-3 rounded-[13px] border border-line bg-card/60 px-3 py-1.5">
              <span className="num w-5 text-sm font-bold text-ink-soft">{rank + 1}</span>
              <span className="min-w-0 flex-1 truncate font-bold">{p.name}</span>
              <Letters letters={p.letters} />
            </li>
          ))}
        </ol>

        <div className="grid gap-2">
          <Button variant="primary" big arrow className="min-h-20 text-xl" onClick={() => setGame(rematch(game))}>
            {t('Rejouer')}
          </Button>
          <Button big arrow onClick={() => setGame(null)}>
            {t('Changer les joueurs')}
          </Button>
          <Button
            onClick={() => {
              haptic('tap');
              setGame(undo(game));
            }}
          >
            <Icon name="undo" size={18} />
            {t('Annuler le dernier essai')}
          </Button>
        </div>
      </div>
    </div>
  );
}
