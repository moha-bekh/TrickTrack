import { useMemo, useState } from 'react';
import { actions } from '../actions';
import { Medal } from '../components/medals';
import { Icon } from '../components/icons';
import { BeltDot, Button, Card, Empty, Section, TopBar, cx, pinMessage } from '../components/ui';
import { isPinned } from '../focus';
import { trickMap, useBeltProgress, useFocus, useStats } from '../hooks';
import { t, tn } from '../i18n';
import { nextUnlocked, pathNodes, type PathNode } from '../path';
import { STATUS_LABEL } from '../rules';
import { go } from '../router';
import { formatScore } from '../stats';
import { BELTS, BELT_LABEL, CATEGORIES, CATEGORY_LABEL, STANCE_LABEL, type Belt, type Trick } from '../types';

/** Parcours de progression : les tricks se débloquent quand leurs prérequis sont au moins solides. */
export function Path() {
  const { tricks, stats } = useStats();
  const focus = useFocus();
  const belts = useBeltProgress();
  const [msg, setMsg] = useState<string | null>(null);
  const nodes = useMemo(() => (tricks && stats ? pathNodes(tricks, stats) : undefined), [tricks, stats]);
  if (!tricks || !nodes || !focus) return null;

  const byId = trickMap(tricks);
  const next = nextUnlocked(nodes);
  const done = nodes.filter((n) => n.state === 'done').length;
  const groups: { belt?: Belt; nodes: PathNode[] }[] = [
    ...BELTS.map((belt) => ({ belt, nodes: nodes.filter((n) => n.trick.belt === belt) })),
    { belt: undefined, nodes: nodes.filter((n) => !n.trick.belt) },
  ].filter((g) => g.nodes.length);

  return (
    <div>
      <TopBar title={t('Parcours')} meta={tn(done, '{n} trick sur {total} validé', '{n} tricks sur {total} validés', { total: nodes.length })} backTo={true} />

      <Section title={t('Prochains tricks à apprendre')}>
        {msg && <p className="mb-2 text-sm font-bold text-bad" role="status">{msg}</p>}
        {next.length === 0 ? (
          <Empty>{t('Tout ce qui est débloqué est validé. Ajoute des tricks depuis le répertoire pour continuer.')}</Empty>
        ) : (
          <Card className="divide-y divide-line px-4">
            {next.map((n) => {
              const pair = { trickId: n.trick.id, stance: n.stance };
              const pinned = isPinned(focus, pair);
              return (
                <div key={n.trick.id} className="flex items-center gap-3 py-2.5">
                  <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left" onClick={() => go(`/trick/${n.trick.id}/${n.stance}`)}>
                    <BeltDot belt={n.trick.belt} size={11} />
                    <span className="min-w-0">
                      <span className="block truncate font-bold">{n.trick.name}</span>
                      <span className="block text-sm text-ink-soft">{nodeMeta(n)}</span>
                    </span>
                  </button>
                  <Button
                    variant={pinned ? 'primary' : 'ghost'}
                    aria-pressed={pinned}
                    aria-label={pinned ? t('Retirer {name} de « À bosser »', { name: n.trick.name }) : t('Épingler {name}', { name: n.trick.name })}
                    onClick={async () => setMsg(pinMessage(await actions.togglePin(pair)))}
                  >
                    <Icon name={pinned ? 'check' : 'pin'} size={18} />
                    {pinned ? t('Épinglé') : t('Épingler')}
                  </Button>
                </div>
              );
            })}
          </Card>
        )}
      </Section>

      {groups.map((g) => {
        const unlocked = g.belt ? !!belts?.find((p) => p.belt === g.belt)?.unlocked : false;
        const groupDone = g.nodes.filter((n) => n.state === 'done').length;
        return (
          <section key={g.belt ?? 'none'} className="px-4 pt-3 pb-2" aria-labelledby={`path-${g.belt ?? 'none'}`}>
            <div className="mb-2 flex items-center gap-3 px-1">
              {g.belt ? <Medal belt={g.belt} locked={!unlocked} size={36} /> : <span className="h-9 w-9 shrink-0 rounded-full border-[1.5px] border-dashed border-ink/50" aria-hidden />}
              <h2 id={`path-${g.belt ?? 'none'}`} className="flex-1 text-lg font-extrabold">
                {g.belt ? t('Médaille {name}', { name: BELT_LABEL[g.belt] }) : t('Sans médaille')}
              </h2>
              <span className="num text-sm font-bold">
                {groupDone}/{g.nodes.length}
              </span>
            </div>
            {g.belt ? (
              <Trail nodes={g.nodes} byId={byId} />
            ) : (
              // Sans médaille : un fil par catégorie (manual, curb, rampe…), chacun se lit de haut en bas.
              CATEGORIES.map((c) => {
                const list = g.nodes.filter((n) => n.trick.category === c);
                if (!list.length) return null;
                return (
                  <div key={c} className="pt-1">
                    <h3 className="eyebrow px-1 pt-2 pb-1">{CATEGORY_LABEL[c]}</h3>
                    <Trail nodes={list} byId={byId} />
                  </div>
                );
              })
            )}
          </section>
        );
      })}
    </div>
  );
}

