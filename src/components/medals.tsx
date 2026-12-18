import { useId } from 'react';
import { Button, cx } from './ui';
import { t, tn } from '../i18n';
import { BELT_COLOR, BELT_LABEL, type Belt } from '../types';

/** Médaille dessinée : ruban, disque métallique bordé d'encre, étoile au centre. Grisée tant qu'elle est verrouillée. */
export function Medal({ belt, locked = false, size = 56 }: { belt: Belt; locked?: boolean; size?: number }) {
  const id = useId().replace(/:/g, '');
  const color = BELT_COLOR[belt];
  const legend = belt === 'noire';
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className={cx('shrink-0', locked && 'opacity-55 saturate-[.35]')}>
      <defs>
        <linearGradient id={`m${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity={legend ? 0.25 : 0.65} />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.18" />
        </linearGradient>
      </defs>
      {/* ruban */}
      <path d="M20 2h10l6 18h-10z" fill="#6150db" stroke="#0b0a10" strokeWidth="2" strokeLinejoin="round" />
      <path d="M44 2H34l-6 18h10z" fill="#3e3561" stroke="#0b0a10" strokeWidth="2" strokeLinejoin="round" />
      {/* disque */}
      <circle cx="32" cy="40" r="20" fill={color} stroke="#0b0a10" strokeWidth="2.5" />
      <circle cx="32" cy="40" r="20" fill={`url(#m${id})`} />
      <circle cx="32" cy="40" r="14.5" fill="none" stroke={legend ? '#f2c230' : '#0b0a10'} strokeOpacity={legend ? 1 : 0.35} strokeWidth="1.5" />
      <path
        d="M32 31.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"
        fill={legend ? '#f2c230' : '#0b0a10'}
        fillOpacity={legend ? 1 : 0.8}
      />
    </svg>
  );
}

/** Animation sobre de déblocage, affichée en fin de session. */
export function BeltUnlock({ belts, onClose }: { belts: Belt[]; onClose: () => void }) {
  if (!belts.length) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label={t('Médaille débloquée')} className="unlock-backdrop fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-6">
      <div className="unlock-card w-full max-w-sm rounded-[22px] border-2 border-ink bg-card p-6 text-center">
        <div className="eyebrow">{tn(belts.length, 'Médaille débloquée', 'Médailles débloquées')}</div>
        <div className="mt-4 grid justify-items-center gap-5">
          {belts.map((b, i) => (
            <div key={b} className="grid justify-items-center gap-2">
              <div className="unlock-belt" style={{ animationDelay: `${200 + i * 250}ms` }}>
                <Medal belt={b} size={128} />
              </div>
              <div className="text-3xl font-extrabold">{BELT_LABEL[b]}</div>
            </div>
          ))}
        </div>
        <Button variant="primary" big arrow className="mt-6 w-full" onClick={onClose} autoFocus>
          {t('Continuer')}
        </Button>
      </div>
    </div>
  );
}
