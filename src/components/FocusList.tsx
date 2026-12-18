import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { actions } from '../actions';
import { t } from '../i18n';
import { haptic } from '../native';
import { STATUS_LABEL } from '../rules';
import { formatScore, pairKey, type PairStats } from '../stats';
import { STANCE_LABEL, type Focus, type Trick } from '../types';
import { Icon } from './icons';
import { BeltDot, STATUS_CLASS, cx } from './ui';

const GAP = 8;

/**
 * « À bosser » : glisser la poignée pour changer l'ordre (le premier ouvre la session),
 * flèches haut/bas au clavier, petite croix pour désépingler.
 */
export function FocusList({
  focus,
  byId,
  stats,
  onOpen,
}: {
  focus: Focus[];
  byId: Map<string, Trick>;
  stats: Map<string, PairStats>;
  onOpen: (f: Focus) => void;
}) {
  // Ordre affiché pendant et juste après un glisser, en attendant la base.
  const [pending, setPending] = useState<Focus[] | null>(null);
  const [drag, setDrag] = useState<{ index: number; dy: number; stride: number } | null>(null);
  const start = useRef(0);
  const items = useRef<(HTMLLIElement | null)[]>([]);

  const synced = pending && pending.length === focus.length && pending.every((p, i) => pairKey(p.trickId, p.stance) === pairKey(focus[i].trickId, focus[i].stance));
  // L'ordre en attente ne vaut que pour les mêmes couples (un retrait ou un ajout repasse sur la base).
  const sameSet = pending && pending.length === focus.length && pending.every((p) => focus.some((f) => pairKey(f.trickId, f.stance) === pairKey(p.trickId, p.stance)));
  const list = pending && sameSet && !synced ? pending : focus;
  const target = drag ? Math.max(0, Math.min(list.length - 1, drag.index + Math.round(drag.dy / drag.stride))) : -1;

  const commit = (from: number, to: number) => {
    if (from === to) return;
    const next = [...list];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setPending(next);
    haptic('tap');
    void actions.setFocusOrder(next);
  };

  const down = (e: PointerEvent<HTMLButtonElement>, index: number) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = e.clientY;
    const h = items.current[index]?.getBoundingClientRect().height ?? 80;
    setDrag({ index, dy: 0, stride: h + GAP });
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    if (!drag) return;
    const dy = e.clientY - start.current;
    const before = target;
    const after = Math.max(0, Math.min(list.length - 1, drag.index + Math.round(dy / drag.stride)));
    if (after !== before) haptic('tap');
    setDrag({ ...drag, dy });
  };
  const up = () => {
    if (!drag) return;
    commit(drag.index, target);
    setDrag(null);
  };
  const key = (e: KeyboardEvent, index: number) => {
    const to = e.key === 'ArrowUp' ? index - 1 : e.key === 'ArrowDown' ? index + 1 : -1;
    if (to < 0 || to >= list.length) return;
    e.preventDefault();
    commit(index, to);
  };

  return (
    <ul className="grid gap-2">
      {list.map((f, i) => {
        const trick = byId.get(f.trickId);
        const s = stats.get(pairKey(f.trickId, f.stance));
        if (!trick || !s) return null;
        const name = `${trick.name} ${STANCE_LABEL[f.stance]}`;
        const dragging = drag?.index === i;
        // Les autres cartes s'écartent pour laisser la place.
        let shift = 0;
        if (drag && !dragging) {
          if (drag.index < i && i <= target) shift = -drag.stride;
          if (target <= i && i < drag.index) shift = drag.stride;
        }
        return (
          <li
            key={pairKey(f.trickId, f.stance)}
            ref={(el) => {
              items.current[i] = el;
            }}
            className={cx(
              'flex items-center rounded-[18px] border border-line bg-card',
              dragging ? 'relative z-10 shadow-[0_12px_28px_rgba(11,10,16,0.25)]' : 'focus-shift',
            )}
            style={{ transform: dragging ? `translateY(${drag.dy}px) scale(1.02)` : shift ? `translateY(${shift}px)` : undefined }}
          >
            {list.length > 1 && (
              <button
                type="button"
                aria-label={t('Déplacer {name}', { name })}
                aria-describedby="focus-drag-hint"
                className="grid h-14 w-9 shrink-0 cursor-grab touch-none place-items-center text-ink-soft"
                onPointerDown={(e) => down(e, i)}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={() => setDrag(null)}
                onKeyDown={(e) => key(e, i)}
              >
                <Icon name="grip" size={20} />
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpen(f)}
              className={cx('flex min-w-0 flex-1 items-center gap-3 py-2 pr-1 text-left', list.length > 1 ? 'pl-0' : 'pl-4')}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-lg font-bold">
                  <BeltDot belt={trick.belt} /> <span className="truncate">{trick.name}</span>
                </div>
                <div className="eyebrow">
                  {STANCE_LABEL[f.stance]} · {STATUS_LABEL[s.status]}
                </div>
              </div>
              {s.score !== null && (
                <span className={cx('num grid h-11 min-w-11 place-items-center rounded-[10px] px-1.5 text-base font-bold ring-1 ring-ink/20', STATUS_CLASS[s.status])}>
                  {formatScore(s.score)}
                </span>
              )}
            </button>
            <button
              type="button"
              aria-label={t('Retirer {name} de « À bosser »', { name })}
              className="grid h-11 w-10 shrink-0 place-items-center text-ink-soft"
              onClick={() => {
                setPending(null);
                void actions.togglePin(f);
              }}
            >
              <Icon name="close" size={16} />
            </button>
          </li>
        );
      })}
      <p id="focus-drag-hint" className="sr-only">
        {t('Glisse pour changer l’ordre, ou flèches haut et bas. Le premier ouvre ta prochaine session.')}
      </p>
    </ul>
  );
}
