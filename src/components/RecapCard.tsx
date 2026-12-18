import { Icon } from './icons';
import { locale, t } from '../i18n';
import { monthKey, monthLabel } from '../recap';
import { useHomeRecapMonth } from '../useRecap';

/** Carte d'accueil, les premiers jours du mois : « Ton bilan de novembre est prêt ». Rien sinon. */
export function RecapCard() {
  const month = useHomeRecapMonth();
  if (!month) return null;
  const name = new Date(month.year, month.month, 1).toLocaleDateString(locale(), { month: 'long' });
  return (
    <a
      href={`#/recap/${monthKey(month)}`}
      className="mt-3 flex min-h-16 items-center gap-3 rounded-[18px] border border-line bg-card px-4 py-3 active:bg-card-soft"
      aria-label={t('Ton bilan est prêt : {month}', { month: monthLabel(month, locale()) })}
    >
      <div className="min-w-0 flex-1">
        <div className="eyebrow">{t('Bilan du mois')}</div>
        <div className="font-bold">{t('Ton bilan est prêt : {month}', { month: name })}</div>
      </div>
      <Icon name="arrowRight" size={22} className="shrink-0" />
    </a>
  );
}
