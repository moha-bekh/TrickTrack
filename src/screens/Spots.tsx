import { useState } from 'react';
import { actions } from '../actions';
import { Icon } from '../components/icons';
import { SpotPhotos, usePhotoUrl } from '../components/SpotPhotos';
import { Button, Empty, Section, TopBar, cx, daysAgo } from '../components/ui';
import { trickMap, useSpotCovers, useSpotStats, useSpotSummaries, useSpots, useTricks } from '../hooks';
import { t, tn } from '../i18n';
import { go } from '../router';
import { live, useActiveSession } from '../session';
import { SPOT_MIN_ATTEMPTS } from '../rules';
import { mapsUrl } from '../spots';
import { SPOT_KINDS, SPOT_KIND_LABEL, STANCE_SHORT, type SpotKind, type SpotPhoto } from '../types';

/** Mes spots : la liste, du plus récemment pratiqué au plus ancien. */
export function Spots() {
  const spots = useSpotSummaries();
  const covers = useSpotCovers();
  const [name, setName] = useState('');
  if (!spots) return null;

  const add = async () => {
    if (!name.trim()) return;
    const id = await actions.addSpot(name);
    setName('');
    go(`/spot/${id}`);
  };

  return (
    <div>
      <TopBar title={t('Mes spots')} meta={tn(spots.length, '{n} spot', '{n} spots')} backTo="/more" />
      <form
        className="flex gap-2 px-4 pt-2 pb-4"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('Skatepark, parking…')}
          aria-label={t('Nom du spot')}
          className="h-12 min-w-0 flex-1 rounded-[14px] border-2 border-line bg-card px-3 text-base font-semibold outline-none placeholder:text-faint focus:border-ink"
        />
        <button type="submit" disabled={!name.trim()} className="inline-flex h-12 items-center gap-1.5 rounded-[14px] bg-ink px-4 font-bold text-white disabled:opacity-50">
          <Icon name="plus" size={16} />
          {t('Ajouter')}
        </button>
      </form>
      {spots.length === 0 ? (
        <div className="px-4">
          <Empty>{t('Ajoute les spots où tu rides. Tes sessions y seront rattachées, et tu verras ce qui passe le mieux à chaque endroit.')}</Empty>
        </div>
      ) : (
        <ul className="grid gap-2 px-4">
          {spots.map(({ spot, sessions, lastVisit }) => (
            <li key={spot.id}>
              <a href={`#/spot/${spot.id}`} className="flex items-center gap-3 rounded-[18px] border border-line bg-card px-4 py-3 active:bg-card-soft">
                {covers?.get(spot.id) && <Cover photo={covers.get(spot.id)!} />}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-lg font-bold">{spot.name}</div>
                  <div className="eyebrow">
                    {[spot.kind && SPOT_KIND_LABEL[spot.kind], tn(sessions, '{n} session', '{n} sessions'), lastVisit && daysAgo(lastVisit)].filter(Boolean).join(' · ')}
                  </div>
                </div>
                <Icon name="arrowRight" size={18} />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Cover({ photo }: { photo: SpotPhoto }) {
  const url = usePhotoUrl(photo);
  return <div className="h-14 w-14 shrink-0 overflow-hidden rounded-[12px] bg-card-soft">{url && <img src={url} alt="" className="h-full w-full object-cover" />}</div>;
}

/** Fiche d'un spot : stats déduites des sessions, ce qui passe le mieux ici, infos modifiables. */
export function SpotDetail({ id }: { id: string }) {
  const spots = useSpots();
  const stats = useSpotStats(id);
  const byId = trickMap(useTricks());
  const active = useActiveSession();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<{ name: string; kind: SpotKind | null; note: string; address: string }>({ name: '', kind: null, note: '', address: '' });
  if (!spots || !stats) return null;
  const spot = spots.find((s) => s.id === id);
  if (!spot) return <TopBar title={t('Spot introuvable')} backTo="/spots" />;

  const edit = () => {
    setDraft({ name: spot.name, kind: spot.kind ?? null, note: spot.note ?? '', address: spot.address ?? '' });
    setEditing(true);
  };

  return (
    <div>
      <TopBar title={spot.name} meta={spot.kind ? SPOT_KIND_LABEL[spot.kind] : undefined} backTo="/spots" />
      <div className="grid grid-cols-3 divide-x divide-line border-y border-line">
        {[
          [t('Sessions'), String(stats.sessions)],
          [t('Essais'), String(stats.attempts)],
          [t('Posés'), stats.attempts ? `${stats.rate}%` : '—'],
        ].map(([k, v]) => (
          <div key={k} className="px-4 py-4">
            <div className="eyebrow">{k}</div>
            <div className="num text-2xl font-bold whitespace-nowrap">{v}</div>
          </div>
        ))}
      </div>
      {stats.lastVisit && <p className="px-4 pt-3 text-sm text-ink-soft">{t('Dernière session : {when}', { when: daysAgo(stats.lastVisit) })}</p>}

      <div className="grid gap-2 px-4 pt-4">
        {!active && (
          <Button
            variant="primary"
            arrow
            className="w-full"
            onClick={async () => {
              await live.start({ spotId: spot.id });
              go('/session');
            }}
          >
            {t('Démarrer une session ici')}
          </Button>
        )}
        <a href={mapsUrl(spot)} target="_blank" rel="noreferrer" className="key flex min-h-12 items-center justify-between gap-3 rounded-[14px] border border-line bg-card px-4 font-bold">
          <span className="min-w-0 py-2">
            <span className="block">{t('Itinéraire dans Plans')}</span>
            {spot.address && <span className="block truncate text-sm font-semibold text-ink-soft">{spot.address}</span>}
          </span>
          <Icon name="arrowRight" size={18} />
        </a>
        {!spot.address && (
          <button type="button" className="justify-self-start py-1 text-sm font-semibold text-ink-soft underline underline-offset-4" onClick={edit}>
            {t('Ajoute l’adresse pour un itinéraire précis')}
          </button>
        )}
      </div>

      <SpotPhotos spot={spot} />

      <Section title={t('Ce qui passe le mieux ici')}>
        {stats.pairs.length === 0 ? (
          <Empty>{t('Fais au moins {n} essais sur un trick ici pour le voir apparaître.', { n: SPOT_MIN_ATTEMPTS })}</Empty>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {stats.pairs.slice(0, 8).map((p) => {
              const diff = p.elsewhere === null ? null : p.rate - p.elsewhere;
              return (
                <li key={`${p.trickId}-${p.stance}`}>
                  <a href={`#/trick/${p.trickId}/${p.stance}`} className="flex items-center gap-3 py-3 active:bg-card-soft">
                    <span className="min-w-0 flex-1 truncate font-bold">
                      {byId.get(p.trickId)?.name ?? p.trickId} <span className="num text-sm text-ink-soft">{STANCE_SHORT[p.stance]}</span>
                    </span>
                    <span className="num text-sm text-ink-soft">{tn(p.attempts, '{n} essai', '{n} essais')}</span>
                    <span className="num w-12 text-right text-lg font-bold">{p.rate}%</span>
                    <span
                      className={cx('num w-16 text-right text-sm font-bold', diff === null ? 'text-ink-soft' : diff > 0 ? 'text-good' : diff < 0 ? 'text-bad' : 'text-ink-soft')}
                      title={t('Par rapport à ailleurs')}
                    >
                      {diff === null ? '—' : `${diff > 0 ? '+' : ''}${diff} pts`}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
        {stats.pairs.length > 0 && <p className="mt-2 text-sm text-ink-soft">{t('Écart avec ta réussite sur ce trick partout ailleurs.')}</p>}
      </Section>

      <Section
        title={t('Infos')}
        right={
          <button type="button" className="text-sm underline underline-offset-4" onClick={() => (editing ? setEditing(false) : edit())}>
            {editing ? t('Annuler') : t('Modifier')}
          </button>
        }
      >
        {editing ? (
          <form
            className="grid gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              await actions.updateSpot(spot.id, draft);
              setEditing(false);
            }}
          >
            <input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              aria-label={t('Nom du spot')}
              className="h-12 rounded-[14px] border-2 border-line bg-card px-3 text-lg font-semibold outline-none focus:border-ink"
            />
            <input
              value={draft.address}
              onChange={(e) => setDraft({ ...draft, address: e.target.value })}
              placeholder={t('Adresse (rue, ville)')}
              aria-label={t('Adresse')}
              autoComplete="street-address"
              className="h-12 rounded-[14px] border-2 border-line bg-card px-3 text-base font-semibold outline-none placeholder:text-faint focus:border-ink"
            />
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('Type')}>
              {SPOT_KINDS.map((k) => {
                const on = draft.kind === k;
                return (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setDraft({ ...draft, kind: on ? null : k })}
                    className={cx('min-h-10 rounded-full px-4 text-sm font-bold', on ? 'bg-ink text-white' : 'border border-line bg-deep text-ink')}
                  >
                    {SPOT_KIND_LABEL[k]}
                  </button>
                );
              })}
            </div>
            <textarea
              value={draft.note}
              onChange={(e) => setDraft({ ...draft, note: e.target.value })}
              rows={3}
              placeholder={t('Sol lisse, blindé le samedi, ferme à 20 h…')}
              aria-label={t('Note')}
              className="rounded-[14px] border-2 border-line bg-card p-3 text-base outline-none placeholder:text-faint focus:border-ink"
            />
            <Button variant="primary" type="submit" disabled={!draft.name.trim()}>
              {t('Enregistrer')}
            </Button>
          </form>
        ) : spot.note ? (
          <p className="whitespace-pre-wrap text-ink-soft">{spot.note}</p>
        ) : (
          <p className="text-ink-soft">{t('Pas de note. Ajoute ce qui compte : le sol, l’affluence, les horaires.')}</p>
        )}
      </Section>

      <div className="px-4 pt-2 pb-6">
        <button
          type="button"
          className="text-sm text-bad underline underline-offset-4"
          onClick={async () => {
            if (!confirm(t('Supprimer ce spot ? Ses sessions restent, sans spot.'))) return;
            await actions.deleteSpot(spot.id);
            go('/spots');
          }}
        >
          {t('Supprimer ce spot')}
        </button>
      </div>
    </div>
  );
}
