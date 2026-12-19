import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { actions } from '../actions';
import { canPin, isPinned } from '../focus';
import { live, useActiveSession } from '../session';
import { Icon } from '../components/icons';
import { TrickPlateau } from '../components/PlateauCard';
import { Button, CertifiedBadge, CertifiedSeal, Empty, LastAttempts, LinkButton, Section, StatusBadge, TopBar, cx, daysAgo, fmtDate, pinMessage } from '../components/ui';
import { certifies } from '../certify';
import { useCertified, useClips, useFocus, usePairView, useTricks } from '../hooks';
import { CLIP_WARNING_BYTES, MAX_FOCUS, SOLID_THRESHOLD } from '../rules';
import { locale, t, tn } from '../i18n';
import { go } from '../router';
import { formatScore, pairKey } from '../stats';
import { MOTIONS } from '../trickMotion';
import { BELT_LABEL, CATEGORY_LABEL, STANCES, STANCE_LABEL, type Clip, type Stance } from '../types';

const TrickMotion = lazy(() => import('../components/TrickMotion'));

export function TrickDetail({ trickId, stance }: { trickId: string; stance: Stance }) {
  const tricks = useTricks();
  const focus = useFocus();
  const active = useActiveSession();
  const [msg, setMsg] = useState<string | null>(null);

  const view = usePairView(trickId, stance);
  const certified = useCertified();
  if (!tricks || !view || !focus) return null;
  const trick = tricks.find((t) => t.id === trickId);
  if (!trick) return <TopBar title={t('Trick introuvable')} backTo="/" />;

  const { score, status, attempts: pairAttempts, last, window, windowLanded } = view;
  const series = view.series.map((p, i) => ({ ...p, i: i + 1 }));
  const pair = { trickId, stance };
  const isFocus = isPinned(focus, pair);
  const pinnable = canPin(focus, pair);
  const applicable = trick.stances.includes(stance);

  return (
    <div>
      <TopBar meta={`${CATEGORY_LABEL[trick.category]} · ${t('Niv')} ${trick.level}${trick.belt ? ` · ${t('Médaille {name}', { name: BELT_LABEL[trick.belt] })}` : ''}`} title={trick.name} backTo={true}
        right={<a href={`#/tricks/${trick.id}`} className="flex h-12 items-center px-3 text-sm underline underline-offset-4">{t('Modifier')}</a>}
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
              onClick={() => go(`/trick/${trickId}/${s}`)}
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
            <div className="num mt-3 flex justify-between text-sm text-ink-soft">
              <span>{tn(pairAttempts.length, '{n} essai au total', '{n} essais au total')}</span>
              <span>{last ? t('Dernier : {when}', { when: daysAgo(last.timestamp) }) : ''}</span>
            </div>
          </div>

          <div className="border-b border-line px-4 py-4">
            <Button variant="primary" big arrow className="w-full" onClick={async () => { await live.workOn(pair); go('/session'); }}>
              {active ? t('Bosser ce trick dans la session') : t('Lancer une session sur ce trick')}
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
            {!pinnable && <p className="mt-2 text-sm text-ink-soft">{t('« À bosser » est plein ({n} max).', { n: MAX_FOCUS })}</p>}
            {msg && <p className="mt-2 text-sm text-progress">{msg}</p>}
          </div>

          {MOTIONS[trickId] && (
            <Suspense fallback={<div className="mx-4 mt-6 aspect-[4/3] rounded-[18px] border border-line bg-card" />}>
              <TrickMotion motion={MOTIONS[trickId]} stance={stance} name={trick.name} />
            </Suspense>
          )}

          <TrickPlateau trickId={trickId} stance={stance} />
          <Section title={t('Réussite par session')}>
            {series.length === 0 ? (
              <Empty>{t('La courbe apparaîtra après la première session.')}</Empty>
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer>
                  <LineChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
                    <CartesianGrid stroke="#8a72ec" vertical={false} />
                    <XAxis
                      dataKey="i"
                      tickFormatter={(i) => new Date(series[i - 1].date).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit' })}
                      stroke="#2a2340"
                      tick={{ fontSize: 12, fontFamily: 'JetBrains Mono, monospace' }}
                      tickLine={false}
                    />
                    <YAxis domain={[0, 100]} ticks={[0, 50, 70, 100]} stroke="#2a2340" tick={{ fontSize: 12, fontFamily: 'JetBrains Mono, monospace' }} tickLine={false} axisLine={false} />
                    <ReferenceLine y={SOLID_THRESHOLD * 10} stroke="#3a0ca3" strokeWidth={1.5} strokeDasharray="5 4" />
                    <Tooltip
                      contentStyle={{ background: '#c8bbff', border: '2px solid #0b0a10', borderRadius: 13, fontFamily: 'JetBrains Mono, monospace', color: '#0b0a10' }}
                      labelFormatter={(i) => fmtDate(series[Number(i) - 1].date)}
                      formatter={(v, _n, item) => [`${v}% (${item.payload.landed}/${item.payload.attempts})`, t('Réussite')]}
                    />
                    <Line type="linear" dataKey="rate" stroke="#0b0a10" strokeWidth={2.5} dot={{ r: 4.5, fill: '#0b0a10', strokeWidth: 0 }} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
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
