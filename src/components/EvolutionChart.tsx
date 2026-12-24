import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { locale, t, tn } from '../i18n';
import type { TimelinePoint } from '../progress';
import { SOLID_THRESHOLD } from '../rules';
import { fmtDate } from './ui';

const MONO = { fontSize: 12, fontFamily: 'JetBrains Mono, monospace' };

/**
 * Évolution d'un couple, séance par séance : barres = fois posé (exam plein, libre clair),
 * courbe = réussite en exam (axe de droite, seulement les séances avec exam).
 * Couleurs en variables CSS : le graphique suit le thème.
 */
export function EvolutionChart({ points }: { points: TimelinePoint[] }) {
  const data = points.map((p, i) => ({ ...p, i: i + 1 }));
  const hasExam = points.some((p) => p.rate !== null);
  const total = points.reduce((n, p) => n + p.landed, 0);
  const best = Math.max(0, ...points.map((p) => p.landed));
  return (
    <div>
      <p className="num mb-3 text-sm text-ink-soft">
        {tn(total, 'Posé une fois', 'Posé {n} fois')} · {tn(points.length, '{n} séance', '{n} séances')} · {t('record : {n} en une séance', { n: best })}
      </p>
      <div className="h-56 w-full">
        <ResponsiveContainer>
          <ComposedChart data={data} margin={{ top: 8, right: hasExam ? -8 : 8, bottom: 0, left: -18 }}>
            <CartesianGrid stroke="var(--color-line)" vertical={false} />
            <XAxis
              dataKey="i"
              tickFormatter={(i) => new Date(data[i - 1].date).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit' })}
              stroke="var(--color-ink-soft)"
              tick={MONO}
              tickLine={false}
            />
            <YAxis yAxisId="n" allowDecimals={false} stroke="var(--color-ink-soft)" tick={MONO} tickLine={false} axisLine={false} />
            {hasExam && (
              <YAxis yAxisId="rate" orientation="right" domain={[0, 100]} ticks={[0, 70, 100]} stroke="var(--color-ink-soft)" tick={MONO} tickLine={false} axisLine={false} unit="%" />
            )}
            {hasExam && <ReferenceLine yAxisId="rate" y={SOLID_THRESHOLD * 10} stroke="var(--color-accent)" strokeWidth={1.5} strokeDasharray="5 4" />}
            <Tooltip
              cursor={{ fill: 'var(--color-ink)', fillOpacity: 0.06 }}
              contentStyle={{ background: 'var(--color-card)', border: '2px solid var(--color-ink)', borderRadius: 13, fontFamily: 'JetBrains Mono, monospace', color: 'var(--color-ink)' }}
              labelFormatter={(i) => fmtDate(data[Number(i) - 1].date)}
              formatter={(v, name, item) => {
                const p = item.payload as TimelinePoint;
                if (name === 'rate') return [`${v}% (${p.examLanded}/${p.attempts})`, t('Réussite en exam')];
                if (name === 'free') return [v, t('Posés en libre')];
                return [v, t('Posés en exam')];
              }}
            />
            <Bar yAxisId="n" dataKey="examLanded" stackId="l" fill="var(--color-ink)" isAnimationActive={false} maxBarSize={22} />
            <Bar yAxisId="n" dataKey="free" stackId="l" fill="var(--color-ink)" fillOpacity={0.35} radius={[4, 4, 0, 0]} isAnimationActive={false} maxBarSize={22} />
            {hasExam && (
              <Line
                yAxisId="rate"
                type="linear"
                dataKey="rate"
                connectNulls
                stroke="var(--color-accent)"
                strokeWidth={2.5}
                dot={{ r: 4, fill: 'var(--color-accent)', strokeWidth: 0 }}
                isAnimationActive={false}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="num mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-soft" aria-hidden>
        <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-[3px] bg-ink" />{t('Posés en exam')}</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-[3px] bg-ink/35" />{t('Posés en libre')}</span>
        {hasExam && <span className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-3 bg-accent" />{t('Réussite en exam')}</span>}
      </div>
    </div>
  );
}
