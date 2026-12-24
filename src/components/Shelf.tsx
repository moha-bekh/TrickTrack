import { useState } from 'react';
import { actions } from '../actions';
import { DEVICE_KEYS, useDevice } from '../device';
import { isPinned } from '../focus';
import { labels, t, tn } from '../i18n';
import { go } from '../router';
import { live } from '../session';
import { SHELF_FILTERS, defaultShelf, shelf, shelfCounts, type ShelfFilter, type ShelfRow } from '../shelf';
import { formatScore, type PairKey, type PairStats } from '../stats';
import { STANCE_LABEL, type Focus, type Trick } from '../types';
import { Icon } from './icons';
import { BeltDot, Card, Empty, STATUS_CLASS, cx, daysAgo, pinMessage } from './ui';

const FILTER_LABEL: Record<ShelfFilter, string> = labels({
  unlocked: 'Débloqués',
  progress: 'Rodage',
  solid: 'Solides',
  acquired: 'Acquis',
  never: 'Jamais posés',
});
const FILTER_HINT: Record<ShelfFilter, string> = labels({
  unlocked: 'Posés en libre, pas encore évalués. Les moins posés en premier.',
  progress: 'En évaluation. Ceux qui passent le mieux en premier.',
  solid: 'Tes tricks solides, les meilleurs scores en premier.',
  acquired: 'Ce que tu maîtrises. De quoi faire le show.',
  never: 'Pas encore posés, dans l’ordre de progression.',
});
const PAGE = 20;

/**
 * Accueil, vue liste : les couples par statut, pour piocher quoi bosser.
 * Pendant une session, « + Séance » ajoute le couple à la sélection du mode libre ; sinon on l'épingle dans « À bosser ».
 */
export function Shelf({
  tricks,
  stats,
  focus,
  sessionActive,
}: {
  tricks: Trick[];
  stats: Map<PairKey, PairStats>;
  focus: Focus[];
  sessionActive: boolean;
}) {
  const counts = shelfCounts(tricks, stats);
  const [stored, setFilter] = useDevice<ShelfFilter | null>(DEVICE_KEYS.shelfFilter, null);
  const filter = stored && SHELF_FILTERS.includes(stored) ? stored : defaultShelf(counts);
  const [limit, setLimit] = useState(PAGE);
  const [msg, setMsg] = useState<string | null>(null);
  const rows = shelf(tricks, stats, filter);

  const pick = (f: ShelfFilter) => {
    setFilter(f);
    setLimit(PAGE);
    setMsg(null);
  };

  return (
    <div className="px-4">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2" role="radiogroup" aria-label={t('Filtrer par statut')}>
        {SHELF_FILTERS.map((f) => {
          const on = f === filter;
          return (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => pick(f)}
              className={cx(
                'flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-bold whitespace-nowrap',
                on ? 'border-ink bg-ink text-white' : 'border-line bg-card',
              )}
            >
              <span className={cx('inline-block h-2.5 w-2.5 rounded-[3px] ring-1 ring-ink/20', STATUS_CLASS[f].split(' ')[0])} aria-hidden />
              {FILTER_LABEL[f]}
              <span className={cx('num text-xs', on ? 'text-white/70' : 'text-ink-soft')}>{counts[f]}</span>
            </button>
          );
        })}
      </div>
      <p className="px-1 pb-3 text-sm text-ink-soft">{FILTER_HINT[filter]}</p>
      {msg && <p className="mb-2 px-1 text-sm font-bold">{msg}</p>}

      {rows.length === 0 ? (
        <Empty>{t('Rien ici pour l’instant.')}</Empty>
      ) : (
        <Card className="divide-y divide-line">
          {rows.slice(0, limit).map((r) => (
            <Row
              key={`${r.trickId}|${r.stance}`}
              row={r}
              pinned={isPinned(focus, r)}
              sessionActive={sessionActive}
              onMsg={setMsg}
            />
          ))}
        </Card>
      )}
      {rows.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((n) => n + PAGE)}
          className="mt-2 min-h-11 w-full text-sm font-bold underline decoration-2 underline-offset-4"
        >
          {t('Voir {n} de plus', { n: Math.min(PAGE, rows.length - limit) })}
        </button>
      )}
    </div>
  );
}

function Row({ row: r, pinned, sessionActive, onMsg }: { row: ShelfRow; pinned: boolean; sessionActive: boolean; onMsg: (m: string) => void }) {
  const pair = { trickId: r.trickId, stance: r.stance };
  const detail =
    r.status === 'never'
      ? `${t('NIV')} ${r.trick.level}`
      : [
          r.score !== null ? `${formatScore(r.score)}/10` : null,
          r.landedTotal ? tn(r.landedTotal, 'posé une fois', 'posé {n} fois') : null,
          r.lastAt ? daysAgo(r.lastAt) : null,
        ]
          .filter(Boolean)
          .join(' · ');
  return (
    <div className="flex items-center gap-2 py-1.5 pr-2 pl-4">
      <button type="button" className="min-w-0 flex-1 py-1.5 text-left" onClick={() => go(`/trick/${r.trickId}/${r.stance}`)}>
        <div className="flex items-center gap-1.5">
          <BeltDot belt={r.trick.belt} size={10} />
          <span className="truncate font-bold">{r.trick.name}</span>
          <span className="eyebrow shrink-0">{STANCE_LABEL[r.stance]}</span>
        </div>
        <div className="num mt-0.5 truncate text-[13px] text-ink-soft">{detail}</div>
      </button>
      {sessionActive ? (
        <button
          type="button"
          onClick={async () => {
            await live.addPick(pair);
            onMsg(t('{name} ajouté à la séance.', { name: `${r.trick.name} ${STANCE_LABEL[r.stance]}` }));
          }}
          aria-label={t('Ajouter {name} à la séance', { name: `${r.trick.name} ${STANCE_LABEL[r.stance]}` })}
          className="flex h-11 shrink-0 items-center gap-1 rounded-[12px] border border-line bg-card-soft px-2.5 text-sm font-bold"
        >
          <Icon name="plus" size={16} />
          {t('Séance')}
        </button>
      ) : (
        <button
          type="button"
          aria-pressed={pinned}
          onClick={async () => onMsg(pinMessage(await actions.togglePin(pair)) ?? '')}
          aria-label={pinned ? t('Retirer {name} de « À bosser »', { name: r.trick.name }) : t('Épingler {name}', { name: r.trick.name })}
          className={cx('flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border', pinned ? 'border-ink bg-ink text-white' : 'border-line bg-card-soft')}
        >
          <Icon name={pinned ? 'check' : 'pin'} size={18} />
        </button>
      )}
    </div>
  );
}
