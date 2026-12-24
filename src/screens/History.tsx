import { useMemo, useState } from 'react';
import { actions } from '../actions';
import { Button, HeaderAction, Empty, Section, StatusBadge, TopBar, cx, fmtDate, fmtDuration, fmtTime } from '../components/ui';
import { spotMap, trickMap, useAttempts, useLands, useSessionReport, useSessions, useSpots, useTricks } from '../hooks';
import { SpotPicker } from '../components/SpotPicker';
import { Icon } from '../components/icons';
import { t, tn } from '../i18n';
import { go } from '../router';
import { BeltUnlock } from '../components/medals';
import { formatScore, pairKey, sessionTotals } from '../stats';
import { STANCE_LABEL, STANCE_SHORT, type Attempt, type Land } from '../types';

export function History() {
  const sessions = useSessions();
  const spots = spotMap(useSpots());
  const attempts = useAttempts();
  const lands = useLands();
  const bySession = useMemo(() => {
    const m = new Map<string, Attempt[]>();
    for (const a of attempts ?? []) m.set(a.sessionId, [...(m.get(a.sessionId) ?? []), a]);
    return m;
  }, [attempts]);
  const landsBySession = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of lands ?? []) m.set(l.sessionId, (m.get(l.sessionId) ?? 0) + 1);
    return m;
  }, [lands]);
  if (!sessions || !attempts || !lands) return null;

  return (
    <div>
      <TopBar
        title={t('Historique')}
        meta={tn(sessions.length, '{n} session', '{n} sessions')}
        right={
          sessions.length > 0 ? (
            <HeaderAction onClick={() => go('/recap')}>{t('Bilan')}</HeaderAction>
          ) : undefined
        }
      />
      {sessions.length === 0 ? (
        <div className="p-4"><Empty>{t('Aucune session pour l’instant. Lance la première depuis l’onglet Session : un tap par essai, posé ou raté.')}</Empty></div>
      ) : (
        <ul className="divide-y divide-line">
          {sessions.map((s) => {
            const totals = sessionTotals(bySession.get(s.id) ?? []);
            const free = landsBySession.get(s.id) ?? 0;
            return (
              <li key={s.id}>
                <a href={s.endedAt ? `#/s/${s.id}` : '#/session'} className="block px-4 py-4 active:bg-card-soft">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-bold capitalize">{fmtDate(s.startedAt)}</span>
                    {s.endedAt ? (
                      <span className="num text-sm text-ink-soft">{fmtDuration(s.endedAt - s.startedAt)}</span>
                    ) : (
                      <span className="num text-sm font-bold text-landed">{t('EN COURS')}</span>
                    )}
                  </div>
                  {s.spotId && spots.get(s.spotId) && <div className="text-ink-soft">{spots.get(s.spotId)!.name}</div>}
                  <div className="num mt-2 flex gap-4 text-sm">
                    {free > 0 && <span>{tn(free, '{n} posé en libre', '{n} posés en libre')}</span>}
                    {(totals.attempts > 0 || free === 0) && (
                      <>
                        <span>{tn(totals.attempts, '{n} essai', '{n} essais')}</span>
                        <span>{tn(totals.pairs, '{n} couple', '{n} couples')}</span>
                        <span>{t('{n}% posés', { n: totals.rate })}</span>
                      </>
                    )}
                  </div>
                  {s.note && <p className="mt-2 line-clamp-2 border-l-2 border-line pl-3 text-sm text-ink-soft italic">{s.note}</p>}
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function SessionDetail({ id, justEnded }: { id: string; justEnded: boolean }) {
  const sessions = useSessions();
  const attempts = useAttempts();
  const allLands = useLands();
  const byId = trickMap(useTricks());
  const [editing, setEditing] = useState(false);
  const [showAttempts, setShowAttempts] = useState(false);
  const session = sessions?.find((s) => s.id === id);
  const spots = spotMap(useSpots());
  const [spotId, setSpotId] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const report = useSessionReport(id);
  const [unlockSeen, setUnlockSeen] = useState(false);
  if (!sessions || !attempts || !report || !allLands) return null;
  if (!session) return <div><TopBar title={t('Session introuvable')} backTo="/history" /></div>;

  const list = attempts.filter((a) => a.sessionId === id).sort((a, b) => a.timestamp - b.timestamp);
  const { totals, rows, medalsUnlocked } = report;
  const free = freeRows(id, allLands, attempts);
  const freeCount = free.reduce((n, r) => n + r.count, 0);
  const examless = totals.attempts === 0 && freeCount > 0;

  return (
    <div>
      {justEnded && !unlockSeen && <BeltUnlock belts={medalsUnlocked} onClose={() => setUnlockSeen(true)} />}
      <TopBar
        title={justEnded ? t('Session terminée') : fmtDate(session.startedAt)}
        meta={[justEnded ? fmtDate(session.startedAt) : null, session.spotId && spots.get(session.spotId)?.name].filter(Boolean).join(' · ') || undefined}
        backTo={justEnded ? '/' : '/history'}
      />
      <div className="grid grid-cols-3 divide-x divide-line border-b border-line">
        {[
          [t('Durée'), session.endedAt ? fmtDuration(session.endedAt - session.startedAt) : '—'],
          ...(examless
            ? [
                [t('Posés'), String(freeCount)],
                [t('Tricks'), String(free.length)],
              ]
            : [
                [t('Essais'), String(totals.attempts)],
                [t('Posés'), totals.attempts ? `${totals.rate}%` : '—'],
              ]),
        ].map(([k, v]) => (
          <div key={k} className="px-4 py-4">
            <div className="eyebrow">{k}</div>
            <div className="num text-2xl font-bold whitespace-nowrap">{v}</div>
          </div>
        ))}
      </div>

      <Section title={t('Spot & note')} right={<button className="text-sm underline underline-offset-4" onClick={() => { setEditing(!editing); setSpotId(session.spotId ?? null); setNote(session.note ?? ''); }}>{editing ? t('Annuler') : t('Modifier')}</button>}>
        {editing ? (
          <div className="grid gap-2">
            <SpotPicker value={spotId} onChange={setSpotId} />
            <textarea value={note ?? ''} onChange={(e) => setNote(e.target.value)} rows={4} placeholder={t('Note')} className="rounded-[14px] border-2 border-line bg-card p-3 text-lg outline-none focus:border-ink" />
            <Button variant="primary" onClick={async () => { await actions.updateSession(id, { spotId, note: note ?? '' }); setEditing(false); }}>{t('Enregistrer')}</Button>
          </div>
        ) : (
          <>
            {session.spotId && spots.get(session.spotId) ? (
              <a href={`#/spot/${session.spotId}`} className="inline-flex items-center gap-1 font-bold underline underline-offset-4">
                {spots.get(session.spotId)!.name}
              </a>
            ) : (
              <div className="font-bold"><span className="text-ink-soft">{t('Pas de spot')}</span></div>
            )}
            {session.note ? <p className="mt-2 whitespace-pre-wrap text-ink-soft">{session.note}</p> : <p className="mt-1 text-ink-soft">{t('Pas de note')}</p>}
          </>
        )}
      </Section>

      {free.length > 0 && (
        <Section title={t('Posés en libre')}>
          <ul className="divide-y divide-line border-y border-line">
            {free.map((r) => (
              <li key={pairKey(r.trickId, r.stance)}>
                <a href={`#/trick/${r.trickId}/${r.stance}`} className="flex items-center gap-3 py-3 active:bg-card-soft">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-bold">{byId.get(r.trickId)?.name ?? '?'}</div>
                    <div className="eyebrow">{STANCE_LABEL[r.stance]}</div>
                  </div>
                  {r.first && (
                    <span className="num rounded-[8px] bg-ink px-1.5 py-0.5 text-[10px] font-bold text-white uppercase">{t('Débloqué')}</span>
                  )}
                  <span className="num text-xl font-bold">×{r.count}</span>
                </a>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {(rows.length > 0 || free.length === 0) && (
      <Section title={t('Tricks travaillés')}>
        {rows.length === 0 ? (
          <Empty>{t('Aucune tentative dans cette session.')}</Empty>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="eyebrow text-left">
                <th className="pb-2 font-normal">{t('Trick')}</th>
                <th className="pb-2 text-right font-normal">{t('Session')}</th>
                <th className="pb-2 text-right font-normal">{t('Score')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line border-t border-line">
              {rows.map((p) => {
                const trick = byId.get(p.trickId);
                const delta = p.delta;
                return (
                  <tr key={pairKey(p.trickId, p.stance)} onClick={() => go(`/trick/${p.trickId}/${p.stance}`)} className="active:bg-card-soft">
                    <td className="py-3 pr-2">
                      <div className="font-bold">{trick?.name ?? '?'}</div>
                      <div className="eyebrow">{STANCE_LABEL[p.stance]}</div>
                    </td>
                    <td className="num py-3 text-right">
                      {p.landed}/{p.attempts}
                      <div className="text-sm text-ink-soft">{p.rate}%</div>
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <div className="num text-xl font-bold">{formatScore(p.scoreAfter)}</div>
                      <div className="num text-sm font-bold text-ink-soft" aria-label={p.scoreBefore === null ? t('premier essai') : t('avant : {s}', { s: formatScore(p.scoreBefore) })}>
                        {p.scoreBefore === null ? t('nouveau') : delta === 0 ? t('stable') : `${delta! > 0 ? '+' : '−'}${formatScore(Math.abs(delta!))}`}
                      </div>
                      <StatusBadge status={p.statusAfter} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Section>
      )}

      {list.length > 0 && (
        <Section title={t('Tentatives')} right={<button className="text-sm underline underline-offset-4" onClick={() => setShowAttempts(!showAttempts)}>{showAttempts ? t('Masquer') : t('Voir les {n}', { n: list.length })}</button>}>
          {showAttempts && (
            <ul className="divide-y divide-line border-y border-line">
              {[...list].reverse().map((a) => (
                <li key={a.id} className="flex items-center gap-3 py-1">
                  <span className={cx('h-3 w-3 shrink-0', a.landed ? 'bg-landed' : 'bg-missed')} />
                  <span className="num w-12 shrink-0 text-sm text-ink-soft">{fmtTime(a.timestamp)}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {byId.get(a.trickId)?.name} <span className="num text-ink-soft">{STANCE_SHORT[a.stance]}</span>
                  </span>
                  <button
                    type="button"
                    aria-label={t('Supprimer la tentative')}
                    className="flex h-12 w-12 items-center justify-center text-ink-soft"
                    onClick={() => confirm(t('Supprimer cette tentative ?')) && actions.deleteAttempt(a.id)}
                  >
                    <Icon name="close" size={18} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      <div className="grid gap-2 px-4 pt-6 pb-4">
        {justEnded && <Button variant="primary" big arrow onClick={() => go('/')}>{t('Retour à la grille')}</Button>}
      </div>
      <div className="flex justify-center px-4 pb-8">
        <button
          type="button"
          className="min-h-12 px-4 text-sm font-bold text-bad underline decoration-2 underline-offset-4"
          onClick={async () => {
            if (!confirm(t('Supprimer cette session et toutes ses tentatives ?'))) return;
            await actions.deleteSession(id);
            go('/history');
          }}
        >
          {t('Supprimer la session')}
        </button>
      </div>
    </div>
  );
}

/**
 * Posés libres d'une session par couple, du plus posé au moins posé.
 * `first` : premier posé de ce couple, tous modes confondus (le couple vient d'être débloqué).
 */
function freeRows(sessionId: string, lands: Land[], attempts: Attempt[]) {
  const inSession = lands.filter((l) => l.sessionId === sessionId);
  const rows = new Map<string, { trickId: string; stance: Land['stance']; count: number; start: number }>();
  for (const l of inSession) {
    const k = pairKey(l.trickId, l.stance);
    const r = rows.get(k) ?? { trickId: l.trickId, stance: l.stance, count: 0, start: l.timestamp };
    r.count++;
    r.start = Math.min(r.start, l.timestamp);
    rows.set(k, r);
  }
  return [...rows.values()]
    .map((r) => ({
      ...r,
      first:
        !lands.some((l) => l.sessionId !== sessionId && l.trickId === r.trickId && l.stance === r.stance && l.timestamp < r.start) &&
        !attempts.some((a) => a.landed && a.trickId === r.trickId && a.stance === r.stance && a.timestamp < r.start),
    }))
    .sort((a, b) => b.count - a.count);
}
