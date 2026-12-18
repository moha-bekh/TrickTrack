import { useCallback, useEffect, useRef, useState } from 'react';
import { lang, t } from '../i18n';
import type { Clip } from '../types';
import {
  COMPARE_SPEEDS,
  clampTime,
  chronological,
  fmtClock,
  fmtSpeed,
  needsResync,
  stepTime,
  timelineLength,
  type CompareSpeed,
} from '../clipCompare';
import { Icon } from './icons';
import { Segmented, cx, daysAgo, fmtDate } from './ui';

/**
 * URL d'un clip, révoquée quand le clip change ou que l'écran se ferme.
 * Indexée sur l'id : une requête live renvoie un nouvel objet Blob à chaque relecture,
 * ce qui rechargerait la vidéo pour rien.
 */
function useObjectUrl(clip: Clip) {
  const [url, setUrl] = useState<string>();
  const blob = useRef(clip.blob);
  blob.current = clip.blob;
  useEffect(() => {
    const u = URL.createObjectURL(blob.current);
    setUrl(u);
    return () => {
      URL.revokeObjectURL(u);
      setUrl(undefined);
    };
  }, [clip.id]);
  return url;
}

/** Pause : deux barres, au trait de l'app (l'icône n'existe pas encore dans icons.tsx). */
const PauseIcon = () => (
  <svg width={22} height={22} viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
    <rect x="6" y="5" width="4.25" height="14" rx="1.2" />
    <rect x="13.75" y="5" width="4.25" height="14" rx="1.2" />
  </svg>
);

/**
 * Deux clips lus ensemble : « avant » (le plus ancien) et « après » (le plus récent).
 * Une seule commande lecture/pause, une vitesse, une frise et le pas à pas image par image.
 * La vidéo la plus longue mène ; l'autre est recalée si elle dérive, et s'arrête sur sa
 * dernière image si elle est plus courte.
 */
