import { useEffect, useMemo, useState } from 'react';
import { Button, Empty, TopBar, cx } from '../components/ui';
import { Icon } from '../components/icons';
import { trickMap, useTricks } from '../hooks';
import { locale, t, tn } from '../i18n';
import { RECAP_HOME_DAYS, monthKey, monthLabel, parseMonthKey, prevMonth, sameMonth, type Month, type MonthRecap } from '../recap';
import { RECAP_HEIGHT, RECAP_WIDTH, canvasBlob, drawRecap, recapFilename } from '../recapImage';
import { shareImage } from '../shareImage';
import { BELT_LABEL } from '../types';
import { useMonthRecap, useRecapMonths } from '../useRecap';

/** Bilan du mois : choix du mois, aperçu de l'image, partage. Route : #/recap ou #/recap/2026-11. */
export function Recap({ month: initialKey }: { month?: string }) {
  const months = useRecapMonths();
  const [picked, setPicked] = useState<Month | null>(() => (initialKey ? parseMonthKey(initialKey) : null));
  const month = useMemo(() => {
    if (!months) return null;
    if (picked && months.some((m) => sameMonth(m, picked))) return picked;
    // Début de mois : le mois qui vient de finir plutôt qu'un mois en cours presque vide.
    const [current, previous] = months;
    return new Date().getDate() <= RECAP_HOME_DAYS && previous && sameMonth(previous, prevMonth(current)) ? previous : current;
  }, [months, picked]);
  const recap = useMonthRecap(month);
  const byId = trickMap(useTricks());

  if (!months || !month) return null;
  const i = months.findIndex((m) => sameMonth(m, month));
  const older = months[i + 1];
  const newer = months[i - 1];

  return (
    <div>
      <TopBar title={t('Bilan du mois')} meta={t('Image à partager')} backTo />
      <div className="flex items-center gap-2 px-4 pt-2">
        <button
          type="button"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] border border-line bg-card active:bg-card-soft disabled:opacity-40"
          aria-label={t('Mois précédent')}
          disabled={!older}
          onClick={() => older && setPicked(older)}
        >
          <Icon name="arrowLeft" size={22} />
        </button>
        <div className="min-w-0 flex-1 text-center">
          <div className="truncate text-lg font-extrabold" aria-live="polite">{monthLabel(month, locale())}</div>
          {recap && <div className="num text-xs font-bold text-ink-soft uppercase">{tn(recap.sessions, '{n} session', '{n} sessions')}</div>}
        </div>
        <button
          type="button"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] border border-line bg-card active:bg-card-soft disabled:opacity-40"
          aria-label={t('Mois suivant')}
          disabled={!newer}
          onClick={() => newer && setPicked(newer)}
        >
          <Icon name="arrowRight" size={22} />
        </button>
      </div>
      {recap && (recap.sessions === 0 ? (
        <div className="p-4">
          <Empty>{t('Pas encore de session ce mois-ci. Le bilan se remplit à chaque session.')}</Empty>
        </div>
      ) : (
        <RecapPreview key={monthKey(month)} recap={recap} trickName={(id) => byId.get(id)?.name ?? '?'} />
      ))}
    </div>
  );
}

function RecapPreview({ recap, trickName }: { recap: MonthRecap; trickName: (id: string) => string }) {
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const names = recap.pairsGained.map((p) => trickName(p.trickId)).join('|');

  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    drawRecap({ recap, trickName })
      .then(canvasBlob)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setImage({ blob, url });
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
    // trickName change à chaque rendu : on suit les noms affichés.
  }, [recap, names]);

  const alt = [
    t('Bilan · {month}', { month: monthLabel(recap.month, locale()) }),
    tn(recap.sessions, '{n} session', '{n} sessions'),
    tn(recap.attempts, '{n} essai', '{n} essais'),
    t('{n}% posés', { n: recap.landedRate }),
    tn(recap.pairsGained.length, '{n} trick gagné', '{n} tricks gagnés'),
    recap.medalsUnlocked.length ? recap.medalsUnlocked.map((b) => BELT_LABEL[b]).join(', ') : null,
    recap.bestSpot?.spot.name ?? null,
  ]
    .filter(Boolean)
    .join(' · ');

  async function share() {
    if (!image) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await shareImage(image.blob, recapFilename(recap), t('Mon bilan TrickTrack'));
      if (r === 'downloaded') setMsg(t('Image enregistrée dans tes téléchargements.'));
    } catch {
      setMsg(t('Partage impossible. Réessaie.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 px-4 pt-4 pb-8">
      <div
        className={cx('overflow-hidden rounded-[18px] border border-line bg-card', !image && 'animate-pulse motion-reduce:animate-none')}
        style={{ aspectRatio: `${RECAP_WIDTH} / ${RECAP_HEIGHT}` }}
      >
        {image ? (
          <img src={image.url} alt={alt} width={RECAP_WIDTH} height={RECAP_HEIGHT} className="block h-full w-full" />
        ) : (
          <div className="flex h-full items-center justify-center p-6 text-center text-ink-soft" role="status">
            {failed ? t('Impossible de créer l’image.') : t('Création de l’image…')}
          </div>
        )}
      </div>
      <Button variant="primary" big arrow className="w-full" disabled={!image || busy} onClick={share}>
        {t('Partager')}
      </Button>
      {msg && <p className="text-center text-sm font-semibold text-ink-soft" role="status">{msg}</p>}
      <p className="text-center text-sm text-ink-soft">{t('L’image est créée sur ton téléphone. Rien n’est envoyé tant que tu ne la partages pas.')}</p>
    </div>
  );
}
