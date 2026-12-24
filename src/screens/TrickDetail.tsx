import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { actions } from '../actions';
import { canPin, isPinned } from '../focus';
import { live, useActiveSession } from '../session';
import { Icon } from '../components/icons';
import { TrickPlateau } from '../components/PlateauCard';
import { pairTimeline } from '../progress';
import { useReviewPicks } from '../reviewPrefs';
import { Button, CertifiedBadge, HeaderAction, CertifiedSeal, Empty, LastAttempts, LinkButton, Section, StatusBadge, TopBar, cx, daysAgo, fmtDate, pinMessage } from '../components/ui';
import { certifies } from '../certify';
import { useAttempts, useCertified, useClips, useFocus, useLands, usePairView, useTricks } from '../hooks';
import { CLIP_WARNING_BYTES, MAX_FOCUS } from '../rules';
import { t, tn } from '../i18n';
import { go, replace } from '../router';
import { formatScore, pairKey } from '../stats';
import { MOTIONS } from '../trickMotion';
import { BELT_LABEL, CATEGORY_LABEL, STANCES, STANCE_LABEL, type Clip, type Stance } from '../types';

// Recharts ne sert qu'ici : chargé avec le graphique, pas au lancement de l'app.
const EvolutionChart = lazy(() => import('../components/EvolutionChart').then((m) => ({ default: m.EvolutionChart })));
const TrickMotion = lazy(() => import('../components/TrickMotion'));

export function TrickDetail({ trickId, stance }: { trickId: string; stance: Stance }) {
  const tricks = useTricks();
  const focus = useFocus();
  const active = useActiveSession();
  const [msg, setMsg] = useState<string | null>(null);

  const allAttempts = useAttempts();
  const allLands = useLands();
  const reviewPicks = useReviewPicks();
  const timeline = useMemo(
    () => (allAttempts && allLands ? pairTimeline(allAttempts, allLands, trickId, stance) : []),
    [allAttempts, allLands, trickId, stance],
  );
  const view = usePairView(trickId, stance);
  const certified = useCertified();
  if (!tricks || !view || !focus) return null;
  const trick = tricks.find((t) => t.id === trickId);
  if (!trick) return <TopBar title={t('Trick introuvable')} backTo="/" />;

  const { score, status, attempts: pairAttempts, last, window, windowLanded } = view;
  const pair = { trickId, stance };
  const isFocus = isPinned(focus, pair);
  const pinnable = canPin(focus, pair);
  const applicable = trick.stances.includes(stance);

  return (
    <div>
      <TopBar meta={`${CATEGORY_LABEL[trick.category]} · ${t('Niv')} ${trick.level}${trick.belt ? ` · ${t('Médaille {name}', { name: BELT_LABEL[trick.belt] })}` : ''}`} title={trick.name} backTo={true}
        right={<HeaderAction href={`#/tricks/${trick.id}`}>{t('Modifier')}</HeaderAction>}
      />

      <div className="grid grid-cols-4 border-b border-line" role="tablist">
        {STANCES.map((s) => {
          const ok = trick.stances.includes(s);
          const on = s === stance;
          return (
            <button
              key={s}
              role="tab"
              aria-selected={on}
              disabled={!ok}
              onClick={() => replace(`/trick/${trickId}/${s}`)}
              className={cx('relative h-14 text-sm font-bold uppercase', on ? 'text-ink' : 'text-ink-soft', !ok && 'hatch opacity-40')}
            >
              {STANCE_LABEL[s]}
              {on && <span className="absolute inset-x-2 bottom-0 h-0.5 bg-ink" />}
            </button>
          );
        })}
      </div>

      {!applicable ? (
        <div className="p-4"><Empty>{t("Cette position n'est pas applicable à ce trick.")}</Empty></div>
      ) : (
        <>
          <div className="border-b border-line px-4 py-6">
            <div className="flex items-end justify-between gap-4">
              <div>
                <div className="eyebrow">{t('Score')} · {window.length ? t('{a}/{b} derniers', { a: windowLanded, b: window.length }) : t('aucun essai')}</div>
                <div className="num text-7xl leading-none font-bold">
                  {formatScore(score)}<span className="text-3xl text-ink-soft">/10</span>
                </div>
              </div>
              <div className="flex flex-col items-end gap-1.5">
                <StatusBadge status={status} />
                {certified?.has(pairKey(trickId, stance)) && <CertifiedBadge />}
              </div>
            </div>
            <div className="mt-5"><LastAttempts attempts={pairAttempts} /></div>
            <div className="num mt-3 flex flex-wrap justify-between gap-x-3 text-[13px] text-ink-soft">
              <span>
                {tn(pairAttempts.length, '{n} essai au total', '{n} essais au total')}
                {view.landedTotal > 0 && <> · {tn(view.landedTotal, 'posé une fois', 'posé {n} fois')}</>}
                {view.lands > 0 && <> {t('(dont {n} en libre)', { n: view.lands })}</>}
              </span>
              <span>{last ? t('Dernier : {when}', { when: daysAgo(last.timestamp) }) : ''}</span>
            </div>
          </div>

          <div className="border-b border-line px-4 py-4">
            <Button variant="primary" big arrow className="w-full" onClick={async () => { await live.workOn(pair); go('/session'); }}>
              {active ? t('Bosser ce trick dans la session') : t('Session sur ce trick')}
            </Button>
            <Button
              className="mt-2 w-full"
              aria-pressed={isFocus}
              disabled={!pinnable}
              onClick={async () => setMsg(pinMessage(await actions.togglePin(pair)))}
            >
              <span className="inline-flex items-center gap-2">
                <Icon name={isFocus ? 'check' : 'pin'} size={18} />
                {isFocus ? t('Épinglé dans « À bosser » · retirer') : t('Épingler dans « À bosser » ({a}/{b})', { a: focus.length, b: MAX_FOCUS })}
              </span>
            </Button>
            <Button className="mt-2 w-full" aria-pressed={reviewPicks.has(pair)} onClick={() => reviewPicks.toggle(pair)}>
              <span className="inline-flex items-center gap-2">
                <Icon name={reviewPicks.has(pair) ? 'check' : 'plus'} size={18} />
                {reviewPicks.has(pair) ? t('Dans ma révision · retirer') : t('Ajouter à ma révision')}
              </span>
            </Button>
            {!pinnable && <p className="mt-2 text-sm text-ink-soft">{t('« À bosser » est plein ({n} max).', { n: MAX_FOCUS })}</p>}
            {msg && <p className="mt-2 text-sm text-progress">{msg}</p>}
          </div>

          {MOTIONS[trickId] && (
            <Suspense fallback={<div className="mx-4 mt-6 aspect-[4/3] rounded-[18px] border border-line bg-card" />}>
              <TrickMotion motion={MOTIONS[trickId]} stance={stance} name={trick.name} />
            </Suspense>
          )}

          <TrickPlateau trickId={trickId} stance={stance} />
          <Section title={t('Évolution')}>
            {timeline.length === 0 ? (
              <Empty>{t('Le graphique apparaîtra après ta première séance sur ce trick.')}</Empty>
            ) : (
              <Suspense fallback={<div className="h-56" />}>
                <EvolutionChart points={timeline} />
              </Suspense>
            )}
          </Section>

          <Clips trickId={trickId} stance={stance} sessionId={active?.id} />
        </>
      )}
    </div>
  );
}

