/**
 * Série et rappels. Une série se compte en semaines (lundi → dimanche) : une semaine compte quand
 * le rider a roulé au moins `goal` jours distincts (son objectif, 1 par défaut : chacun son rythme). Un rider ne skate pas tous les jours ; une série quotidienne
 * casserait sans cesse et découragerait. Tout est dérivé des sessions, rien n'est stocké.
 */
import { locale, t, tn } from './i18n';
import { STANCE_SHORT, type Session } from './types';

const DAY = 86_400_000;

/** Lundi 00:00 (heure locale) de la semaine de `d`. */
export function weekStart(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
const weekKey = (ms: number) => weekStart(new Date(ms)).getTime();

/** Objectif de jours roulés par semaine, par défaut. */
export const DEFAULT_WEEK_GOAL = 1;

export interface Streak {
  /** Semaines d'affilée à l'objectif, jusqu'à cette semaine (ou la précédente si celle-ci ne l'a pas encore atteint). */
  weeks: number;
  /** L'objectif de la semaine est atteint. */
  safe: boolean;
  /** Objectif de jours par semaine. */
  goal: number;
  /** Jours qu'il reste à rouler cette semaine pour l'atteindre (0 si atteint). */
  remaining: number;
  /** Sessions de cette semaine. */
  thisWeek: number;
  /** Meilleure série. */
  best: number;
  /** Jours roulés cette semaine, lundi → dimanche (au moins une session ce jour-là). */
  days: boolean[];
  /** Nombre de jours roulés cette semaine (sur 7). */
  daysThisWeek: number;
  /** Aujourd'hui dans `days` (0 = lundi). */
  today: number;
}

/** Initiales des jours, lundi → dimanche, dans la langue de l'app (« L M M J V S D »). */
export function dayLetters(): string[] {
  // Le 1er janvier 2024 est un lundi.
  return Array.from({ length: 7 }, (_, i) =>
    new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: 'narrow' }).toLocaleUpperCase(locale()),
  );
}

const dayKey = (ms: number) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

export function weekStreak(sessions: Pick<Session, 'startedAt'>[], now: Date, goal: number = DEFAULT_WEEK_GOAL): Streak {
  goal = Math.min(7, Math.max(1, Math.round(goal)));
  // Jours distincts roulés par semaine ; une semaine compte quand elle atteint l'objectif.
  const daysByWeek = new Map<number, Set<number>>();
  for (const s of sessions) {
    const w = weekKey(s.startedAt);
    const set = daysByWeek.get(w) ?? new Set<number>();
    set.add(dayKey(s.startedAt));
    daysByWeek.set(w, set);
  }
  const weeks = new Set([...daysByWeek].filter(([, d]) => d.size >= goal).map(([w]) => w));
  const current = weekStart(now).getTime();
  const thisWeek = sessions.filter((s) => weekKey(s.startedAt) === current).length;
  const safe = weeks.has(current);

  const prev = (w: number) => weekStart(new Date(w - 3 * DAY)).getTime();
  let cursor = safe ? current : prev(current);
  let count = 0;
  while (weeks.has(cursor)) {
    count++;
    cursor = prev(cursor);
  }

  let best = 0;
  let run = 0;
  let last: number | null = null;
  for (const w of [...weeks].sort((a, b) => a - b)) {
    run = last !== null && prev(w) === last ? run + 1 : 1;
    best = Math.max(best, run);
    last = w;
  }
  const days = Array.from({ length: 7 }, () => false);
  for (const s of sessions) {
    if (weekKey(s.startedAt) !== current) continue;
    days[(new Date(s.startedAt).getDay() + 6) % 7] = true;
  }
  const daysThisWeek = days.filter(Boolean).length;
  return {
    weeks: count,
    safe,
    goal,
    remaining: Math.max(0, goal - daysThisWeek),
    thisWeek,
    best: Math.max(best, count),
    days,
    daysThisWeek,
    today: (now.getDay() + 6) % 7,
  };
}

// ── Rappels ─────────────────────────────────────────────────────────────

export interface ReminderSettings {
  enabled: boolean;
  /** Jours de rappel, 0 = dimanche … 6 = samedi (comme Date.getDay). */
  days: number[];
  hour: number;
  minute: number;
}
export const DEFAULT_REMINDER: ReminderSettings = { enabled: false, days: [3, 6], hour: 17, minute: 30 };

/** Prochain trick à bosser, pour personnaliser le message. */
export interface NextTrick {
  name: string;
  stance: keyof typeof STANCE_SHORT;
  score: number | null;
}

export interface PlannedReminder {
  id: number;
  at: Date;
  title: string;
  body: string;
}

export const REMINDER_HORIZON_DAYS = 14;

/**
 * Rappels ponctuels sur les 14 prochains jours, aux jours et heure choisis. Le message change selon
 * la série : à protéger (semaine encore vide), à lancer, ou le prochain trick. Un jour où une session
 * a déjà eu lieu reste silencieux.
 */
