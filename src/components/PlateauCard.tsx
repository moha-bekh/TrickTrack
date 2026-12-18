import { spotMap, trickMap, usePlateau, usePlateaus, useSpots, useTricks } from '../hooks';
import { t, tn } from '../i18n';
import type { Plateau, PlateauTip } from '../plateau';
import { STATUS_LABEL } from '../rules';
import { formatScore, pairKey } from '../stats';
import { STANCE_LABEL, type Spot, type Stance, type Trick } from '../types';
import { Icon } from './icons';
import { BeltDot, Card, Section, STATUS_CLASS, cx } from './ui';

/** Nombre de plateaux affichés sur l'accueil. */
export const HOME_PLATEAUS = 2;

const pairName = (byId: Map<string, Trick>, trickId: string, stance: Stance) =>
  `${byId.get(trickId)?.name ?? '?'} ${STANCE_LABEL[stance]}`;

/** « 4/10 » ou « 3–4/10 » selon que le score a varié sur le plateau. */
const rangeText = (p: Plateau) =>
  p.min === p.max ? `${formatScore(p.min)}/10` : `${formatScore(p.min)}–${formatScore(p.max)}/10`;

/** Une piste en une ligne courte (accueil). */
function tipLine(tip: PlateauTip, byId: Map<string, Trick>, spots: Map<string, Spot>): string {
  if (tip.kind === 'easier') return t('Repasse par {name}', { name: pairName(byId, tip.trickId, tip.stance) });
  if (tip.kind === 'spot') return t('Essaie à {spot}', { spot: spots.get(tip.spotId)?.name ?? '?' });
  return t('Filme un essai');
}

function TipRow({ tip, byId, spots }: { tip: PlateauTip; byId: Map<string, Trick>; spots: Map<string, Spot> }) {
  const row = 'flex min-h-14 items-center gap-3 py-2.5';
  if (tip.kind === 'easier') {
    const trick = byId.get(tip.trickId);
    return (
      <li>
        <a href={`#/trick/${tip.trickId}/${tip.stance}`} className={cx(row, 'active:opacity-70')}>
          <span className="min-w-0 flex-1">
            <span className="eyebrow block">{t('Plus simple')}</span>
            <span className="flex items-center gap-1.5 font-bold">
              <BeltDot belt={trick?.belt} size={10} />
              <span className="truncate">{pairName(byId, tip.trickId, tip.stance)}</span>
            </span>
            <span className="block text-sm text-ink-soft">
              {STATUS_LABEL[tip.status]}
              {tip.score !== null && ` · ${formatScore(tip.score)}/10`}
            </span>
          </span>
          <Icon name="arrowRight" size={18} />
        </a>
      </li>
    );
  }
  if (tip.kind === 'spot') {
    return (
      <li>
        <a href={`#/spot/${tip.spotId}`} className={cx(row, 'active:opacity-70')}>
          <span className="min-w-0 flex-1">
            <span className="eyebrow block">{t('Spot')}</span>
            <span className="block truncate font-bold">{spots.get(tip.spotId)?.name ?? '?'}</span>
            <span className="num block text-sm text-ink-soft">{t('{a} % là-bas, {b} % ailleurs', { a: tip.rate, b: tip.elsewhere })}</span>
          </span>
          <Icon name="arrowRight" size={18} />
        </a>
      </li>
    );
  }
  return (
    <li className={row}>
      <span className="min-w-0 flex-1">
        <span className="eyebrow block">{t('Vidéo')}</span>
        <span className="block font-bold">{t('Filme un essai')}</span>
        <span className="block text-sm text-ink-soft">{t('Au ralenti, tu verras ce qui coince.')}</span>
      </span>
      <Icon name="record" size={18} className="shrink-0 text-missed" />
    </li>
  );
}

/** Un plateau et ses pistes, pour la fiche d'un trick. */
export function PlateauCard({ plateau, byId, spots }: { plateau: Plateau; byId: Map<string, Trick>; spots: Map<string, Spot> }) {
  return (
    <Card className="px-4 pt-3.5 pb-1">
      <div className="flex items-baseline justify-between gap-3">
        <span className="eyebrow">{tn(plateau.sessions, '{n} session sans progrès', '{n} sessions sans progrès')}</span>
        <span className="num text-sm font-bold">{rangeText(plateau)}</span>
      </div>
      <p className="mt-1.5 font-bold">
        {plateau.tips.length ? t('Ton score ne bouge plus. Change d’angle :') : t('Ton score ne bouge plus. Fais une pause sur ce trick, puis reviens-y.')}
      </p>
      {plateau.tips.length > 0 && (
        <ul className="mt-1 divide-y divide-line">
          {plateau.tips.map((tip) => (
            <TipRow key={tip.kind} tip={tip} byId={byId} spots={spots} />
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Liste compacte des plateaux (accueil) : un couple par ligne, sa première piste en dessous. */
export function PlateauList({
  plateaus,
  byId,
  spots,
  max = HOME_PLATEAUS,
}: {
  plateaus: Plateau[];
  byId: Map<string, Trick>;
  spots: Map<string, Spot>;
  max?: number;
}) {
  return (
    <ul className="grid gap-2">
      {plateaus.slice(0, max).map((p) => {
        const trick = byId.get(p.trickId);
        if (!trick) return null;
        const tip = p.tips[0];
        return (
          <li key={pairKey(p.trickId, p.stance)}>
            <a
              href={`#/trick/${p.trickId}/${p.stance}`}
              className="flex min-h-14 items-center gap-3 rounded-[18px] border border-line bg-card py-2 pr-3 pl-4 active:bg-card-soft"
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-lg font-bold">
                  <BeltDot belt={trick.belt} /> <span className="truncate">{trick.name}</span>
                </span>
                <span className="eyebrow block truncate">
                  {STANCE_LABEL[p.stance]} · {tn(p.sessions, '{n} session', '{n} sessions')} · {rangeText(p)}
                </span>
                {tip && <span className="block truncate text-sm font-semibold">{tipLine(tip, byId, spots)}</span>}
              </span>
              <span className={cx('num grid h-11 min-w-11 place-items-center rounded-[10px] px-1.5 text-base font-bold ring-1 ring-ink/20', STATUS_CLASS.progress)}>
                {formatScore(p.score)}
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/** Section « Tu stagnes sur » de l'accueil (rien si aucun plateau). */
export function PlateauSection({ max = HOME_PLATEAUS }: { max?: number }) {
  const list = usePlateaus();
  const tricks = useTricks();
  const spots = useSpots();
  if (!list?.length || !tricks || !spots) return null;
  return (
    <Section title={t('Tu stagnes sur')} right={list.length > max ? <span className="num text-sm font-bold">{list.length}</span> : undefined}>
      <PlateauList plateaus={list} byId={trickMap(tricks)} spots={spotMap(spots)} max={max} />
    </Section>
  );
}

/** Section plateau de la fiche d'un couple (rien s'il ne stagne pas). */
export function TrickPlateau({ trickId, stance }: { trickId: string; stance: Stance }) {
  const plateau = usePlateau(trickId, stance);
  const tricks = useTricks();
  const spots = useSpots();
  if (!plateau || !tricks || !spots) return null;
  return (
    <Section title={t('Tu stagnes')}>
      <PlateauCard plateau={plateau} byId={trickMap(tricks)} spots={spotMap(spots)} />
    </Section>
  );
}
