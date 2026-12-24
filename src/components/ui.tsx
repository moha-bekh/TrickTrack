import { useId, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { ACQUIRED_SESSIONS, MIN_ATTEMPTS_PER_SESSION, SCORE_WINDOW, SOLID_THRESHOLD, STATUS_LABEL, type Status } from '../rules';
import { back, go } from '../router';
import { useBackTarget } from '../swipeBack';
import { locale, t as tr } from '../i18n';
import { Icon } from './icons';
import type { PinResult } from '../focus';
import { MAX_FOCUS } from '../rules';
import { formatScore } from '../stats';
import { TABS } from '../tabbar';
import { BELT_COLOR, BELT_LABEL, type Belt } from '../types';

export const STATUS_CLASS: Record<Status, string> = {
  never: 'bg-never text-never-ink',
  unlocked: 'bg-unlocked text-ink',
  progress: 'bg-progress text-ink',
  solid: 'bg-solid text-ink',
  acquired: 'bg-acquired text-ink',
};
export const STATUS_TEXT: Record<Status, string> = {
  never: 'text-faint',
  unlocked: 'text-ink',
  progress: 'text-ink',
  solid: 'text-ink',
  acquired: 'text-ink',
};

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

export function ScoreCell({
  score,
  status,
  disabled,
  onClick,
  label,
  size = 'md',
  certified,
  landed,
}: {
  score: number | null;
  status: Status;
  /** Fois posé (libre + exam) : affiché à la place du score pour un couple « Débloqué ». */
  landed?: number;
  disabled?: boolean;
  onClick?: () => void;
  label?: string;
  size?: 'md' | 'lg';
  /** Filmé avec l'app : petit sceau dans le coin. */
  certified?: boolean;
}) {
  const dims = size === 'lg' ? 'h-16 min-w-16 text-xl rounded-[14px]' : 'h-13 w-13 text-[17px] rounded-[10px]';
  if (disabled) return <div aria-hidden className={cx(dims, 'hatch border border-line/60')} />;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label && certified ? `${label}, ${tr('certifié en vidéo')}` : label}
      className={cx(
        dims,
        'num relative flex items-center justify-center font-bold ring-ink/20 transition-transform active:scale-95',
        status !== 'never' && 'ring-1',
        STATUS_CLASS[status],
      )}
    >
      {status === 'unlocked' && landed ? `×${landed}` : formatScore(score)}
      {certified && <CertifiedSeal className="absolute -top-1 -right-1" />}
    </button>
  );
}

export function StatusBadge({ status }: { status: Status }) {
  return (
    <span className={cx('num inline-flex items-center rounded-[10px] px-2.5 py-1.5 text-xs font-bold uppercase', STATUS_CLASS[status])}>
      {STATUS_LABEL[status]}
    </span>
  );
}

/** Sceau « certifié en vidéo » : rond encre, coche blanche. */
export function CertifiedSeal({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <span aria-hidden className={cx('inline-flex items-center justify-center rounded-full bg-ink text-white ring-2 ring-page', className)} style={{ width: size, height: size }}>
      <Icon name="check" size={size - 6} strokeWidth={3.5} />
    </span>
  );
}

/** Badge texte « Certifié » (fiche d'un trick). */
export function CertifiedBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-[10px] bg-ink px-2.5 py-1.5 text-xs font-bold text-white uppercase">
      <Icon name="check" size={12} strokeWidth={3.5} />
      {tr('Certifié')}
    </span>
  );
}

/** Pastille de ceinture (rien si le trick n'en a pas). */
export function BeltDot({ belt, size = 12 }: { belt?: Belt; size?: number }) {
  if (!belt) return null;
  return (
    <span
      role="img"
      aria-label={tr('Médaille {name}', { name: BELT_LABEL[belt] })}
      title={tr('Médaille {name}', { name: BELT_LABEL[belt] })}
      className="inline-block shrink-0 rounded-full border-[1.5px] border-ink align-middle"
      style={{ width: size, height: size, background: BELT_COLOR[belt] }}
    />
  );
}

const LEGEND_ORDER: Status[] = [
  "never",
  "unlocked",
  "progress",
  "solid",
  "acquired",
];

