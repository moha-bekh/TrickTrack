import { useMemo, useState } from 'react';
import { BeltDot, Card, Empty, Segmented, TopBar, cx, daysAgo } from '../components/ui';
import { useAttempts, useLands, useSessions, useTricks } from '../hooks';
import { t, tn } from '../i18n';
import { go } from '../router';
import { trends } from '../progress';
import { STANCE_LABEL } from '../types';

type Period = '30' | '90';

/**
 * Ton évolution : pour chaque couple posé, combien de fois sur la période, comparé à la période d'avant.
 * Un tap ouvre la fiche du trick (graphique séance par séance).
 */
export function Stats() {
  const tricks = useTricks();
  const attempts = useAttempts();
  const lands = useLands();
  const sessions = useSessions();
  const [period, setPeriod] = useState<Period>('30');
  const days = Number(period);
  const now = useMemo(() => Date.now(), []);
  const rows = useMemo(
    () => (tricks && attempts && lands ? trends(tricks, attempts, lands, now, days) : []),
    [tricks, attempts, lands, now, days],
  );
  if (!tricks || !attempts || !lands || !sessions) return null;

  const from = now - days * 86_400_000;
  const recentSessions = sessions.filter((s) => s.startedAt >= from).length;
  const recentLanded = rows.reduce((n, r) => n + r.recent, 0);
  const previousLanded = rows.reduce((n, r) => n + r.previous, 0);

  return (
    <div>
      <TopBar title={t('Stats')} meta={t('Ton évolution, trick par trick')} backTo={true} />
      <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3">
        <p className="num text-sm text-ink-soft">
          {tn(recentLanded, '{n} posé', '{n} posés')} · {tn(recentSessions, '{n} séance', '{n} séances')}
          {previousLanded > 0 && <> · <Delta n={recentLanded - previousLanded} /></>}
        </p>
        <Segmented
          size="sm"
          className="shrink-0"
          label={t('Période')}
          value={period}
          onChange={setPeriod}
          options={[
            { value: '30', label: t('30 j') },
            { value: '90', label: t('90 j') },
          ]}
        />
      </div>

      <div className="px-4 pb-6">
        {rows.length === 0 ? (
          <Empty>{t('Tes stats apparaîtront dès que tu auras posé un trick, en libre ou en exam.')}</Empty>
        ) : (
          <Card className="divide-y divide-line">
            {rows.map((r) => (
              <button
                key={`${r.trickId}|${r.stance}`}
                type="button"
                onClick={() => go(`/trick/${r.trickId}/${r.stance}`)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-card-soft"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <BeltDot belt={r.trick.belt} size={10} />
                    <span className="truncate font-bold">{r.trick.name}</span>
                    <span className="eyebrow shrink-0">{STANCE_LABEL[r.stance]}</span>
                  </div>
                  <div className="num mt-0.5 truncate text-[13px] text-ink-soft">
                    {tn(r.total, 'posé une fois au total', 'posé {n} fois au total')} · {daysAgo(r.lastAt)}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="num text-xl leading-none font-bold">{r.recent}</div>
                  <div className="num mt-1 text-[12px]">
                    <Delta n={r.recent - r.previous} />
                  </div>
                </div>
              </button>
            ))}
          </Card>
        )}
        <p className="mt-3 px-1 text-[13px] text-ink-soft">
          {t('Le chiffre à droite : fois posé sur la période (libre + exam). En dessous : l’écart avec la période d’avant.')}
        </p>
      </div>
    </div>
  );
}

function Delta({ n }: { n: number }) {
  return (
    <span className={cx('num font-bold', n > 0 ? 'text-good' : n < 0 ? 'text-bad' : 'text-ink-soft')}>
      {n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : t('stable')}
    </span>
  );
}
