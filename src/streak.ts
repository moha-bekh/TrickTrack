/**
 * Série et rappels. Une série se compte en semaines (lundi → dimanche) : une semaine compte dès
 * qu'elle a au moins une session. Un rider ne skate pas tous les jours ; une série quotidienne
 * casserait sans cesse et découragerait. Tout est dérivé des sessions, rien n'est stocké.
 */
import { t, tn } from './i18n';
import { STANCE_SHORT, type Session } from './types';

const DAY = 86_400_000;

/** Lundi 00:00 (heure locale) de la semaine de `d`. */
export function weekStart(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
const weekKey = (ms: number) => weekStart(new Date(ms)).getTime();

export interface Streak {
  /** Semaines d'affilée avec au moins une session, jusqu'à cette semaine (ou la précédente si celle-ci est encore vide). */
  weeks: number;
  /** Une session a déjà eu lieu cette semaine. */
  safe: boolean;
  /** Sessions de cette semaine. */
  thisWeek: number;
  /** Meilleure série. */
  best: number;
}

export function weekStreak(sessions: Pick<Session, 'startedAt'>[], now: Date): Streak {
  const weeks = new Set(sessions.map((s) => weekKey(s.startedAt)));
  const current = weekStart(now).getTime();
  const thisWeek = sessions.filter((s) => weekKey(s.startedAt) === current).length;
  const safe = thisWeek > 0;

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
  return { weeks: count, safe, thisWeek, best: Math.max(best, count) };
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
): PlannedReminder[] {
  if (!settings.enabled || settings.days.length === 0) return [];
  const streak = weekStreak(sessions, now);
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
      body = lastDayOfWeek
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
}
export interface WidgetSnapshot extends WidgetStreak {
  thisWeek: number;
  streakTitle: string;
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

function streakView(sessions: Pick<Session, 'startedAt'>[], at: Date): WidgetStreak & { thisWeek: number } {
  const s = weekStreak(sessions, at);
  return {
    streakWeeks: s.weeks,
    safe: s.safe,
    thisWeek: s.thisWeek,
    streakLabel: tn(s.weeks, 'semaine', 'semaines'),
    statusLabel: s.safe
      ? tn(s.thisWeek, '{n} session cette semaine', '{n} sessions cette semaine')
      : s.weeks > 0
        ? t('À valider cette semaine')
        : t('Lance ta série'),
  };
}

export function widgetSnapshot(
  sessions: Pick<Session, 'startedAt'>[],
  now: Date,
  next: NextTrick | null,
  medals: { unlocked: number; total: number },
): WidgetSnapshot {
  const current = streakView(sessions, now);
  const weekEnd = weekStart(now);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const { thisWeek: _, ...rollover } = streakView(sessions, weekEnd);
  return {
    ...current,
    streakTitle: t('Série'),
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
