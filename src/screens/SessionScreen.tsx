import { useEffect, useMemo, useState } from 'react';
import { BeltDot, Button, Card, LastAttempts, STATUS_CLASS, TopBar, cx, fmtDuration } from '../components/ui';
import { spotMap, trickMap, useFocus, useSpotSummaries, useSpots, useStats, useTricks } from '../hooks';
import { SpotPicker } from '../components/SpotPicker';
import { Icon } from '../components/icons';
import { t, tn } from '../i18n';
import { STATUS_LABEL, WARMUP_MAX } from '../rules';
import { haptic } from '../native';
import { useStreak } from '../engage';
import { go } from '../router';
import { live, useLiveSession, type LiveView } from '../session';
import { formatScore, pairKey, sortTricks, warmupList } from '../stats';
import { CATEGORIES, CATEGORY_LABEL, STANCES, STANCE_LABEL, STANCE_SHORT, samePair } from '../types';

export function SessionScreen() {
  const view = useLiveSession();
  if (view === undefined) return null;
  return view ? <LiveSession key={view.session.id} view={view} /> : <StartSession />;
}

function StartSession() {
  const { tricks, stats } = useStats();
  const focus = useFocus();
  const spots = useSpotSummaries();
  const streak = useStreak();
  // Par défaut, le dernier spot pratiqué : la plupart des sessions se font au même endroit.
  const [picked, setSpotId] = useState<string | null | undefined>(undefined);
  if (!tricks || !stats || !focus || !spots) return null;
  const spotId = picked === undefined ? (spots.find((s) => s.lastVisit)?.spot.id ?? null) : picked;
  const byId = trickMap(tricks);
  const warmup = warmupList(tricks, stats, focus, WARMUP_MAX);

  return (
    <div>
      <TopBar title={t('Nouvelle session')} meta={streak && tn(streak.thisWeek, '{n} session cette semaine', '{n} sessions cette semaine')} />
      <div className="grid gap-5 px-4 py-4">
        <div className="grid gap-2">
          <span className="eyebrow px-1">{t('Spot (facultatif)')}</span>
          <SpotPicker value={spotId} onChange={setSpotId} />
        </div>

        {warmup.length > 0 ? (
          <Card className="p-4">
            <div className="flex items-baseline justify-between">
              <h2 className="text-lg font-extrabold">{t('Échauffement')}</h2>
              <span className="num text-sm font-bold">{tn(warmup.length, '{n} trick', '{n} tricks')}</span>
            </div>
            <p className="mt-1 text-ink-soft">{t("On repasse ce que tu sais, dans l'ordre, jusqu'au trick que tu bosses.")}</p>
            <ol className="mt-3 grid gap-1">
              {warmup.map((w, i) => {
                const trick = byId.get(w.trickId);
                return (
                  <li key={pairKey(w.trickId, w.stance)} className="flex items-center gap-2 text-[15px]">
                    <span className="num w-6 text-xs text-ink-soft">{String(i + 1).padStart(2, '0')}</span>
                    <BeltDot belt={trick?.belt} size={10} />
                    <span className="truncate font-bold">{trick?.name}</span>
                    <span className="num text-xs text-ink-soft">{STANCE_SHORT[w.stance]}</span>
                    {w.pinned && <span className="num ml-auto rounded-[6px] bg-ink px-1.5 py-0.5 text-[10px] font-bold text-white">{t('À BOSSER')}</span>}
                  </li>
                );
              })}
            </ol>
          </Card>
        ) : (
          <p className="px-1 text-ink-soft">{t("L'échauffement apparaîtra quand tu auras des tricks solides.")}</p>
        )}

        <div className="grid gap-2">
          {warmup.length > 0 && (
            <Button variant="primary" big arrow onClick={() => live.start({ spotId: spotId ?? undefined, warmup })}>
              {t('Démarrer l’échauffement')}
            </Button>
          )}
          <Button
            variant={warmup.length ? 'ghost' : 'primary'}
            big
            arrow
            onClick={() => live.start({ spotId: spotId ?? undefined })}
          >
            {warmup.length ? t('Passer, session libre') : t('Démarrer une session')}
          </Button>
          <Button big arrow className="mt-3" onClick={() => go('/skate')}>
            {t('Game of S.K.A.T.E.')}
          </Button>
        </div>
      </div>
    </div>
  );
}

