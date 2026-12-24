import { useState } from 'react';
import { actions } from '../actions';
import { useSpotSummaries } from '../hooks';
import { t } from '../i18n';
import { Icon } from './icons';
import { cx } from './ui';

/**
 * Choix du spot : tes spots du plus récent au plus ancien, sur une ligne qui défile (pas de mur de pastilles
 * quand on a beaucoup de spots), ou un nouveau. Toucher le spot choisi le retire.
 */
export function SpotPicker({ value, onChange }: { value: string | null; onChange: (id: string | null) => void }) {
  const spots = useSpotSummaries();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  if (!spots) return null;

  const add = async () => {
    if (!name.trim()) return;
    onChange(await actions.addSpot(name));
    setName('');
    setAdding(false);
  };

  return (
    <div className="grid gap-2">
      <div className="-mx-4 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" role="radiogroup" aria-label={t('Spot')}>
        {spots.map(({ spot }) => {
          const on = spot.id === value;
          return (
            <button
              key={spot.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(on ? null : spot.id)}
              className={cx('min-h-11 shrink-0 snap-start rounded-full px-4 text-[15px] font-bold whitespace-nowrap', on ? 'bg-ink text-white' : 'border border-line bg-deep text-ink')}
            >
              {spot.name}
            </button>
          );
        })}
        {!adding && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="inline-flex min-h-11 shrink-0 snap-start items-center gap-1.5 rounded-full border border-dashed whitespace-nowrap border-ink/40 px-4 text-[15px] font-bold text-ink"
          >
            <Icon name="plus" size={16} />
            {spots.length ? t('Nouveau spot') : t('Ajouter un spot')}
          </button>
        )}
      </div>
      {adding && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('Skatepark, parking…')}
            aria-label={t('Nom du spot')}
            className="h-12 min-w-0 flex-1 rounded-[14px] border-2 border-line bg-card px-3 text-base font-semibold outline-none placeholder:text-faint focus:border-ink"
          />
          <button type="submit" className="h-12 rounded-[14px] bg-ink px-4 font-bold text-white disabled:opacity-50" disabled={!name.trim()}>
            {t('Ajouter')}
          </button>
          <button type="button" aria-label={t('Annuler')} className="grid h-12 w-10 place-items-center text-ink-soft" onClick={() => setAdding(false)}>
            <Icon name="close" size={16} />
          </button>
        </form>
      )}
    </div>
  );
}
