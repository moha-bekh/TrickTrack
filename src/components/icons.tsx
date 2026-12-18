import type { SVGProps } from 'react';

/** Icônes de l'app : un seul trait (2.25), bouts arrondis, grille 24. Décoratives par défaut. */
const PATHS = {
  arrowRight: 'M5 12h14M13 6l6 6-6 6',
  arrowLeft: 'M19 12H5M11 6l-6 6 6 6',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  undo: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  pin: 'M12 17v5M8 3h8l-1.5 6 3.5 3.5v1.5H6v-1.5L9.5 9z',
  play: 'M7 5.5v13l11-6.5z',
} as const;

export type IconName = keyof typeof PATHS | 'record';

export function Icon({ name, size = 20, ...props }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
      className="shrink-0"
      {...props}
    >
      {name === 'record' ? <circle cx="12" cy="12" r="6" fill="currentColor" stroke="none" /> : <path d={PATHS[name]} fill={name === 'play' ? 'currentColor' : 'none'} />}
    </svg>
  );
}
