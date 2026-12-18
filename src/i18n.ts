/**
 * Langue de l'interface (fr / en). Le texte français sert de clé : t('Démarrer une session').
 * Une traduction manquante retombe sur le français ; un test vérifie qu'il n'en manque aucune.
 * Changer de langue remonte toute l'app (voir App.tsx), d'où un état global simple.
 */
import { DEVICE_KEYS, device } from './device';
import { EN } from './i18n.en';

export type Lang = 'fr' | 'en';
export const LANGS: Lang[] = ['fr', 'en'];

function detect(): Lang {
  const saved = device.read<string | null>(DEVICE_KEYS.lang, null);
  if (saved === 'fr' || saved === 'en') return saved;
  const nav = typeof navigator !== 'undefined' ? navigator.language : 'fr';
  return nav?.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

let current: Lang = detect();
if (typeof document !== 'undefined') document.documentElement.lang = current;
const listeners = new Set<() => void>();

export const lang = () => current;
export const locale = () => (current === 'fr' ? 'fr-FR' : 'en-GB');

export function setLang(l: Lang) {
  if (l === current) return;
  current = l;
  device.write(DEVICE_KEYS.lang, l);
  if (typeof document !== 'undefined') document.documentElement.lang = l;
  listeners.forEach((f) => f());
}
export function onLangChange(f: () => void) {
  listeners.add(f);
  return () => void listeners.delete(f);
}

/** Traduit un texte français ; {n}, {name}… sont remplacés par vars. */
export function t(fr: string, vars?: Record<string, string | number>): string {
  let s = current === 'en' ? (EN[fr] ?? fr) : fr;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/** Pluriel simple : t(n > 1 ? many : one). */
export const tn = (n: number, one: string, many: string, vars: Record<string, string | number> = {}) =>
  t((current === 'en' ? n !== 1 : n > 1) ? many : one, { n, ...vars });

/** Table de libellés traduite à la lecture : LABELS.regular → t('Regular'). */
export function labels<K extends string>(fr: Record<K, string>): Record<K, string> {
  return new Proxy(fr, { get: (target, key) => (typeof key === 'string' && key in target ? t(target[key as K]) : undefined) });
}