function Clips({ trickId, stance, sessionId }: { trickId: string; stance: Stance; sessionId?: string }) {
  const clips = useClips(trickId, stance);
  const gallery = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const onFile = (source: 'camera' | 'library') => async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > CLIP_WARNING_BYTES) {
      const mb = Math.round(file.size / 1024 / 1024);
      if (!confirm(t("Cette vidéo fait {mb} Mo (plus de {max} Mo). Elle prendra beaucoup de place sur le téléphone. L'enregistrer quand même ?", { mb, max: CLIP_WARNING_BYTES / 1024 / 1024 }))) return;
    }
    setBusy(true);
    try {
      await actions.addClip(trickId, stance, file, source, sessionId);
    } catch (err) {
      alert(t("Impossible d'enregistrer la vidéo : {msg}", { msg: (err as Error).message }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section
      title={`Clips · ${clips?.length ?? 0}`}
      right={(clips?.length ?? 0) >= 2 ? <LinkButton onClick={() => go(`/compare/${trickId}/${stance}`)}>{t('Comparer')}</LinkButton> : undefined}
    >
      <input ref={gallery} type="file" accept="video/*" className="hidden" onChange={onFile('library')} />
      <input ref={camera} type="file" accept="video/*" capture="environment" className="hidden" onChange={onFile('camera')} />
      <div className="grid grid-cols-2 gap-2">
        <Button disabled={busy} onClick={() => camera.current?.click()}><Icon name="record" className="text-missed" />{t('Filmer')}</Button>
        <Button disabled={busy} onClick={() => gallery.current?.click()}>{t('Galerie')}</Button>
      </div>
      <p className="mt-2 text-sm text-ink-soft">
        {busy ? t('Enregistrement…') : t('Filme avec l’app pour certifier ce trick. Une vidéo de la galerie reste un simple clip.')}
      </p>
      <div className="mt-4 grid gap-4">
        {clips?.map((c) => <ClipPlayer key={c.id} clip={c} />)}
      </div>
    </Section>
  );
}

function ClipPlayer({ clip }: { clip: Clip }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const u = URL.createObjectURL(clip.blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [clip.blob]);
  return (
    <figure className="border border-line">
      {url && <video src={url} controls playsInline preload="metadata" className="max-h-[70vh] w-full bg-black" />}
      <figcaption className="flex items-center justify-between gap-2 px-3 py-1">
        <span className="num flex items-center gap-1.5 text-sm text-ink-soft">
          {certifies(clip) && <CertifiedSeal size={14} />}
          {fmtDate(clip.createdAt)} · {(clip.blob.size / 1024 / 1024).toFixed(1)} {t('Mo')}
          {certifies(clip) && <span className="font-sans font-bold text-ink">· {t('Filmé avec l’app')}</span>}
        </span>
        <button type="button" className="h-12 px-2 text-sm text-missed" onClick={() => confirm(t('Supprimer ce clip ?')) && actions.deleteClip(clip.id)}>
          {t('Supprimer')}
        </button>
      </figcaption>
    </figure>
  );
}