export function ClipCompare({ a, b }: { a: Clip; b: Clip }) {
  const [before, after] = chronological([a, b]);
  const urlA = useObjectUrl(before);
  const urlB = useObjectUrl(after);
  const refA = useRef<HTMLVideoElement>(null);
  const refB = useRef<HTMLVideoElement>(null);
  const [durA, setDurA] = useState(0);
  const [durB, setDurB] = useState(0);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<CompareSpeed>(0.5);
  const raf = useRef(0);

  const total = timelineLength(durA, durB);
  const videos = () => [refA.current, refB.current].filter((v): v is HTMLVideoElement => !!v);

  /** Place les deux vidéos sur un temps commun (chacune bornée à sa durée). */
  const seek = useCallback((tt: number) => {
    for (const v of [refA.current, refB.current]) if (v && Number.isFinite(v.duration)) v.currentTime = clampTime(tt, v.duration);
    setTime(tt);
  }, []);

  const pause = useCallback(() => {
    cancelAnimationFrame(raf.current);
    const vs = [refA.current, refB.current].filter((v): v is HTMLVideoElement => !!v);
    for (const v of vs) v.pause();
    // La frise s'arrête exactement là où la vidéo qui mène s'est arrêtée.
    if (vs.length) setTime(vs.reduce((m, v) => ((v.duration || 0) > (m.duration || 0) ? v : m)).currentTime);
    setPlaying(false);
  }, []);

  // Boucle de lecture : la plus longue mène, l'autre suit.
  const tick = useCallback(() => {
    const A = refA.current;
    const B = refB.current;
    if (!A || !B) return;
    const [master, follower] = (A.duration || 0) >= (B.duration || 0) ? [A, B] : [B, A];
    const now = master.currentTime;
    if (needsResync(follower.currentTime, now, follower.duration || 0)) follower.currentTime = now;
    setTime(now);
    if (master.ended || now >= (master.duration || 0)) {
      pause();
      return;
    }
    raf.current = requestAnimationFrame(tick);
  }, [pause]);

  const play = async () => {
    if (!total) return;
    const start = time >= total - 0.01 ? 0 : time;
    seek(start);
    setPlaying(true);
    try {
      await Promise.all(
        videos().map((v) => {
          v.playbackRate = speed;
          return v.currentTime < (v.duration || 0) ? v.play() : Promise.resolve();
        }),
      );
      cancelAnimationFrame(raf.current);
      raf.current = requestAnimationFrame(tick);
    } catch {
      pause();
    }
  };

  // Vitesse appliquée aux deux vidéos, même en pleine lecture.
  useEffect(() => {
    for (const v of [refA.current, refB.current]) {
      if (!v) continue;
      v.defaultPlaybackRate = speed;
      v.playbackRate = speed;
    }
  }, [speed, urlA, urlB]);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  /** Temps réel de la vidéo qui mène (l'état `time` peut avoir une image de retard). */
  const masterTime = () => {
    const vs = videos();
    if (!vs.length) return time;
    return vs.reduce((m, v) => ((v.duration || 0) > (m.duration || 0) ? v : m)).currentTime;
  };

  const step = (dir: 1 | -1) => {
    const now = playing ? masterTime() : time;
    pause();
    seek(stepTime(now, dir, total));
  };

  const ready = total > 0;
  const lng = lang();

  return (
    <div>
      <div className="grid gap-3 landscape:grid-cols-2">
        <ClipPane label={t('Avant')} clip={before} url={urlA} videoRef={refA} onDuration={setDurA} />
        <ClipPane label={t('Après')} clip={after} url={urlB} videoRef={refB} onDuration={setDurB} />
      </div>

      <div className="mt-4 rounded-[18px] border border-line bg-card p-3">
        <div className="flex items-center gap-3">
          <span className="num w-[4.5rem] shrink-0 text-sm font-bold">{fmtClock(time)}</span>
          <input
            type="range"
            min={0}
            max={total || 0}
            step={0.001}
            value={Math.min(time, total)}
            disabled={!ready}
            onChange={(e) => {
              pause();
              seek(Number(e.target.value));
            }}
            aria-label={t('Position dans les deux clips')}
            aria-valuetext={fmtClock(time)}
            className="h-11 min-w-0 flex-1 accent-[#0b0a10]"
          />
          <span className="num w-[4.5rem] shrink-0 text-right text-sm text-ink-soft">{fmtClock(total)}</span>
        </div>

        <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <button
            type="button"
            onClick={() => step(-1)}
            disabled={!ready}
            aria-label={t('Image précédente')}
            className="key flex min-h-[52px] items-center justify-center gap-1 border-line bg-card-soft text-sm font-bold disabled:opacity-50"
          >
            <Icon name="arrowLeft" size={18} />
            <span className="num">{t('1 img')}</span>
          </button>
          <button
            type="button"
            onClick={() => (playing ? pause() : play())}
            disabled={!ready}
            aria-label={playing ? t('Pause') : t('Lire les deux clips')}
            className="key flex h-16 w-16 items-center justify-center rounded-full border-black bg-ink text-white disabled:opacity-50"
          >
            {playing ? <PauseIcon /> : <Icon name="play" size={24} />}
          </button>
          <button
            type="button"
            onClick={() => step(1)}
            disabled={!ready}
            aria-label={t('Image suivante')}
            className="key flex min-h-[52px] items-center justify-center gap-1 border-line bg-card-soft text-sm font-bold disabled:opacity-50"
          >
            <span className="num">{t('1 img')}</span>
            <Icon name="arrowRight" size={18} />
          </button>
        </div>

        <div className="mt-3 flex items-center gap-3">
          <span className="eyebrow shrink-0">{t('Vitesse')}</span>
          <Segmented
            className="flex-1"
            label={t('Vitesse de lecture')}
            value={String(speed)}
            options={COMPARE_SPEEDS.map((s) => ({ value: String(s), label: fmtSpeed(s, lng) }))}
            onChange={(v) => setSpeed(Number(v) as CompareSpeed)}
          />
        </div>
      </div>
    </div>
  );
}

function ClipPane({
  label,
  clip,
  url,
  videoRef,
  onDuration,
}: {
  label: string;
  clip: Clip;
  url?: string;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onDuration: (d: number) => void;
}) {
  return (
    <figure className="overflow-hidden rounded-[18px] border border-line bg-card">
      <figcaption className="flex items-baseline justify-between gap-2 px-3 py-2">
        <span className="eyebrow text-ink">{label}</span>
        <span className="num truncate text-xs text-ink-soft">
          {fmtDate(clip.createdAt)} · {daysAgo(clip.createdAt)}
        </span>
      </figcaption>
      <div className={cx('bg-black', !url && 'aspect-video')}>
        {url && (
          <video
            ref={videoRef}
            // #t : iOS n'affiche la première image d'un blob qu'avec un fragment de temps.
            src={`${url}#t=0.001`}
            playsInline
            muted
            preload="auto"
            disablePictureInPicture
            onLoadedMetadata={(e) => onDuration(e.currentTarget.duration)}
            onDurationChange={(e) => onDuration(e.currentTarget.duration)}
            aria-label={t('Clip du {date}', { date: fmtDate(clip.createdAt) })}
            className="mx-auto block max-h-[28vh] w-full object-contain landscape:max-h-[62vh]"
          />
        )}
      </div>
    </figure>
  );
}