/** Ce que veut dire chaque statut, en une phrase. Les seuils viennent de rules.ts. */
function statusMeaning(s: Status): string {
  switch (s) {
    case "never":
      return tr("Pas encore posé.");
    case "unlocked":
      return tr(
        "Posé en mode libre, pas encore passé en exam. La case affiche le nombre de posés.",
      );
    case "progress":
      return tr("En exam, moins de {n}/10 sur tes {w} derniers essais.", {
        n: SOLID_THRESHOLD,
        w: SCORE_WINDOW,
      });
    case "solid":
      return tr("Au moins {n}/10 sur tes {w} derniers essais.", {
        n: SOLID_THRESHOLD,
        w: SCORE_WINDOW,
      });
    case "acquired":
      return tr(
        "Solide {s} sessions de suite (au moins {m} essais par session).",
        { s: ACQUIRED_SESSIONS, m: MIN_ATTEMPTS_PER_SESSION },
      );
  }
}

const Swatch = ({ status, size = 14 }: { status: Status; size?: number }) => (
  <span
    aria-hidden
    className={cx(
      "inline-block shrink-0 rounded-[4px] ring-1 ring-ink/20",
      STATUS_CLASS[status].split(" ")[0],
    )}
    style={{ width: size, height: size }}
  />
);

/**
 * Légende de la grille : les couleurs seules, dans l'ordre de progression.
 * Le bouton ⓘ déplie la signification de chaque statut juste en dessous.
 */
export function Legend({
  className,
  trailing,
}: {
  className?: string;
  trailing?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className="-ml-1.5 flex min-h-9 items-center gap-1.5 rounded-full px-1.5 text-ink-soft active:bg-card-soft"
        >
          <span className="sr-only">{tr("Légende des couleurs")}</span>
          <span className="flex items-center gap-1" aria-hidden>
            {LEGEND_ORDER.map((s) => (
              <Swatch key={s} status={s} />
            ))}
            <CertifiedSeal size={14} className="ml-0.5 ring-0" />
          </span>
          <Icon name="info" size={18} className={cx(open && "text-ink")} />
        </button>
        {trailing}
      </div>
      {open && (
        <dl
          id={id}
          className="mt-2 grid gap-2.5 rounded-[14px] border border-line bg-card p-3.5"
        >
          {LEGEND_ORDER.map((s) => (
            <div
              key={s}
              className="grid grid-cols-[14px_1fr] items-start gap-x-2.5"
            >
              <span className="pt-[3px]">
                <Swatch status={s} />
              </span>
              <div>
                <dt className="text-sm font-bold">{STATUS_LABEL[s]}</dt>
                <dd className="text-[13px] leading-snug text-ink-soft">
                  {statusMeaning(s)}
                </dd>
              </div>
            </div>
          ))}
          <div className="grid grid-cols-[14px_1fr] items-start gap-x-2.5">
            <span className="pt-[3px]">
              <CertifiedSeal size={14} className="ring-0" />
            </span>
            <div>
              <dt className="text-sm font-bold">{tr("Filmé")}</dt>
              <dd className="text-[13px] leading-snug text-ink-soft">
                {tr("Filmé avec l’app : le trick est certifié en vidéo.")}
              </dd>
            </div>
          </div>
        </dl>
      )}
    </div>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** danger : contour rouge ; destructive : bouton plein rouge (action qui efface). */
  variant?: 'primary' | 'ghost' | 'danger' | 'destructive';
  big?: boolean;
  arrow?: boolean;
};
/** Bouton « touche de clavier » : bord bas épais qui s'enfonce au toucher. */
export function Button({ variant = 'ghost', big, arrow, className, children, ...props }: BtnProps) {
  return (
    <button
      type="button"
      {...props}
      className={cx(
        'key flex items-center gap-3 font-bold disabled:opacity-50',
        arrow ? 'justify-between text-left' : 'justify-center text-center',
        big ? 'min-h-16 px-5 text-lg' : 'min-h-[52px] px-4 text-[15px]',
        variant === 'primary' && 'border-black bg-ink text-white',
        variant === 'ghost' && 'border-line bg-card text-ink',
        variant === 'danger' && 'border-bad bg-card text-bad',
        variant === 'destructive' && 'border-ink bg-missed text-ink',
        className,
      )}
    >
      <span className="inline-flex min-w-0 items-center gap-2">{children}</span>
      {arrow && <Icon name="arrowRight" size={22} />}
    </button>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('rounded-[18px] border border-line bg-card', className)}>{children}</div>;
}

/** En-tête d'écran : titre, puis une ligne de contexte facultative en dessous (jamais d'étiquette au-dessus). */
export function TopBar({ title, meta, backTo, right }: { title: string; meta?: ReactNode; backTo?: string | true; right?: ReactNode }) {
  // Une page avec retour se quitte aussi en glissant depuis le bord gauche.
  useBackTarget(backTo && backTo !== true ? () => go(backTo) : null);
  return (
    <header className="pt-safe sticky top-0 z-20 bg-page/95 backdrop-blur">
      <div className="flex min-h-16 items-center gap-2 px-3">
        {backTo && (
          <button
            type="button"
            onClick={() => (backTo === true ? back() : go(backTo))}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] border border-line bg-card active:bg-card-soft"
            aria-label={tr('Retour')}
          >
            <Icon name="arrowLeft" size={22} />
          </button>
        )}
        <div className={cx('min-w-0 flex-1', !backTo && 'pl-1')}>
          <h1 className="truncate text-[22px] leading-tight font-extrabold tracking-tight">{title}</h1>
          {meta && <div className="mt-0.5 truncate text-sm font-semibold text-ink-soft">{meta}</div>}
        </div>
        {right}
      </div>
    </header>
  );
}