/** Le fil vertical d'étapes. */
function Trail({ nodes, byId }: { nodes: PathNode[]; byId: Map<string, Trick> }) {
  return (
    <ol className="relative">
      <span aria-hidden className="absolute top-3 bottom-3 left-[13px] w-[2px] bg-ink/25" />
      {nodes.map((n) => (
        <li key={n.trick.id} className="relative grid grid-cols-[28px_1fr] items-center gap-2 py-1">
          <Dot state={n.state} />
          <NodeChip node={n} byId={byId} />
        </li>
      ))}
    </ol>
  );
}

function nodeMeta(n: PathNode): string {
  const stance = n.stance === 'regular' ? '' : `${STANCE_LABEL[n.stance]} · `;
  return n.score === null ? `${stance}${t('Pas encore tenté')}` : `${stance}${STATUS_LABEL[n.status]} · ${formatScore(n.score)}/10`;
}

/** « Ollie solide », « Kickturn fakie solide »… */
function requirementText(n: PathNode, byId: Map<string, Trick>): string {
  return n.missing
    .map((m) => {
      const name = byId.get(m.trickId)?.name ?? m.trickId;
      const stance = m.stance === 'regular' ? '' : ` ${STANCE_LABEL[m.stance].toLowerCase()}`;
      return `${name}${stance} ${STATUS_LABEL[m.min].toLowerCase()}`;
    })
    .join(', ');
}

function Dot({ state }: { state: PathNode['state'] }) {
  return (
    <span
      aria-hidden
      className={cx(
        'relative z-[1] flex h-7 w-7 items-center justify-center justify-self-center rounded-full',
        state === 'done' && 'bg-ink text-white',
        state === 'unlocked' && 'border-2 border-ink bg-card',
        state === 'locked' && 'border-[1.5px] border-dashed border-ink/50 bg-page',
      )}
    >
      {state === 'done' && <Icon name="check" size={16} />}
      {state === 'locked' && <Lock />}
    </span>
  );
}

function Lock() {
  return (
    <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="text-faint">
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

function NodeChip({ node: n, byId }: { node: PathNode; byId: Map<string, Trick> }) {
  const stateLabel = n.state === 'done' ? t('Validé') : n.state === 'unlocked' ? t('Débloqué') : t('Verrouillé');
  const need = n.state === 'locked' ? t('Il faut : {list}', { list: requirementText(n, byId) }) : null;
  return (
    <button
      type="button"
      onClick={() => go(`/trick/${n.trick.id}/${n.stance}`)}
      aria-label={[n.trick.name, stateLabel, need ?? nodeMeta(n)].join(', ')}
      className={cx(
        'flex min-h-14 w-full items-center gap-3 rounded-[14px] px-3.5 py-2 text-left transition-transform active:scale-[.98] motion-reduce:transition-none motion-reduce:active:scale-100',
        n.state === 'done' && cx('border border-ink', n.status === 'acquired' ? 'bg-acquired' : 'bg-solid'),
        n.state === 'unlocked' && 'border-2 border-ink bg-card',
        n.state === 'locked' && 'border-[1.5px] border-dashed border-ink/40 text-faint',
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold">{n.trick.name}</span>
        <span className={cx('block text-sm', n.state === 'locked' ? 'text-faint' : 'text-ink-soft')}>
          {need ?? nodeMeta(n)}
        </span>
      </span>
      <span className="num shrink-0 text-[11px] font-bold uppercase">
        {t('NIV')} {n.trick.level}
      </span>
      <Icon name="arrowRight" size={18} />
    </button>
  );
}
