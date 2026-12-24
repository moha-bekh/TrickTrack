import { useState, type ReactNode } from 'react';
import { actions } from '../actions';
import { BeltDot, Button, Card, Empty, Legend, ScoreCell, Section, Segmented, cx, pinMessage } from '../components/ui';
import { useStreak } from '../engage';
import { dayLetters, streakStatus } from '../streak';
import { trickMap, useBeltProgress, useCertified, useFocus, useStats } from '../hooks';
import { useActiveSession } from '../session';
import { t, tn } from '../i18n';
import { MAX_FOCUS } from '../rules';
import { go } from '../router';
import { Medal } from '../components/medals';
import { DEVICE_KEYS, useDevice } from '../device';
import { Icon } from '../components/icons';
import { FocusList } from '../components/FocusList';
import { PlateauSection } from '../components/PlateauCard';
import { RecapCard } from '../components/RecapCard';
import { Shelf } from '../components/Shelf';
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
type HomeView = 'list' | 'grid';

/** Ligne de raccourci de l'accueil : même hauteur et même colonne d'étiquette pour toutes. */
const ROW = 'flex min-h-14 items-center gap-2.5 rounded-[18px] border border-line bg-card px-4 active:bg-card-soft';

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
  const [storedView, setView] = useDevice<HomeView | null>(DEVICE_KEYS.homeView, null);
  const view: HomeView = storedView ?? 'list';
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
      <header className="grid grid-cols-[minmax(0,1fr)] gap-2 px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)]">
        <Button variant="primary" big arrow className="mb-1 w-full" onClick={() => go('/session')}>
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

        {streak && (
          <div className="rounded-[18px] border border-line bg-card px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span className="eyebrow w-20 shrink-0">{t('Série')}</span>
              <span className="num text-xl leading-none font-bold">{streak.weeks}</span>
              <span className="text-sm font-bold">{tn(streak.weeks, 'semaine', 'semaines')}</span>
              <span className={cx('ml-auto text-right text-[13px] leading-tight', streak.safe ? 'text-ink-soft' : 'font-bold text-ink')}>
                {streakStatus(streak)}
              </span>
            </div>
            <div
              className="mt-2.5 flex items-center gap-2.5"
              aria-label={t('{n} jours roulés cette semaine, objectif {goal}', { n: streak.daysThisWeek, goal: streak.goal })}
              role="img"
            >
              <span className="w-20 shrink-0" aria-hidden />
              <span className="grid flex-1 grid-cols-7 gap-1" aria-hidden>
                {dayLetters().map((l, i) => (
                  <span
                    key={i}
                    className={cx(
                      'num flex h-7 items-center justify-center rounded-[8px] text-[11px] font-bold',
                      streak.days[i]
                        ? 'bg-ink text-white'
                        : i === streak.today
                          ? 'border border-dashed border-ink text-ink'
                          : i < streak.today
                            ? 'bg-card-soft text-ink-soft'
                            : 'text-ink-soft',
                    )}
                  >
                    {streak.days[i] ? <Icon name="check" size={13} strokeWidth={3} /> : l}
                  </span>
                ))}
              </span>
              <span className={cx('num w-9 shrink-0 text-right text-sm font-bold', !streak.safe && 'text-bad')} aria-hidden>
                {streak.daysThisWeek}/7
              </span>
            </div>
          </div>
        )}

        {belts && (
          <a href="#/belts" className={ROW}>
            <span className="eyebrow w-20 shrink-0">{t('Médailles')}</span>
            <span className="flex flex-1 justify-between" aria-label={t('{n} médailles débloquées sur 7', { n: belts.filter((b) => b.unlocked).length })}>
              {belts.map((b) => (
                <Medal key={b.belt} belt={b.belt} locked={!b.unlocked} size={24} />
              ))}
            </span>
            <span className="num inline-flex items-center gap-1 text-sm font-bold">{belts.filter((b) => b.unlocked).length}/7 <Icon name="arrowRight" size={16} /></span>
          </a>
        )}

        <a href="#/path" className={ROW}>
          <span className="eyebrow w-20 shrink-0">{t('Parcours')}</span>
          <span className="ml-auto truncate text-sm font-bold">{t('Tes prochains tricks')}</span>
          <Icon name="arrowRight" size={16} />
        </a>

        <a href="#/revision" className={ROW}>
          <span className="eyebrow w-20 shrink-0">{t('Révision')}</span>
          <span className="ml-auto truncate text-sm font-bold">{t('Plaque le trick demandé')}</span>
          <Icon name="arrowRight" size={16} />
        </a>

        <a href="#/stats" className={ROW}>
          <span className="eyebrow w-20 shrink-0">{t('Stats')}</span>
          <span className="ml-auto truncate text-sm font-bold">{t('Ton évolution')}</span>
          <Icon name="arrowRight" size={16} />
        </a>
      </header>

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
        <h2 className="eyebrow">{t('Tes tricks')}</h2>
        <Segmented
          size="sm"
          label={t('Affichage')}
          value={view}
          onChange={setView}
          options={[
            { value: 'list', label: t('Liste') },
            { value: 'grid', label: t('Grille') },
          ]}
        />
      </div>

      {view === 'list' ? (
        <Shelf tricks={tricks} stats={stats} focus={focus} sessionActive={!!active} />
      ) : (
      <>
      <Legend
        className="px-5 pb-2"
        trailing={
          <Segmented
            size="sm"
            className="shrink-0"
            label={t('Regrouper par')}
            value={grouping}
            onChange={setGroup}
            options={[
              { value: 'category', label: t('Catégorie') },
              { value: 'belt', label: t('Médaille') },
            ]}
          />
        }
      />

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
                        landed={st?.landedTotal}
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
      </>
      )}
      <p className="px-4 py-6 text-center">
        <a href="#/tricks" className="text-sm font-bold underline decoration-2 underline-offset-4">{t('Gérer le répertoire')}</a>
      </p>
    </div>
  );
}
