import { useState } from 'react';
import { actions } from '../actions';
import { Medal } from '../components/medals';
import { BeltDot, Button, Card, TopBar, cx } from '../components/ui';
import { trickMap, useBeltProgress, useBlackBelt, useTricks } from '../hooks';
import { Icon } from '../components/icons';
import { locale, t, tn } from '../i18n';
import { BELT_RULES } from '../rules';
import { go } from '../router';
import type { BeltProgress } from '../stats';
import { BELTS, BELT_LABEL, STANCE_LABEL, STANCE_SHORT, type Belt } from '../types';

/* Les paliers internes (ex-ceintures) s'affichent en médailles de jeu : Fer → Légende. */

function ruleText(belt: Belt): string {
  const r = BELT_RULES[belt];
  if (r.kind === 'manual') return t('Objectif personnel : filmer une vraie part.');
  const src = BELT_LABEL[r.source];
  return r.stances === 'all'
    ? t('Tous les tricks {medal} au moins solides dans toutes leurs positions.', { medal: src })
    : t('Tous les tricks {medal} au moins solides en regular.', { medal: src });
}

export function Belts() {
  const progress = useBeltProgress();
  const tricks = useTricks();
  const black = useBlackBelt();
  if (!progress || !tricks || !black) return null;
  const byId = trickMap(tricks);
  const count = progress.filter((p) => p.unlocked).length;

  return (
    <div>
      <TopBar title={t('Médailles')} meta={tn(count, '{n} sur 7 débloquée', '{n} sur 7 débloquées')} />
      <div className="flex justify-center gap-1.5 px-4 pt-1 pb-3" aria-hidden>
        {progress.map((p) => (
          <Medal key={p.belt} belt={p.belt} locked={!p.unlocked} size={40} />
        ))}
      </div>
      <div className="px-4 pb-3">
        <Button arrow className="w-full" onClick={() => go('/path')}>
          {t('Voir le parcours')}
        </Button>
      </div>
      <div className="grid gap-3 px-4 pb-3">
        {progress.map((p) => (
          <MedalCard key={p.belt} p={p} byId={byId} blackAt={black.at} />
        ))}
      </div>
    </div>
  );
}

function MedalCard({ p, byId, blackAt }: { p: BeltProgress; byId: ReturnType<typeof trickMap>; blackAt?: number }) {
  const [open, setOpen] = useState(false);
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
  const tier = BELTS.indexOf(p.belt) + 1;
  return (
    <Card className={cx('overflow-hidden', p.unlocked && 'border-2 border-ink')}>
      <div className="flex items-center gap-4 p-4">
        <Medal belt={p.belt} locked={!p.unlocked} size={56} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-xl font-extrabold">{BELT_LABEL[p.belt]}</h2>
            {p.unlocked ? (
              <span className="num rounded-[8px] bg-ink px-2 py-1 text-[11px] font-bold text-white">{t('DÉBLOQUÉE')}</span>
            ) : (
              !p.manual && (
                <span className="num text-sm font-bold">
                  {p.done}/{p.total}
                </span>
              )
            )}
          </div>
          <div className="eyebrow">{t('Palier {n}', { n: tier })}</div>
          <p className="mt-0.5 text-sm text-ink-soft">{ruleText(p.belt)}</p>
        </div>
      </div>

      {p.manual ? (
        <div className="px-4 pb-4">
          <Button variant={p.unlocked ? 'ghost' : 'primary'} className="w-full" aria-pressed={p.unlocked} onClick={() => actions.setBlackBelt(!p.unlocked)}>
            {p.unlocked
              ? <span className="inline-flex items-center gap-2"><Icon name="check" size={18} />{`${blackAt ? t('Part filmée le {date}', { date: new Date(blackAt).toLocaleDateString(locale()) }) : t('Part filmée')} · ${t('décocher')}`}</span>
              : t('J’ai filmé ma part')}
          </Button>
        </div>
      ) : p.total === 0 ? (
        <p className="px-4 pb-4 text-sm text-ink-soft">{t("Aucun trick dans cette médaille pour l'instant. Ajoute-en depuis le répertoire.")}</p>
      ) : (
        <>
          <div className="mx-4 h-2.5 overflow-hidden rounded-full bg-ink/15" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-ink" style={{ width: `${pct}%` }} />
          </div>
          {p.missing.length > 0 ? (
            <div className="px-4 pt-2 pb-3">
              <button type="button" onClick={() => setOpen(!open)} className="min-h-11 text-sm font-bold underline decoration-2 underline-offset-4">
                {open ? t('Masquer') : tn(p.missing.length, 'Il manque {n} trick', 'Il manque {n} tricks')}
              </button>
              {open && (
                <ul className="mt-1 divide-y divide-line border-t border-line">
                  {p.missing.map((m) => {
                    const trick = byId.get(m.trickId);
                    return (
                      <li key={m.trickId}>
                        <button type="button" onClick={() => go(`/trick/${m.trickId}/${m.stances[0]}`)} className="flex min-h-12 w-full items-center gap-2 text-left">
                          <BeltDot belt={trick?.belt} size={10} />
                          <span className="flex-1 truncate font-bold">{trick?.name}</span>
                          <span className="num text-sm text-ink-soft" title={m.stances.map((s) => STANCE_LABEL[s]).join(', ')}>
                            {m.stances.map((s) => STANCE_SHORT[s]).join(' ')}
                          </span>
                          <Icon name="arrowRight" size={18} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : (
            <div className="h-4" />
          )}
        </>
      )}
    </Card>
  );
}