function useNow(ms = 15000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

function LiveSession({ view }: { view: LiveView }) {
  const tricks = useTricks();
  const spotNames = spotMap(useSpots());
  const [ending, setEnding] = useState(false);
  const [note, setNote] = useState('');
  const [flash, setFlash] = useState<{ landed: boolean; n: number } | null>(null);
  const now = useNow();

  const byId = trickMap(tricks);
  const sorted = useMemo(() => sortTricks((tricks ?? []).filter((t) => !t.archived)), [tricks]);
  if (!tricks) return null;

  const { session, trick, valid, freePair, warmup: warm, sessionAttempts: inSession, recent, shortcuts } = view;
  const warmItem = warm?.item;
  const pairAll = view.stats?.attempts ?? [];
  const score = view.stats?.score ?? null;
  const status = view.stats?.status ?? 'never';
  const sessionLanded = view.pairSession.landed;
  const pairSessionCount = view.pairSession.attempts;
  const lastInSession = view.last;

  const tap = async (landed: boolean) => {
    if (!valid) return;
    haptic(landed ? 'landed' : 'missed');
    setFlash({ landed, n: Date.now() });
    await live.record(landed);
  };

  const finish = async () => {
    const id = await live.finish(note);
    if (id) go(`/s/${id}?fin`);
  };

  /** Abandonne la session : elle disparaît avec ses essais, comme si elle n'avait pas eu lieu. */
  const abandon = async () => {
    const msg = inSession.length
      ? tn(inSession.length, 'Abandonner la session ? Son essai sera effacé.', 'Abandonner la session ? Ses {n} essais seront effacés.')
      : t('Abandonner la session ?');
    if (!confirm(msg)) return;
    await live.remove(session.id);
    go('/');
  };

  if (ending) {
    return (
      <div className="flex min-h-dvh flex-col">
        <TopBar title={t('Une note ?')} meta={t('Fin de session')} />
        <div className="flex flex-1 flex-col gap-4 px-4 py-4">
          <p className="px-1 text-ink-soft">
            {tn(inSession.length, '{n} tentative', '{n} tentatives')} · {tn(recent.length, '{n} couple travaillé', '{n} couples travaillés')}
          </p>
          <textarea
            autoFocus
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={5}
            placeholder={t('Sensations, conditions, à retenir… (facultatif)')}
            className="w-full rounded-[14px] border-2 border-line bg-card p-4 text-lg outline-none placeholder:text-faint focus:border-ink"
          />
          <div className="mt-auto grid grid-cols-2 gap-2">
            <Button big onClick={() => setEnding(false)}>
              {t('Retour')}
            </Button>
            <Button big variant="primary" onClick={finish}>
              {t('Terminer')}
            </Button>
          </div>
          <button type="button" onClick={abandon} className="pb-safe -mt-2 min-h-11 text-sm font-bold text-ink-soft underline decoration-2 underline-offset-4">
            {t('Abandonner la session')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      {flash && (
        <div
          key={flash.n}
          className={cx('flash pointer-events-none fixed inset-0 z-50', flash.landed ? 'bg-landed/50' : 'bg-missed/50')}
          onAnimationEnd={() => setFlash(null)}
        />
      )}
      <header className="pt-safe flex items-center gap-2 px-3 pt-2">
        <a href="#/" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] border border-line bg-card text-xl" aria-label={t('Grille')}>
          <Icon name="arrowLeft" size={22} />
        </a>
        <div className="min-w-0 flex-1">
          <div className="eyebrow flex items-center gap-2 whitespace-nowrap">
            <span className="h-2 w-2 animate-pulse rounded-full border border-ink bg-landed" /> {fmtDuration(now - session.startedAt)}
          </div>
          <div className="truncate font-bold">
            {(session.spotId && spotNames.get(session.spotId)?.name) || t('Session')} · {tn(inSession.length, '{n} essai', '{n} essais')}
          </div>
        </div>
        <Button className="min-h-16" onClick={() => setEnding(true)}>
          {t('Terminer')}
        </Button>
      </header>

      {warm && warmItem ? (
        <div className="shrink-0 space-y-3 px-4 pt-3">
          <div className="flex items-center gap-3">
            <span className="eyebrow shrink-0">{t('Échauffement')}</span>
            <div className="flex flex-1 gap-1" aria-label={t('Élément {i} sur {n}', { i: warm.index + 1, n: warm.items.length })}>
              {warm.items.map((_, i) => (
                <span key={i} className={cx('h-2 flex-1 rounded-full', i < warm.index ? 'bg-ink' : i === warm.index ? 'bg-ink/60' : 'bg-ink/15')} />
              ))}
            </div>
            <span className="num text-sm font-bold">
              {warm.index + 1}/{warm.items.length}
            </span>
          </div>
          <Card className="flex min-h-16 items-center gap-3 px-4 py-3">
            <BeltDot belt={trick?.belt} size={16} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-2xl font-extrabold">{trick?.name ?? t('Trick supprimé')}</div>
              <div className="eyebrow">
                {STANCE_LABEL[warmItem.stance]}
                {warmItem.pinned ? ` · ${t('À bosser')}` : ''}
              </div>
            </div>
          </Card>
          <div className="grid grid-cols-2 gap-2">
            <Button className="min-h-16 leading-tight" onClick={() => live.endWarmup()}>
              {t("Terminer l'échauffement")}
            </Button>
            <Button variant="primary" arrow className="min-h-16" onClick={() => live.nextWarmup()}>
              {warm.index + 1 >= warm.items.length ? t('Session libre') : t('Suivant')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="shrink-0 space-y-2 px-4 pt-3">
          {shortcuts.length > 0 && (
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
              {shortcuts.map((p) => {
                const on = samePair(freePair, p);
                return (
                  <button
                    key={pairKey(p.trickId, p.stance)}
                    type="button"
                    onClick={() => live.select(p)}
                    className={cx(
                      'h-12 shrink-0 rounded-[13px] border px-3 text-sm font-bold whitespace-nowrap',
                      on ? 'border-ink bg-ink text-white' : 'border-line bg-card',
                    )}
                  >
                    {byId.get(p.trickId)?.name} <span className="num opacity-70">{STANCE_SHORT[p.stance]}</span>
                  </button>
                );
              })}
            </div>
          )}

          <select
            aria-label={t('Trick')}
            value={trick && !trick.archived ? trick.id : ''}
            onChange={(e) => {
              const t = byId.get(e.target.value);
              if (!t) return;
              const stance = freePair && t.stances.includes(freePair.stance) ? freePair.stance : t.stances[0];
              live.select({ trickId: t.id, stance });
            }}
            className="h-16 w-full rounded-[14px] border-2 border-line bg-card px-4 text-xl font-bold outline-none focus:border-ink"
          >
            <option value="" disabled>
              {t('Choisir un trick…')}
            </option>
            {CATEGORIES.map((c) => (
              <optgroup key={c} label={CATEGORY_LABEL[c]}>
                {sorted
                  .filter((t) => t.category === c)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>

          <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label={t('Position')}>
            {STANCES.map((s) => {
              const applicable = !!trick && trick.stances.includes(s);
              const on = applicable && freePair?.stance === s;
              return (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={!applicable}
                  onClick={() => live.select({ trickId: trick!.id, stance: s })}
                  className={cx(
                    'h-16 rounded-[13px] border text-[13px] font-bold uppercase',
                    on ? 'border-ink bg-ink text-white' : 'border-line bg-card',
                    !applicable && 'hatch bg-transparent text-faint opacity-60',
                  )}
                >
                  {STANCE_LABEL[s]}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex shrink-0 items-end justify-between gap-4 px-5 pt-3 pb-2">
        {valid ? (
          <>
            <div>
              <div className="eyebrow">{t('Score')}</div>
              <div className="num text-6xl leading-none font-bold">
                {formatScore(score)}
                <span className="text-2xl text-ink-soft">/10</span>
              </div>
            </div>
            <div className="flex-1 text-right">
              <span className={cx('num inline-block rounded-[10px] px-2.5 py-1.5 text-xs font-bold uppercase', STATUS_CLASS[status])}>
                {STATUS_LABEL[status]}
              </span>
              <div className="mt-2 text-lg font-bold">
                {t('Session')} <span className="num">{sessionLanded}/{pairSessionCount}</span>
              </div>
            </div>
          </>
        ) : (
          <p className="text-lg font-semibold text-ink-soft">{t('Choisis un trick et une position.')}</p>
        )}
      </div>
      <div className="shrink-0 px-5 pb-3">
        <LastAttempts attempts={pairAll} />
      </div>

      <div className="grid min-h-36 flex-1 grid-cols-2 gap-2 px-3">
        <button
          type="button"
          disabled={!valid}
          onClick={() => tap(false)}
          className="key rounded-[22px] border-ink bg-missed text-4xl font-extrabold tracking-wide text-ink [--edge:8px] disabled:opacity-35"
        >
          {t('RATÉ')}
        </button>
        <button
          type="button"
          disabled={!valid}
          onClick={() => tap(true)}
          className="key rounded-[22px] border-ink bg-landed text-4xl font-extrabold tracking-wide text-ink [--edge:8px] disabled:opacity-35"
        >
          {t('POSÉ')}
        </button>
      </div>
      <div className="pb-safe shrink-0 px-3 pt-2 pb-2">
        <Button
          className="min-h-16 w-full"
          disabled={inSession.length === 0}
          onClick={() => {
            haptic('tap');
            live.undo();
          }}
        >
          {lastInSession ? (
            <>
              <Icon name="undo" size={18} className="mr-2 inline-block -translate-y-px" />
              {t('Annuler')} · {byId.get(lastInSession.trickId)?.name} {STANCE_SHORT[lastInSession.stance]}{' '}
              {lastInSession.landed ? t('posé') : t('raté')}
            </>
          ) : (
            t('Annuler la dernière tentative')
          )}
        </Button>
      </div>
    </div>
  );
}
