/**
 * Contrôle des lignes d'une sauvegarde avant qu'elles ne remplacent les données de l'app.
 * Seuls les champs dont l'app a besoin pour s'afficher sont vérifiés : un champ inconnu passe, et une référence
 * vers une ligne absente aussi (supprimer une session laisse par exemple ses cartes de révision).
 */
import { BELTS, CATEGORIES, SPOT_KINDS, STANCES } from './types';

type Check = (v: unknown) => boolean;

const text: Check = (v) => typeof v === 'string';
const num: Check = (v) => typeof v === 'number' && Number.isFinite(v);
const bool: Check = (v) => typeof v === 'boolean';
const oneOf = (options: readonly unknown[]): Check => (v) => options.includes(v);
const optional = (check: Check): Check => (v) => v === undefined || v === null || check(v);
const stance = oneOf(STANCES);

const pair = { trickId: text, stance };
const event = { id: text, sessionId: text, ...pair, timestamp: num };

const ROWS = {
  tricks: {
    id: text,
    name: text,
    category: oneOf(CATEGORIES),
    level: oneOf([1, 2, 3, 4]),
    stances: (v: unknown) => Array.isArray(v) && v.length > 0 && v.every(stance),
    custom: bool,
    archived: bool,
    belt: optional(oneOf(BELTS)),
  },
  sessions: { id: text, startedAt: num, endedAt: optional(num), spotId: optional(text), spot: optional(text), note: optional(text) },
  attempts: { ...event, landed: bool },
  lands: event,
  reviews: { ...event, landed: bool, tries: num },
  focus: { ...pair, addedAt: num },
  meta: { key: text },
  spots: { id: text, name: text, kind: optional(oneOf(SPOT_KINDS)), note: optional(text), address: optional(text), createdAt: num },
} satisfies Record<string, Record<string, Check>>;

export type BackupList = keyof typeof ROWS;

const rowKey = (list: BackupList, r: Record<string, unknown>) =>
  list === 'focus' ? JSON.stringify([r.trickId, r.stance]) : list === 'meta' ? r.key : r.id;

/** Numéro (à partir de 1) de la première ligne abîmée ou en double, ou null si toutes sont saines. */
export function firstBadRow(list: BackupList, rows: unknown[]): number | null {
  const seen = new Set<unknown>();
  for (const [i, row] of rows.entries()) {
    if (typeof row !== 'object' || row === null) return i + 1;
    const r = row as Record<string, unknown>;
    if (!Object.entries(ROWS[list]).every(([field, check]) => check(r[field]))) return i + 1;
    const key = rowKey(list, r);
    if (seen.has(key)) return i + 1;
    seen.add(key);
  }
  return null;
}