export function planReminders(
  settings: ReminderSettings,
  sessions: Pick<Session, 'startedAt'>[],
  now: Date,
  next: NextTrick | null,
  goal: number = DEFAULT_WEEK_GOAL,
): PlannedReminder[] {
  if (!settings.enabled || settings.days.length === 0) return [];
  const streak = weekStreak(sessions, now, goal);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const skatedToday = sessions.some((s) => s.startedAt >= today);
  const plan: PlannedReminder[] = [];

  for (let offset = 0; offset < REMINDER_HORIZON_DAYS; offset++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, settings.hour, settings.minute);
    if (!settings.days.includes(at.getDay())) continue;
    if (offset === 0 && (at <= now || skatedToday)) continue;

    const sameWeek = weekStart(at).getTime() === weekStart(now).getTime();
    // Cette semaine déjà « validée » ? Pas besoin de parler de la série, on parle du trick.
    const weekSafe = sameWeek && streak.safe;
    // Série en cours (cette semaine ou la précédente) : elle est en jeu cette semaine-là.
    const atStake = sameWeek ? streak.weeks : streak.safe ? streak.weeks : 0;
    const lastDayOfWeek = at.getDay() === 0 || !settings.days.some((d) => d !== 0 && d > at.getDay());

    let title: string;
    let body: string;
    if (!weekSafe && atStake > 0) {
      title = tn(atStake, 'Garde ta série de {n} semaine', 'Garde ta série de {n} semaines');
      // Jours qu'il reste à rouler cette semaine-là (toute la semaine pour une semaine à venir).
      const left = sameWeek ? streak.remaining : streak.goal;
      body =
        left > 1
          ? tn(left, 'Encore {n} jour cette semaine et la série continue.', 'Encore {n} jours cette semaine et la série continue.')
          : lastDayOfWeek
            ? t('Dernière chance cette semaine : une session suffit.')
            : t('Une session cette semaine et la série continue.');
    } else if (next) {
      title = t('{trick} t’attend', { trick: `${next.name} ${STANCE_SHORT[next.stance]}` });
      body =
        next.score === null
          ? t('Jamais tenté : c’est le moment d’essayer.')
          : t('{score}/10 sur les 10 derniers essais. Va chercher le prochain.', { score: Math.round(next.score) });
    } else {
      title = t('Session aujourd’hui ?');
      body = weekSafe
        ? t('Cette semaine compte déjà. Une session de plus fait monter tes scores.')
        : t('Une session cette semaine lance ta série.');
    }
    plan.push({ id: 7100 + offset, at, title, body });
  }
  return plan;
}

// ── Widget ──────────────────────────────────────────────────────────────

/** Ce que le widget affiche (écrit dans l'App Group, lu par l'extension). Textes déjà traduits. */
export interface WidgetStreak {
  streakWeeks: number;
  streakLabel: string;
  statusLabel: string;
  safe: boolean;
  /** Jours roulés de la semaine, lundi → dimanche. */
  weekDays: boolean[];
  /** « 3/7 ». */
  daysLabel: string;
}
export interface WidgetSnapshot extends WidgetStreak {
  thisWeek: number;
  streakTitle: string;
  /** Initiales des jours, lundi → dimanche. */
  dayLetters: string[];
  nextTitle: string;
  nextName: string | null;
  nextScore: string;
  medals: number;
  medalsTotal: number;
  medalsLabel: string;
  /** Lundi suivant : le widget bascule alors sur `rollover` sans attendre l'app. */
  weekEndsAt: number;
  rollover: WidgetStreak;
  updatedAt: number;
}

/** Phrase d'état de la série : semaine validée, à valider, ou à lancer. */
export function streakStatus(s: Pick<Streak, 'safe' | 'weeks' | 'goal' | 'remaining'>): string {
  if (s.safe) return t('Semaine validée');
  if (s.goal > 1 && s.remaining < s.goal) return tn(s.remaining, 'Encore {n} jour cette semaine', 'Encore {n} jours cette semaine');
  return s.weeks > 0 ? t('À valider cette semaine') : t('Lance ta série');
}

function streakView(sessions: Pick<Session, 'startedAt'>[], at: Date, goal: number): WidgetStreak & { thisWeek: number } {
  const s = weekStreak(sessions, at, goal);
  return {
    streakWeeks: s.weeks,
    safe: s.safe,
    thisWeek: s.thisWeek,
    streakLabel: tn(s.weeks, 'semaine', 'semaines'),
    statusLabel: streakStatus(s),
    weekDays: s.days,
    // Toujours sur 7 ; l'objectif se lit à la couleur (rouge tant qu'il n'est pas atteint) et au texte d'état.
    daysLabel: `${s.daysThisWeek}/7`,
  };
}

export function widgetSnapshot(
  sessions: Pick<Session, 'startedAt'>[],
  now: Date,
  next: NextTrick | null,
  medals: { unlocked: number; total: number },
  goal: number = DEFAULT_WEEK_GOAL,
): WidgetSnapshot {
  const current = streakView(sessions, now, goal);
  const weekEnd = weekStart(now);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const { thisWeek: _, ...rollover } = streakView(sessions, weekEnd, goal);
  return {
    ...current,
    streakTitle: t('Série'),
    dayLetters: dayLetters(),
    nextTitle: t('À bosser'),
    nextName: next ? `${next.name} ${STANCE_SHORT[next.stance]}` : null,
    nextScore: next ? (next.score === null ? '–' : `${Math.round(next.score)}/10`) : '',
    medals: medals.unlocked,
    medalsTotal: medals.total,
    medalsLabel: t('Médailles'),
    weekEndsAt: weekEnd.getTime(),
    rollover,
    updatedAt: now.getTime(),
  };
}
