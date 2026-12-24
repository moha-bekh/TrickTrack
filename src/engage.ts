/**
 * Ce qui donne envie de revenir : rappels locaux et widget iPhone. Les plans viennent de streak.ts
 * (purs, testés) ; ce module ne fait que parler au système. Rien ne part sur un serveur.
 */
import { registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { useEffect, useMemo } from 'react';
import { DEVICE_KEYS, useDevice } from './device';
import { nextFocus } from './focus';
import { useBeltProgress, useFocus, useSessions, useStats } from './hooks';
import { lang } from './i18n';
import { isNative } from './native';
import { pairKey } from './stats';
import { DEFAULT_REMINDER, DEFAULT_WEEK_GOAL, planReminders, weekStreak, widgetSnapshot, type NextTrick, type ReminderSettings } from './streak';

const WidgetBridge = registerPlugin<{ update(o: { json: string }): Promise<void> }>('WidgetBridge');

// Import direct : un plugin Capacitor ne doit jamais être renvoyé par une promesse (il répond à `then`
// comme n'importe quelle méthode, et la promesse attend alors une réponse native qui ne vient jamais).
const notifications = () => LocalNotifications;

export type ReminderPermission = 'granted' | 'denied' | 'prompt';

export async function reminderPermission(): Promise<ReminderPermission> {
  if (!isNative) return 'denied';
  const { display } = await notifications().checkPermissions();
  return display === 'granted' ? 'granted' : display === 'denied' ? 'denied' : 'prompt';
}

/** Demande l'autorisation (une seule fois côté iOS). */
export async function askReminderPermission(): Promise<boolean> {
  if (!isNative) return false;
  const { display } = await notifications().requestPermissions();
  return display === 'granted';
}

export function useReminderSettings(): [ReminderSettings, (s: ReminderSettings) => void] {
  const [stored, set] = useDevice<ReminderSettings | null>(DEVICE_KEYS.reminder, null);
  return [stored ?? DEFAULT_REMINDER, set];
}

/** Objectif de jours roulés par semaine (réglage de l'appareil). */
export function useWeekGoal(): [number, (n: number) => void] {
  const [stored, set] = useDevice<number | null>(DEVICE_KEYS.weekGoal, null);
  return [stored ?? DEFAULT_WEEK_GOAL, set];
}

/** Série en cours, pour l'accueil. */
export function useStreak() {
  const sessions = useSessions();
  const [goal] = useWeekGoal();
  return useMemo(() => (sessions ? weekStreak(sessions, new Date(), goal) : undefined), [sessions, goal]);
}

/** Garde rappels et widget à jour quand les données changent. À monter une fois (natif seulement). */
export function useEngagementSync() {
  const sessions = useSessions();
  const focus = useFocus();
  const { tricks, stats } = useStats();
  const belts = useBeltProgress();
  const [settings] = useReminderSettings();
  const [goal] = useWeekGoal();

  const next = useMemo<NextTrick | null>(() => {
    if (!tricks || !focus || !stats) return null;
    const pair = nextFocus(focus, tricks);
    const trick = pair && tricks.find((t) => t.id === pair.trickId);
    if (!pair || !trick) return null;
    return { name: trick.name, stance: pair.stance, score: stats.get(pairKey(pair.trickId, pair.stance))?.score ?? null };
  }, [tricks, focus, stats]);

  const ready = !!sessions && !!belts;
  const today = new Date().toDateString();
  const key = JSON.stringify([today, lang(), settings, goal, sessions?.length, sessions?.[0]?.startedAt, next, belts?.filter((b) => b.unlocked).length]);

  useEffect(() => {
    if (!isNative || !ready) return;
    const now = new Date();
    const medals = { unlocked: belts!.filter((b) => b.unlocked).length, total: belts!.length };
    void WidgetBridge.update({ json: JSON.stringify(widgetSnapshot(sessions!, now, next, medals, goal)) }).catch(() => undefined);

    void (async () => {
      const ln = notifications();
      const pending = await ln.getPending();
      if (pending.notifications.length) await ln.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
      if (!settings.enabled || (await reminderPermission()) !== 'granted') return;
      const plan = planReminders(settings, sessions!, now, next, goal);
      if (plan.length) await ln.schedule({ notifications: plan.map((r) => ({ id: r.id, title: r.title, body: r.body, schedule: { at: r.at } })) });
    })().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready]);
}
