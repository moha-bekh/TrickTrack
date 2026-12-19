import { useState, type ReactNode } from 'react';
import { actions } from '../actions';
import { BeltDot, Button, Card, Empty, Legend, ScoreCell, Section, Segmented, cx, pinMessage } from '../components/ui';
import { useStreak } from '../engage';
import { trickMap, useBeltProgress, useCertified, useFocus, useStats } from '../hooks';
import { useActiveSession } from '../session';
import { locale, t, tn } from '../i18n';
import { MAX_FOCUS } from '../rules';
import { go } from '../router';
import { Medal } from '../components/medals';
import { DEVICE_KEYS, useDevice } from '../device';
import { Icon } from '../components/icons';
import { FocusList } from '../components/FocusList';
import { PlateauSection } from '../components/PlateauCard';
import { RecapCard } from '../components/RecapCard';
import { compareByBelt, formatScore, sortTricks, pairKey, revisionList, suggestions } from '../stats';
import {
  BELTS,
  BELT_LABEL,
  CATEGORIES,
  CATEGORY_LABEL,
  STANCES,
  STANCE_LABEL,
  STANCE_SHORT,
  type Trick,
} from '../types';

type Grouping = 'category' | 'belt';

export function Home() {
  const { tricks, stats } = useStats();
  const focus = useFocus();
  const streak = useStreak();
  const active = useActiveSession();
  const belts = useBeltProgress();
  const certified = useCertified();
  const [msg, setMsg] = useState<string | null>(null);
  const [storedGrouping, setGroup] = useDevice<Grouping | null>(DEVICE_KEYS.grouping, null);
  const grouping: Grouping = storedGrouping ?? 'category';
  if (!tricks || !stats || !focus) return null;

  const byId = trickMap(tricks);
  const visible = tricks.filter((t) => !t.archived);
  const sugg = suggestions(tricks, stats, focus);
  const revision = revisionList(tricks, stats);
  const open = (trickId: string, stance: string) => go(`/trick/${trickId}/${stance}`);

  const groups: { key: string; title: ReactNode; rows: Trick[] }[] =
    grouping === 'category'
      ? CATEGORIES.map((c) => ({ key: c, title: CATEGORY_LABEL[c], rows: sortTricks(visible.filter((t) => t.category === c)) }))
      : [
          ...BELTS.map((b) => ({
            key: b,
            title: (
              <span className="flex items-center gap-2">
                <BeltDot belt={b} /> {t('Médaille {name}', { name: BELT_LABEL[b] })}
              </span>
            ),
            rows: visible.filter((t) => t.belt === b).sort(compareByBelt),
          })),
          {
            key: 'none',
            title: t('Sans médaille'),
            rows: sortTricks(visible.filter((t) => !t.belt)),
          },
        ];

  return (
    <div>
      <header className="pt-safe px-4 pt-5 pb-2">
        <div className="flex items-center justify-between">
          <h1 className="text-[26px] font-extrabold tracking-tight">
            TrickTrack
          </h1>
          <span className="num rounded-[10px] bg-deep px-2.5 py-1.5 text-xs font-bold">
            {new Date().toLocaleDateString(locale(), { day: 'numeric', month: 'short' }).toUpperCase()}
          </span>
        </div>
        <Button variant="primary" big arrow className="mt-4 w-full" onClick={() => go('/session')}>
          {active ? (
            <span className="inline-flex items-center gap-3">
              <span className="h-2.5 w-2.5 rounded-full bg-landed" aria-hidden />
              {t('Reprendre la session')}
            </span>
          ) : (
            t('Démarrer une session')
          )}
        </Button>
        <RecapCard />
      </header>

      {belts && (
        <div className="px-4 pt-3">
          <a href="#/belts" className="flex items-center gap-3 rounded-[18px] border border-line bg-card px-4 py-3 active:bg-card-soft">
            <span className="eyebrow shrink-0">{t('Médailles')}</span>
            <span className="flex flex-1 justify-between" aria-label={t('{n} médailles débloquées sur 7', { n: belts.filter((b) => b.unlocked).length })}>
              {belts.map((b) => (
                <Medal key={b.belt} belt={b.belt} locked={!b.unlocked} size={26} />
              ))}
            </span>
            <span className="num inline-flex items-center gap-1 text-sm font-bold">{belts.filter((b) => b.unlocked).length}/7 <Icon name="arrowRight" size={16} /></span>
          </a>
        </div>
      )}

      <div className="px-4 pt-2">
        <a href="#/path" className="flex min-h-12 items-center gap-3 rounded-[18px] border border-line bg-card px-4 py-3 active:bg-card-soft">
          <span className="eyebrow shrink-0">{t('Parcours')}</span>
          <span className="ml-auto text-sm font-bold">{t('Prochains tricks à apprendre')}</span>
          <Icon name="arrowRight" size={16} />
        </a>
      </div>

      {streak && (
        <div className="px-4 pt-2">
          <div className="flex items-center gap-3 rounded-[18px] border border-line bg-card px-4 py-3">
            <span className="eyebrow shrink-0">{t('Série')}</span>
            <span className="num text-2xl leading-none font-bold">{streak.weeks}</span>
            <span className="font-bold">{tn(streak.weeks, 'semaine', 'semaines')}</span>
            <span className={cx('ml-auto text-right text-sm', streak.safe ? 'text-ink-soft' : 'font-bold text-ink')}>
              {streak.safe
                ? tn(streak.thisWeek, '{n} session cette semaine', '{n} sessions cette semaine')
                : streak.weeks > 0
                  ? t('À valider cette semaine')
                  : t('Lance ta série')}
            </span>
          </div>
        </div>
      )}

      <Section title={`${t('À bosser')} · ${focus.length}/${MAX_FOCUS}`}>
        {focus.length === 0 ? (
          <Empty>{t('Épingle jusqu’à 3 tricks depuis leur fiche : ils seront présélectionnés à ta prochaine session.')}</Empty>
        ) : (
          <FocusList focus={focus} byId={byId} stats={stats} onOpen={(f) => open(f.trickId, f.stance)} />
        )}
      </Section>

      <PlateauSection />

      {sugg.length > 0 && (
        <Section title={t('Suggestions de position')}>
          {msg && <p className="mb-2 text-sm font-bold text-bad">{msg}</p>}
          <Card className="divide-y divide-line px-4">
            {sugg.slice(0, 3).map((s) => {
              const trick = byId.get(s.trickId)!;
              const target = stats.get(pairKey(s.trickId, s.stance))!;
              return (
                <div key={pairKey(s.trickId, s.stance)} className="flex items-center gap-3 py-2.5">
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => open(s.trickId, s.stance)}>
                    <div className="flex items-center gap-1.5 font-bold">
                      <span className="truncate">{trick.name}</span>
                      <Icon name="arrowRight" size={16} className="shrink-0 text-ink-soft" />
                      <span className="shrink-0">{STANCE_LABEL[s.stance]}</span>
                    </div>
                    <div className="text-sm text-ink-soft">
                      {t('{stance} solide', { stance: STANCE_LABEL[s.from] })} · {target.count ? `${formatScore(target.score)}/10` : t('jamais tenté')}
                    </div>
                  </button>
                  <Button onClick={async () => setMsg(pinMessage(await actions.togglePin(s)))} disabled={focus.length >= MAX_FOCUS}>
                    <Icon name="pin" size={18} />
                    {t('Épingler')}
                  </Button>
                </div>
              );
            })}
          </Card>
        </Section>
      )}

      {revision.length > 0 && (
        <div className="px-4 pb-2">
          <a href="#/more" className="flex items-center gap-2 rounded-[18px] border border-line bg-card px-4 py-4 active:bg-card-soft">
            <span className="eyebrow">{t('Révision')}</span>
            <span className="ml-auto font-bold">
              {tn(revision.length, '{n} couple à réviser', '{n} couples à réviser')}
            </span>
            <Icon name="arrowRight" size={18} />
          </a>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3">
        <h2 className="eyebrow">{t('Grille')}</h2>
        <Segmented
          label={t('Regrouper par')}
          value={grouping}
          onChange={setGroup}
          options={[
            { value: 'category', label: t('Catégorie') },
            { value: 'belt', label: t('Médaille') },
          ]}
        />
      </div>
      <div className="px-5 pb-3">
        <Legend />
      </div>

      <div className="sticky top-0 z-10 bg-page/95 px-4 backdrop-blur">
        <div className="grid grid-cols-[1fr_repeat(4,3.25rem)] gap-1 border-b-2 border-ink px-1 py-2">
          <span className="eyebrow self-center">Trick</span>
          {STANCES.map((s) => (
            <span key={s} className="num text-center text-sm font-bold" title={STANCE_LABEL[s]}>
              {STANCE_SHORT[s]}
            </span>
          ))}
        </div>
      </div>

      {groups.map(({ key, title, rows }) => {
        if (!rows.length) return null;
        return (
          <section key={key} className="px-4 pt-4 pb-1">
            <h3 className="eyebrow mb-2 px-1">{title}</h3>
            <div className="grid gap-1">
              {rows.map((trick) => (
                <div key={trick.id} className="grid grid-cols-[1fr_repeat(4,3.25rem)] items-center gap-1">
                  <button type="button" onClick={() => open(trick.id, trick.stances[0])} className="min-w-0 pr-1 pl-1 text-left">
                    <div className="flex items-start gap-1.5 text-[15px] leading-tight font-bold">
                      {trick.belt && <span className="pt-[3px]"><BeltDot belt={trick.belt} size={11} /></span>}
                      <span className="line-clamp-2 break-words">{trick.name}</span>
                    </div>
                    <div className="num text-[11px] text-ink-soft">
                      {t('NIV')} {trick.level}
                      {grouping === 'belt' && !trick.belt ? ` · ${CATEGORY_LABEL[trick.category].toUpperCase()}` : ''}
                    </div>
                  </button>
                  {STANCES.map((s) => {
                    const st = stats.get(pairKey(trick.id, s));
                    return (
                      <ScoreCell
                        key={s}
                        disabled={!trick.stances.includes(s) || !st}
                        score={st?.score ?? null}
                        status={st?.status ?? 'never'}
                        label={`${trick.name} ${STANCE_LABEL[s]}`}
                        certified={certified?.has(pairKey(trick.id, s))}
                        onClick={() => open(trick.id, s)}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </section>
        );
      })}
      <p className="px-4 py-6 text-center">
        <a href="#/tricks" className="text-sm font-bold underline decoration-2 underline-offset-4">{t('Gérer le répertoire')}</a>
      </p>
    </div>
  );
}
