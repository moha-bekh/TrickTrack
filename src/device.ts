/**
 * Device store : tout l'état propre à cet appareil (hors base de données) passe par ici.
 * Une seule liste de clés, une seule façon de lire/écrire, et des abonnements pour que
 * l'interface suive les changements (useSyncExternalStore).
 *
 * Deux adapters : localStorage dans l'app, mémoire dans les tests.
 */
import { useCallback, useSyncExternalStore } from 'react';

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Toutes les clés de l'appareil. Ajouter une préférence = ajouter une ligne ici. */
export const DEVICE_KEYS = {
  /** État de la session en direct (couple en cours, échauffement), lié à l'id de session. */
  live: 'tt.live',
  /** Regroupement de la grille sur l'accueil. */
  grouping: 'tt.grouping',
  /** Vue des tricks sur l'accueil : liste filtrée ou grille. */
  homeView: 'tt.homeView',
  /** Filtre de statut de la liste de l'accueil. */
  shelfFilter: 'tt.shelfFilter',
  /** Date du dernier export JSON. */
  lastExport: 'tt.lastExport',
  /** Thème de couleur choisi. */
  theme: 'tt.theme',
  /** Révision : essais par trick, tricks par révision, source du paquet, sélection perso. */
  reviewTries: 'tt.reviewTries',
  reviewSize: 'tt.reviewSize',
  reviewSource: 'tt.reviewSource',
  reviewPicks: 'tt.reviewPicks',
  /** Langue choisie. */
  lang: 'tt.lang',
  /** Objectif de jours roulés par semaine pour la série (1 à 7). */
  weekGoal: 'tt.weekGoal',
  /** Rappels de session (jours, heure, activés). */
  reminder: 'tt.reminder',
  /** Pied avant du rider : regular (gauche) ou goofy (droit). */
  foot: 'tt.foot',
  /** Modèle de chaussures de l'animation (phase de test). */
} as const;
export type DeviceKey = (typeof DEVICE_KEYS)[keyof typeof DEVICE_KEYS];

/** Anciennes clés (avant le device store) : effacées au démarrage. */
const LEGACY_KEYS = ['tt.currentPair', 'tt.warmup'];

export interface DeviceStore {
  read<T>(key: DeviceKey, fallback: T): T;
  /** `null` efface la clé. */
  write(key: DeviceKey, value: unknown): void;
  subscribe(key: DeviceKey, listener: () => void): () => void;
}

export function createDeviceStore(storage: KeyValueStorage): DeviceStore {
  const listeners = new Map<string, Set<() => void>>();
  // Lectures mises en cache par chaîne brute : useSyncExternalStore exige une valeur stable.
  const cache = new Map<string, { raw: string | null; value: unknown }>();
  for (const k of LEGACY_KEYS) storage.removeItem(k);

  return {
    read<T>(key: DeviceKey, fallback: T): T {
      const raw = storage.getItem(key);
      if (raw === null) return fallback;
      const hit = cache.get(key);
      if (hit && hit.raw === raw) return hit.value as T;
      let value: unknown = fallback;
      try {
        value = JSON.parse(raw);
      } catch {
        value = raw; // anciennes valeurs brutes (« category », « en »…)
      }
      cache.set(key, { raw, value });
      return value as T;
    },
    write(key, value) {
      if (value === null || value === undefined) storage.removeItem(key);
      else storage.setItem(key, JSON.stringify(value));
      listeners.get(key)?.forEach((f) => f());
    },
    subscribe(key, listener) {
      const set = listeners.get(key) ?? new Set();
      set.add(listener);
      listeners.set(key, set);
      return () => void set.delete(listener);
    },
  };
}

/** Adapter mémoire (tests). */
export function memoryStorage(): KeyValueStorage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  };
}

function browserStorage(): KeyValueStorage {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    /* accès refusé */
  }
  return memoryStorage();
}

export const device = createDeviceStore(browserStorage());

/** Valeur réactive d'une clé de l'appareil. */
export function useDevice<T>(key: DeviceKey, fallback: T, store: DeviceStore = device): [T, (v: T | null) => void] {
  const value = useSyncExternalStore(
    useCallback((f) => store.subscribe(key, f), [store, key]),
    () => store.read(key, fallback),
  );
  const set = useCallback((v: T | null) => store.write(key, v), [store, key]);
  return [value, set];
}
