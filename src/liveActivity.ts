/**
 * Pont vers l'activité en direct iOS (écran verrouillé + Dynamic Island, boutons Posé / Raté) :
 * plugin natif LiveSession (ios/App/App/LiveSessionPlugin.swift). Sans effet hors de l'app native.
 *
 * Deux sens :
 * - app → activité : startActivity / updateActivity / endActivity, ou useLiveActivity qui suit la vue de session ;
 * - activité → app : les taps attendent dans une file de l'App Group. consumeTaps les lit, les fait enregistrer
 *   (record), puis les acquitte : un plantage entre les deux rejoue les mêmes taps, que applyTaps transforme
 *   en mêmes tentatives (ids « tap-<id> »), donc rien n'est perdu ni compté deux fois.
 *
 * Ne jamais renvoyer le proxy du plugin depuis une promesse ou une fonction async (Capacitor le prend pour un thenable).
 */
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { useEffect, useRef } from 'react';
import { t } from './i18n';
import { activityState, type LiveActivityState, type LiveTap } from './liveTaps';
import { isNative } from './native';
import type { LiveView } from './session';

export { applyTaps, activityState, tapAttemptId, type LiveActivityState, type LiveTap } from './liveTaps';

interface LiveSessionPlugin {
  isSupported(): Promise<{ supported: boolean; enabled: boolean }>;
  start(o: { sessionId: string; state: LiveActivityState }): Promise<{ started: boolean }>;
  update(o: { state: LiveActivityState }): Promise<void>;
  end(): Promise<void>;
  drainTaps(): Promise<{ taps: LiveTap[] }>;
  peekTaps(): Promise<{ taps: LiveTap[] }>;
  ackTaps(o: { ids: string[] }): Promise<void>;
  addListener(event: 'tapsAvailable', cb: (e: { count: number }) => void): Promise<PluginListenerHandle>;
}
const LiveSession = registerPlugin<LiveSessionPlugin>('LiveSession');

/** Appels natifs à la file : un update ne double jamais le start qui le précède. */
let chain: Promise<unknown> = Promise.resolve();
function serial<T>(f: () => Promise<T>, fallback: T): Promise<T> {
  const run = chain.then(f).catch(() => fallback);
  chain = run;
  return run;
}

export async function liveActivitySupport(): Promise<{ supported: boolean; enabled: boolean }> {
  if (!isNative) return { supported: false, enabled: false };
  try {
    const r = await LiveSession.isSupported();
    return { supported: r.supported, enabled: r.enabled };
  } catch {
    return { supported: false, enabled: false };
  }
}

/** Démarre (ou reprend) l'activité de la session. false si iOS la refuse (réglage coupé, iOS < 16.2). */
export function startActivity(sessionId: string, state: LiveActivityState): Promise<boolean> {
  if (!isNative) return Promise.resolve(false);
  return serial(async () => (await LiveSession.start({ sessionId, state })).started, false);
}

export function updateActivity(state: LiveActivityState): Promise<void> {
  if (!isNative) return Promise.resolve();
  return serial(() => LiveSession.update({ state }), undefined);
}

export function endActivity(): Promise<void> {
  if (!isNative) return Promise.resolve();
  return serial(() => LiveSession.end(), undefined);
}

/** Lit et vide la file d'un coup. Préférer consumeTaps, qui ne perd rien si l'enregistrement échoue. */
export async function drainTaps(): Promise<LiveTap[]> {
  if (!isNative) return [];
  try {
    const r = await LiveSession.drainTaps();
    return r.taps ?? [];
  } catch {
    return [];
  }
}

/**
 * Lit la file, fait enregistrer les taps par `record`, puis les acquitte. Si `record` échoue,
 * les taps restent dans la file pour la prochaine fois. Renvoie le nombre de taps traités.
 */
export async function consumeTaps(record: (taps: LiveTap[]) => Promise<unknown>): Promise<number> {
  if (!isNative) return 0;
  let taps: LiveTap[];
  try {
    taps = (await LiveSession.peekTaps()).taps ?? [];
  } catch {
    return 0;
  }
  if (taps.length === 0) return 0;
  await record(taps);
  await LiveSession.ackTaps({ ids: taps.map((tap) => tap.id) });
  return taps.length;
}

/** Appelé quand des taps attendent (retour au premier plan, ou bouton touché pendant que l'app vit). */
export function onTapsAvailable(cb: () => void): () => void {
  if (!isNative) return () => {};
  let handle: PluginListenerHandle | undefined;
  let gone = false;
  void LiveSession.addListener('tapsAvailable', () => cb()).then((h) => {
    if (gone) void h.remove();
    else handle = h;
  });
  return () => {
    gone = true;
    void handle?.remove();
  };
}

/**
 * Suit la vue de session : démarre l'activité à l'ouverture d'une session, la met à jour quand l'état affiché
 * change, la termine sans session. Les doublons sont filtrés (rien n'est envoyé si l'état n'a pas bougé).
 */
export function createActivitySync(noTrick: () => string = () => t('Choisis un trick')) {
  let sessionId: string | null | undefined; // undefined : rien envoyé encore
  let last = '';
  return (view: LiveView | null) => {
    if (!view) {
      if (sessionId !== null) void endActivity(); // aussi au lancement : nettoie une activité orpheline
      sessionId = null;
      last = '';
      return;
    }
    const state = activityState(view, noTrick());
    const key = JSON.stringify(state);
    if (view.session.id !== sessionId) {
      sessionId = view.session.id;
      last = key;
      void startActivity(view.session.id, state);
    } else if (key !== last) {
      last = key;
      void updateActivity(state);
    }
  };
}

/**
 * À monter une fois, toujours (dans App) : `useLiveActivity(useLiveSession(), live.recordTaps)`.
 * - `view` : undefined pendant le chargement (rien n'est fait), null sans session active.
 * - `record` : enregistre les taps (session.ts, via applyTaps). Appelé au lancement et à chaque 'tapsAvailable'.
 */
export function useLiveActivity(view: LiveView | null | undefined, record: (taps: LiveTap[]) => Promise<unknown>) {
  const sync = useRef<ReturnType<typeof createActivitySync> | null>(null);
  useEffect(() => {
    if (!isNative || view === undefined) return;
    sync.current ??= createActivitySync();
    sync.current(view);
  }, [view]);

  const recordRef = useRef(record);
  recordRef.current = record;
  useEffect(() => {
    if (!isNative) return;
    let running = false;
    let again = false;
    const run = async () => {
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        do {
          again = false;
          await consumeTaps((taps) => recordRef.current(taps));
        } while (again);
      } catch {
        // Taps conservés dans la file : nouvel essai au prochain retour au premier plan.
      } finally {
        running = false;
      }
    };
    void run();
    return onTapsAvailable(() => void run());
  }, []);
}
