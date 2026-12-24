import { useEffect, useMemo, useState } from 'react';
import { BeltDot, Button, Card, Empty, Section, TopBar, cx } from '../components/ui';
import { Icon } from '../components/icons';
import { useReviews, useStats } from '../hooks';
import { t, tn } from '../i18n';
import { haptic } from '../native';
import { buildDeck, currentCard, dueCount, runOver, runSummary, skipCard, startRun, tryCard, type RunState } from '../revision';
import { REVIEW_SOURCE_SUMMARY, createReviewRecorder, useReviewPicks, useReviewPrefs } from '../reviewPrefs';
import { go } from '../router';
import { pairKey } from '../stats';
import { STANCE_LABEL, type Pair, type Trick } from '../types';

// La révision en cours survit à la navigation (« Voir la fiche », retour) : on la retrouve en revenant.
let kept: { run: RunState | null; record: ReturnType<typeof createReviewRecorder> } = { run: null, record: createReviewRecorder() };

/**
 * Révision façon flashcards : un trick demandé, N essais pour le plaquer.
 * Ne touche ni au score ni aux médailles : un plaqué compte comme un posé, un raté fait juste revenir le trick plus tôt.
 */
export function Revision() {
  const { tricks, stats } = useStats();
  const reviews = useReviews();
  const prefs = useReviewPrefs();
  const { picks, remove } = useReviewPicks();
  const [run, setRun] = useState<RunState | null>(kept.run);
  useEffect(() => {
    kept.run = run;
  }, [run]);
  // Un bilan quitté ne se réaffiche pas : la prochaine visite repart sur la préparation.
  useEffect(
    () => () => {
      if (kept.run && runOver(kept.run)) kept = { run: null, record: createReviewRecorder() };
    },
    [],
  );
  const [now] = useState(() => Date.now());

  const deck = useMemo(
    () => (tricks && stats && reviews ? buildDeck({ tricks, stats, reviews, picks, source: prefs.source, size: prefs.size }) : []),
    [tricks, stats, reviews, picks, prefs.source, prefs.size],
  );
  const byId = useMemo(() => new Map((tricks ?? []).map((x) => [x.id, x])), [tricks]);

  if (!tricks || !stats || !reviews) return null;

  if (run && !runOver(run)) return <RunCard run={run} byId={byId} onRun={setRun} record={kept.record} />;
  if (run) return <Summary run={run} byId={byId} onAgain={() => { kept = { run: null, record: createReviewRecorder() }; setRun(null); }} onDone={() => { kept = { run: null, record: createReviewRecorder() }; go('/'); }} />;

  const due = dueCount(deck, now);
  return (
    <div>
      <TopBar title={t('Révision')} meta={t('Plaque le trick demandé')} backTo={true} />
      <div className="pb-6">
        <Card className="mx-4 mt-4 p-4">
          <div className="num text-sm text-ink-soft">
            {tn(prefs.size, '{n} trick', '{n} tricks')} · {tn(prefs.tries, '{n} essai par trick', '{n} essais par trick')} · {REVIEW_SOURCE_SUMMARY[prefs.source]}
          </div>
          <div className="mt-1 text-2xl font-extrabold">
            {deck.length === 0 ? t('Rien à réviser') : due > 0 ? tn(due, '{n} trick à revoir', '{n} tricks à revoir') : t('Tout est à jour')}
          </div>
          <p className="mt-1 text-sm text-ink-soft">
            {deck.length === 0
              ? prefs.source === 'picks'
                ? t('Ajoute des tricks à ta sélection depuis leur fiche.')
                : t('Pose des tricks en session : ils arriveront ici pour être révisés.')
              : due > 0
                ? t('Ça ne touche pas à ton score : un trick plaqué compte comme un posé, un raté revient plus vite.')
                : t('Tu peux quand même réviser : les tricks qui reviendront le plus tôt passent en premier.')}
          </p>
          <Button variant="primary" big arrow className="mt-4 w-full" disabled={deck.length === 0} onClick={() => setRun(startRun(deck, prefs.tries))}>
            {t('Commencer la révision')}
          </Button>
        </Card>

        {deck.length > 0 && (
          <Section title={t('Au programme')}>
            <Card className="divide-y divide-line">
              {deck.map((c) => (
                <PairRow key={pairKey(c.trickId, c.stance)} pair={c} trick={byId.get(c.trickId)} hint={c.picked ? t('sélection') : c.fresh ? t('nouveau') : c.dueAt <= now ? t('à revoir') : undefined} />
              ))}
            </Card>
          </Section>
        )}

        <Section title={tn(picks.length, 'Ma sélection · {n} trick', 'Ma sélection · {n} tricks')}>
          {picks.length === 0 ? (
            <Empty>{t('Sur la fiche d’un trick, « Ajouter à ma révision » le met ici.')}</Empty>
          ) : (
            <Card className="divide-y divide-line">
              {picks.map((p) => (
                <PairRow
                  key={pairKey(p.trickId, p.stance)}
                  pair={p}
                  trick={byId.get(p.trickId)}
                  action={
                    <button type="button" onClick={() => remove(p)} className="shrink-0 rounded-full border border-line px-3 py-1.5 text-[13px] font-bold active:bg-card-soft">
                      {t('Retirer')}
                    </button>
                  }
                />
              ))}
            </Card>
          )}
        </Section>
      </div>
    </div>
  );
}