/** Action d'en-tête (à droite du titre) : même touche que le bouton retour. */
export function HeaderAction({ children, onClick, href, primary }: { children: ReactNode; onClick?: () => void; href?: string; primary?: boolean }) {
  const cls = cx(
    'inline-flex h-11 shrink-0 items-center gap-1.5 rounded-[13px] border px-3.5 text-sm font-bold',
    primary ? 'border-black bg-ink text-white active:bg-ink-soft' : 'border-line bg-card active:bg-card-soft',
  );
  return href ? <a href={href} className={cls}>{children}</a> : <button type="button" onClick={onClick} className={cls}>{children}</button>;
}

export function Section({ title, right, children, className }: { title: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('px-4 py-4', className)}>
      <div className="mb-2.5 flex items-baseline justify-between gap-3 px-1">
        <h2 className="eyebrow">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

export function LinkButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="min-h-11 px-1 text-sm font-bold underline decoration-2 underline-offset-4">
      {children}
    </button>
  );
}

const ICONS: Record<string, ReactNode> = {
  '/': <path d="M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z" />,
  '/session': (
    <>
      <path d="M3 15.5h18" />
      <circle cx="7" cy="19" r="1.6" />
      <circle cx="17" cy="19" r="1.6" />
      <circle cx="13" cy="4.5" r="1.8" />
      <path d="M12 7.5l-2.5 4 3 1.5M12 7.5l3 3 2.5-1" />
    </>
  ),
  '/belts': (
    <>
      <circle cx="12" cy="15" r="5" />
      <path d="M8.5 11.5L6 3h4l2 5 2-5h4l-2.5 8.5" />
    </>
  ),
  '/history': (
    <>
      <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4" />
      <path d="M12 8v4.5l3 2" />
    </>
  ),
  '/more': (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12h.01M12 12h.01M16 12h.01" strokeWidth={2.6} />
    </>
  ),
};

/**
 * Barre d'onglets web : capsule givrée flottante, même gabarit que la barre native Liquid Glass
 * (62 px, sélection qui glisse, rétrécit au défilement). Dans l'app iOS, la barre native la remplace.
 */
