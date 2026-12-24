import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { isNative } from './native';
import { t } from './i18n';
import { go } from './router';

export interface Tab {
  path: string;
  label: string;
  /** SF Symbol de la barre native. */
  symbol: string;
  match: (route: string) => boolean;
}

export const TABS: Tab[] = [
  { path: '/', label: 'Accueil', symbol: 'house', match: (r) => r === '/' || r.startsWith('/trick/') },
  { path: '/session', label: 'Session', symbol: 'figure.skateboarding', match: (r) => r.startsWith('/session') || r.startsWith('/skate') },
  { path: '/belts', label: 'Médailles', symbol: 'medal', match: (r) => r.startsWith('/belts') },
  { path: '/history', label: 'Historique', symbol: 'clock.arrow.circlepath', match: (r) => r.startsWith('/history') || r.startsWith('/s/') },
  { path: '/more', label: 'Plus', symbol: 'ellipsis.circle', match: (r) => r.startsWith('/more') || r.startsWith('/tricks') || r.startsWith('/spot') },
];

interface GlassTabBarPlugin {
  configure(o: { tabs: { key: string; label: string; symbol: string }[] }): Promise<void>;
  update(o: { active: number; live: boolean; visible: boolean; collapsed: boolean }): Promise<void>;
  addListener(event: 'select', cb: (e: { key: string }) => void): Promise<PluginListenerHandle>;
}
const GlassTabBar = registerPlugin<GlassTabBarPlugin>('GlassTabBar');

/** Barre rétrécie pendant un défilement vers le bas, rétablie en remontant ou près du haut (comme bitwise). */
export function useScrollCollapse(route: string): boolean {
  const [collapsed, setCollapsed] = useState(false);
  const last = useRef(0);
  useEffect(() => setCollapsed(false), [route]);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const on = () => {
      const y = window.scrollY;
      const dy = y - last.current;
      last.current = y;
      if (y < 24 || dy < -6) setCollapsed(false);
      else if (dy > 4) setCollapsed(true);
    };
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return collapsed;
}

/** Pilote la barre native Liquid Glass (iOS). Sans effet hors de l'app native. */
export function useNativeTabBar(route: string, live: boolean, visible: boolean, collapsed: boolean) {
  useEffect(() => {
    if (!isNative) return;
    let handle: PluginListenerHandle | undefined;
    void GlassTabBar.configure({ tabs: TABS.map((tab) => ({ key: tab.path, label: t(tab.label), symbol: tab.symbol })) });
    void GlassTabBar.addListener('select', ({ key }) => go(key)).then((h) => (handle = h));
    return () => void handle?.remove();
  }, []);
  useEffect(() => {
    if (!isNative) return;
    void GlassTabBar.update({ active: TABS.findIndex((tab) => tab.match(route)), live, visible, collapsed });
  }, [route, live, visible, collapsed]);
}

/** Cache la barre native sans passer par l'app : pour l'écran de secours, quand plus rien ne la pilote. */
export function hideNativeTabBar() {
  if (isNative) void GlassTabBar.update({ active: 0, live: false, visible: false, collapsed: false }).catch(() => undefined);
}

/* Écrans plein écran ouverts par-dessus la page (visionneuse photo…) : la barre native, dessinée
   au-dessus de la WebView, doit alors se cacher. */
let overlays = 0;
const overlayListeners = new Set<() => void>();
const setOverlays = (n: number) => {
  overlays = n;
  overlayListeners.forEach((fn) => fn());
};

/** À appeler dans un calque plein écran : cache la barre d'onglets tant qu'il est affiché. */
export function useHideTabBar() {
  useEffect(() => {
    setOverlays(overlays + 1);
    return () => setOverlays(overlays - 1);
  }, []);
}

/** Vrai quand un calque plein écran est ouvert. */
export const useTabBarOverlay = () =>
  useSyncExternalStore(
    (fn) => (overlayListeners.add(fn), () => void overlayListeners.delete(fn)),
    () => overlays > 0,
  );