function PairRow({ pair, trick, hint, action }: { pair: Pair; trick?: Trick; hint?: string; action?: React.ReactNode }) {
  return (
    <div className="flex min-h-14 items-center gap-2 px-4 py-2">
      <button type="button" onClick={() => go(`/trick/${pair.trickId}/${pair.stance}`)} className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
        {trick?.belt && <BeltDot belt={trick.belt} size={10} />}
        <span className="truncate font-bold">{trick?.name ?? pair.trickId}</span>
        <span className="eyebrow shrink-0">{STANCE_LABEL[pair.stance]}</span>
      </button>
      {hint && <span className="eyebrow shrink-0 text-ink-soft">{hint}</span>}
      {action}
    </div>
  );
}

function RunCard({ run, byId, onRun, record }: { run: RunState; byId: Map<string, Trick>; onRun: (r: RunState) => void; record: ReturnType<typeof createReviewRecorder> }) {
  const card = currentCard(run)!;
  const trick = byId.get(card.trickId);
  const done = new Set(run.results.map((r) => pairKey(r.trickId, r.stance))).size;
  const total = new Set([...run.results, ...run.queue].map((r) => pairKey(r.trickId, r.stance))).size;
  const [flash, setFlash] = useState<null | boolean>(null);

  const tap = (landed: boolean) => {
    haptic(landed ? 'landed' : 'missed');
    setFlash(landed);
    setTimeout(() => setFlash(null), 260);
    const r = tryCard(run, landed);
    if (r.done) void record(r.done);
    onRun(r.state);
  };

  return (
    <div>
      {flash !== null && <div aria-hidden className={cx('flash pointer-events-none fixed inset-0 z-50', flash ? 'bg-landed/50' : 'bg-missed/50')} />}
      <TopBar
        title={t('Révision')}
        meta={t('Carte {a}/{b}', { a: Math.min(done + 1, total), b: total })}
        backTo={true}
        right={
          <button type="button" onClick={() => onRun({ ...run, queue: [], tries: 0 })} className="rounded-full border border-line bg-card px-3.5 py-2 text-sm font-bold active:bg-card-soft">
            {t('Arrêter')}
          </button>
        }
      />
      <div className="px-4 pt-4 pb-6">
        <div className="h-1.5 overflow-hidden rounded-full bg-card-soft" aria-hidden>
          <div className="h-full rounded-full bg-ink transition-[width]" style={{ width: `${(done / Math.max(1, total)) * 100}%` }} />
        </div>

        <Card className="mt-4 px-5 py-8 text-center">
          {card.retry && <div className="eyebrow mb-2 text-ink">{t('Deuxième chance')}</div>}
          <div className="flex items-center justify-center gap-2">
            {trick?.belt && <BeltDot belt={trick.belt} size={12} />}
            <span className="eyebrow">{STANCE_LABEL[card.stance]}</span>
          </div>
          <div className="mt-2 text-[40px] leading-[1.05] font-extrabold break-words">{trick?.name ?? card.trickId}</div>
          <div className="mt-5 flex items-center justify-center gap-2" aria-label={t('Essai {a} sur {b}', { a: run.tries + 1, b: run.maxTries })}>
            {Array.from({ length: run.maxTries }, (_, i) => (
              <span
                key={i}
                className={cx('h-3 w-8 rounded-full border border-ink', i < run.tries ? 'bg-missed' : i === run.tries ? 'bg-ink' : 'bg-transparent opacity-40')}
              />
            ))}
          </div>
          <div className="num mt-2 text-sm text-ink-soft">{t('Essai {a} sur {b}', { a: run.tries + 1, b: run.maxTries })}</div>
        </Card>

        <div className="mt-4 grid h-36 grid-cols-2 gap-2">
          <button type="button" onClick={() => tap(false)} className="key rounded-[22px] border-ink bg-missed text-3xl font-extrabold tracking-wide text-ink [--edge:8px]">
            {t('RATÉ')}
          </button>
          <button type="button" onClick={() => tap(true)} className="key rounded-[22px] border-ink bg-landed text-3xl font-extrabold tracking-wide text-ink [--edge:8px]">
            {t('PLAQUÉ')}
          </button>
        </div>
        <div className="mt-3 flex items-center justify-between">
          <button type="button" onClick={() => go(`/trick/${card.trickId}/${card.stance}`)} className="text-sm font-bold underline underline-offset-4">
            {t('Voir la fiche')}
          </button>
          <button type="button" onClick={() => onRun(skipCard(run))} className="flex items-center gap-1 text-sm font-bold">
            {t('Passer')} <Icon name="arrowRight" size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}

function Summary({ run, byId, onAgain, onDone }: { run: RunState; byId: Map<string, Trick>; onAgain: () => void; onDone: () => void }) {
  const s = runSummary(run.results);
  return (
    <div>
      <TopBar title={t('Bilan de révision')} backTo={true} />
      <div className="grid gap-3 px-4 pt-4 pb-6">
        {s.total === 0 ? (
          <Empty>{t('Aucune carte jouée.')}</Empty>
        ) : (
          <>
            <Card className="p-5 text-center">
              <div className="num text-5xl font-extrabold">
                {s.landed}/{s.total}
              </div>
              <div className="mt-1 font-bold">{tn(s.landed, 'trick plaqué', 'tricks plaqués')}</div>
              <div className="num mt-1 text-sm text-ink-soft">{tn(s.firstTry, 'dont {n} du premier coup', 'dont {n} du premier coup')}</div>
            </Card>
            <Card className="divide-y divide-line">
              {s.cards.map((c) => (
                <PairRow
                  key={pairKey(c.trickId, c.stance)}
                  pair={c}
                  trick={byId.get(c.trickId)}
                  action={
                    <span className={cx('num shrink-0 rounded-full border border-ink px-2.5 py-1 text-[13px] font-bold', c.landed ? 'bg-landed' : 'bg-missed')}>
                      {c.landed ? (c.retry ? t('rattrapé') : tn(c.tries, '{n} essai', '{n} essais')) : t('raté')}
                    </span>
                  }
                />
              ))}
            </Card>
            <p className="px-1 text-[13px] text-ink-soft">{t('Les tricks ratés reviendront à ta prochaine révision ; ceux plaqués du premier coup reviendront plus tard.')}</p>
          </>
        )}
        <Button variant="primary" big className="w-full" onClick={onAgain}>
          {t('Nouvelle révision')}
        </Button>
        <Button className="w-full" onClick={onDone}>
          {t('Terminer')}
        </Button>
      </div>
    </div>
  );
}
