import { useEffect, useRef, useState } from 'react';
import { actions } from '../actions';
import { useSpotPhotos } from '../hooks';
import { t, tn } from '../i18n';
import { resizePhoto, shareSpot } from '../spotPhotos';
import { useHideTabBar } from '../tabbar';
import type { Spot, SpotPhoto } from '../types';
import { Icon } from './icons';
import { Button, Section, cx, fmtDate } from './ui';

/** URL locale d'une photo, libérée quand elle n'est plus affichée. */
export function usePhotoUrl(photo: SpotPhoto | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!photo) return setUrl(undefined);
    const u = URL.createObjectURL(photo.blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [photo]);
  return url;
}

function Thumb({ photo, label, onOpen }: { photo: SpotPhoto; label: string; onOpen: () => void }) {
  const url = usePhotoUrl(photo);
  return (
    <button type="button" onClick={onOpen} aria-label={label} className="aspect-square overflow-hidden rounded-[14px] border border-line bg-card-soft active:opacity-80">
      {url && <img src={url} alt="" className="h-full w-full object-cover" />}
    </button>
  );
}

/** Photos du spot : ajout (appareil photo ou galerie), visionneuse, partage aux potes. */
export function SpotPhotos({ spot }: { spot: Spot }) {
  const photos = useSpotPhotos(spot.id);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  if (!photos) return null;

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setStatus(null);
    const ready: Awaited<ReturnType<typeof resizePhoto>>[] = [];
    let failed = 0;
    for (const f of Array.from(files)) {
      try {
        ready.push(await resizePhoto(f));
      } catch {
        failed++;
      }
    }
    if (ready.length) await actions.addSpotPhotos(spot.id, ready);
    setBusy(false);
    if (failed) setStatus(tn(failed, '{n} photo n’a pas pu être lue.', '{n} photos n’ont pas pu être lues.'));
  };

  const share = async () => {
    setStatus(null);
    try {
      const r = await shareSpot(spot, photos);
      if (r === 'downloaded') setStatus(t('Photos enregistrées dans tes téléchargements.'));
    } catch {
      setStatus(t('Partage impossible. Réessaie.'));
    }
  };

  return (
    <Section title={tn(photos.length, 'Photos · {n}', 'Photos · {n}')}>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          void add(e.target.files);
          e.target.value = '';
        }}
      />
      {photos.length === 0 ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
          className="flex w-full flex-col items-center gap-2 rounded-[18px] border-2 border-dashed border-line px-4 py-6 text-center active:bg-card-soft"
        >
          <Icon name="camera" size={28} />
          <span className="font-bold">{busy ? t('Ajout des photos…') : t('Ajouter des photos')}</span>
          <span className="text-sm text-ink-soft">{t('Montre le spot à tes potes pour les convaincre de venir.')}</span>
        </button>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {photos.map((p, i) => (
            <Thumb key={p.id} photo={p} label={t('Photo {n} sur {total}', { n: i + 1, total: photos.length })} onOpen={() => setOpen(i)} />
          ))}
          <button
            type="button"
            disabled={busy}
            onClick={() => input.current?.click()}
            aria-label={t('Ajouter des photos')}
            className="flex aspect-square flex-col items-center justify-center gap-1 rounded-[14px] border-2 border-dashed border-line text-sm font-bold text-ink-soft active:bg-card-soft"
          >
            <Icon name={busy ? 'camera' : 'plus'} size={22} />
            {busy ? t('Ajout…') : t('Ajouter')}
          </button>
        </div>
      )}
      <Button className="mt-3 w-full" onClick={() => void share()}>
        <Icon name="share" size={18} />
        {t('Partager le spot')}
      </Button>
      <p className={cx('mt-2 text-sm text-ink-soft')} role="status">
        {status ?? t('Les photos restent sur ton téléphone. Rien n’est envoyé tant que tu ne partages pas.')}
      </p>
      {open !== null && photos[open] && (
        <Viewer
          photos={photos}
          index={open}
          onIndex={setOpen}
          onClose={() => setOpen(null)}
          onDelete={async (p) => {
            if (!confirm(t('Supprimer cette photo ?'))) return;
            await actions.deleteSpotPhoto(p.id);
            setOpen(photos.length > 1 ? Math.max(0, Math.min(open, photos.length - 2)) : null);
          }}
        />
      )}
    </Section>
  );
}

function Viewer({
  photos,
  index,
  onIndex,
  onClose,
  onDelete,
}: {
  photos: SpotPhoto[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  onDelete: (p: SpotPhoto) => void;
}) {
  useHideTabBar();
  const photo = photos[index];
  const url = usePhotoUrl(photo);
  const startX = useRef<number | null>(null);
  const step = (d: number) => onIndex((index + d + photos.length) % photos.length);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('Photo {n} sur {total}', { n: index + 1, total: photos.length })}
      className="fixed inset-0 z-50 flex flex-col bg-black text-white"
      onTouchStart={(e) => (startX.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (startX.current === null || photos.length < 2) return;
        const dx = e.changedTouches[0].clientX - startX.current;
        startX.current = null;
        if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
      }}
    >
      <div className="flex items-center justify-between gap-2 px-2 pt-[max(env(safe-area-inset-top),8px)]">
        <button type="button" onClick={onClose} aria-label={t('Fermer')} className="flex h-12 w-12 items-center justify-center">
          <Icon name="close" size={22} />
        </button>
        <span className="num text-sm text-white/70">
          {index + 1} / {photos.length} · {fmtDate(photo.createdAt)}
        </span>
        <button type="button" onClick={() => onDelete(photo)} className="h-12 px-3 text-sm font-bold text-missed">
          {t('Supprimer')}
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center">{url && <img src={url} alt="" className="max-h-full max-w-full object-contain" />}</div>
      {photos.length > 1 && (
        <div className="flex justify-between px-2 pb-[max(env(safe-area-inset-bottom),8px)]">
          <button type="button" onClick={() => step(-1)} aria-label={t('Photo précédente')} className="flex h-12 w-12 items-center justify-center">
            <Icon name="arrowLeft" size={22} />
          </button>
          <button type="button" onClick={() => step(1)} aria-label={t('Photo suivante')} className="flex h-12 w-12 items-center justify-center">
            <Icon name="arrowRight" size={22} />
          </button>
        </div>
      )}
    </div>
  );
}