export function BottomNav({ route, live, collapsed }: { route: string; live: boolean; collapsed: boolean }) {
  const active = TABS.findIndex((t) => t.match(route));
  return (
    <nav className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center pb-[max(calc(env(safe-area-inset-bottom)-8px),10px)]">
      <div
        className={cx(
          'glass pointer-events-auto relative grid h-[62px] w-[min(100vw-40px,440px)] grid-cols-5 rounded-full p-[5px] transition-transform duration-[240ms] ease-out',
          collapsed && 'translate-y-[5.5px] scale-[0.82]',
        )}
        role="tablist"
      >
        {active >= 0 && (
          <span
            aria-hidden
            className="absolute top-[5px] bottom-[5px] left-[5px] w-[calc((100%-10px)/5)] rounded-full bg-ink/9 transition-transform duration-[260ms] ease-out"
            style={{ transform: `translateX(${active * 100}%)` }}
          />
        )}
        {TABS.map((t, i) => {
          const on = i === active;
          return (
            <a
              key={t.path}
              href={`#${t.path}`}
              role="tab"
              aria-selected={on}
              aria-label={tr(t.label)}
              className={cx('relative flex flex-col items-center justify-center gap-[3px]', on ? 'text-ink' : 'text-ink/75')}
            >
              <span className="relative">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  {ICONS[t.path]}
                </svg>
                {t.path === '/session' && live && (
                  <span className="absolute -top-0.5 -right-1 h-[9px] w-[9px] rounded-full border border-ink bg-landed" />
                )}
              </span>
              <span
                className={cx(
                  'overflow-hidden text-[11px] leading-[13px] transition-all duration-[240ms]',
                  on ? 'font-bold' : 'font-semibold',
                  collapsed ? 'h-0 opacity-0' : 'h-[13px] opacity-100',
                )}
              >
                {tr(t.label)}
              </span>
            </a>
          );
        })}
      </div>
    </nav>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-[18px] border border-dashed border-ink/40 p-4 text-ink-soft">{children}</p>;
}

/** Les 10 dernières tentatives en petits carrés. */
export function LastAttempts({ attempts, max = 10 }: { attempts: { id: string; landed: boolean }[]; max?: number }) {
  const last = attempts.slice(-max);
  return (
    <div className="flex gap-1" aria-label={tr('{a} posés sur {b}', { a: last.filter((a) => a.landed).length, b: last.length })}>
      {Array.from({ length: max }).map((_, i) => {
        const a = last[i];
        return (
          <span
            key={a?.id ?? `e${i}`}
            className={cx('h-3 flex-1 rounded-[3px]', !a ? 'border border-ink/25' : a.landed ? 'bg-landed ring-1 ring-ink/30' : 'bg-missed ring-1 ring-ink/30')}
          />
        );
      })}
    </div>
  );
}

export const fmtDate = (t: number) =>
  new Date(t).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
export const fmtTime = (t: number) => new Date(t).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
export const fmtDuration = (ms: number) => {
  const m = Math.floor(ms / 60000);
  if (m < 1) return tr('< 1 min');
  return m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}` : tr('{n} min', { n: m });
};
export const daysAgo = (t: number) => {
  const d = Math.floor((Date.now() - t) / 86400000);
  return d === 0 ? tr("aujourd'hui") : d === 1 ? tr('hier') : tr('il y a {n} j', { n: d });
};

/** Message à afficher après une tentative d'épinglage (null si tout va bien). */
export const pinMessage = (r: PinResult): string | null =>
  r.ok ? null : tr("{n} couples maximum dans « À bosser ». Retire-en un d'abord.", { n: MAX_FOCUS });

/** Commande segmentée (Violet Ink) : l'option choisie en noir, la pastille glisse d'une option à l'autre. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
  size = "md",
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
  className?: string;
  /** sm : contrôle compact (32 px, façon contrôle segmenté iOS) pour les réglages d'affichage. */
  size?: "md" | "sm";
}) {
  const i = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const sm = size === "sm";
  return (
    <div
      className={cx(
        "relative grid rounded-full bg-deep",
        sm ? "p-0.5" : "p-1",
        className,
      )}
      style={{
        gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
      }}
      role="radiogroup"
      aria-label={label}
    >
      <span
        aria-hidden
        className={cx(
          "segment-thumb absolute rounded-full bg-ink",
          sm ? "inset-y-0.5 left-0.5" : "inset-y-1 left-1",
        )}
        style={{
          width: `calc((100% - ${sm ? 4 : 8}px) / ${options.length})`,
          transform: `translateX(${i * 100}%)`,
        }}
      />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cx(
            "relative rounded-full font-bold transition-colors",
            sm ? "min-h-8 px-3 text-[13px]" : "min-h-10 px-4 text-sm",
            o.value === value ? "text-white" : "text-ink-soft",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
