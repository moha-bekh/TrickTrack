import { firstBadRow, type BackupList } from './backupRows';
import { newId, type TrickDB } from './db';
import { t } from './i18n';
import { beltUpgrade } from './seed';
import { migrateLegacySpots } from './spots';
import type { Attempt, Focus, Land, Meta, Review, Session, Spot, Trick } from './types';

export const BACKUP_FORMAT = 'tricktrack-backup';
export const BACKUP_VERSION = 5;

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: number;
  tricks: Trick[];
  sessions: Session[];
  attempts: Attempt[];
  /** Posés du mode libre (v4 ; vide pour les sauvegardes plus anciennes). */
  lands: Land[];
  /** Cartes de révision (v5 ; vide pour les sauvegardes plus anciennes). */
  reviews: Review[];
  focus: Focus[];
  meta: Meta[];
  spots: Spot[];
}

/** Toutes les données sauf les vidéos, triées pour un export stable. */
export async function exportData(db: TrickDB): Promise<Backup> {
  const [tricks, sessions, attempts, lands, reviews, focus, meta, spots] = await Promise.all([
    db.tricks.orderBy('id').toArray(),
    db.sessions.orderBy('startedAt').toArray(),
    db.attempts.orderBy('timestamp').toArray(),
    db.lands.orderBy('timestamp').toArray(),
    db.reviews.orderBy('timestamp').toArray(),
    db.focus.orderBy('addedAt').toArray(),
    db.meta.orderBy('key').toArray(),
    db.spots.orderBy('name').toArray(),
  ]);
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: Date.now(), tricks, sessions, attempts, lands, reviews, focus, meta, spots };
}

/** La liste `k` du fichier, présente et saine ligne par ligne ; sinon une erreur qui dit où. */
function checkList(data: Record<string, unknown>, k: BackupList) {
  const rows = data[k];
  if (!Array.isArray(rows)) throw new Error(t('Sauvegarde incomplète : « {k} » manquant.', { k }));
  const bad = firstBadRow(k, rows);
  if (bad !== null) throw new Error(t('Sauvegarde abîmée : « {k} », ligne {n}.', { k, n: bad }));
}

function readJson(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Lit un fichier de sauvegarde. Tout est vérifié ici : ce qui en sort peut remplacer les données de l'app. */
export function parseBackup(text: string): Backup {
  const data = readJson(text);
  if (data?.format !== BACKUP_FORMAT) throw new Error(t("Ce fichier n'est pas une sauvegarde TrickTrack."));
  if (typeof data.version !== 'number' || data.version > BACKUP_VERSION)
    throw new Error(t('Version de sauvegarde non prise en charge.'));
  // Avant les conversions, qui supposent des lignes saines.
  for (const k of ['tricks', 'sessions', 'attempts', 'focus'] as const) checkList(data, k);
  // Sauvegarde v1 (avant les ceintures) : on applique la même mise à niveau que la base.
  if (data.version < 2) {
    const { updates, additions } = beltUpgrade(data.tricks);
    const belts = new Map(updates.map((u) => [u.id, u.belt]));
    data.tricks = [...data.tricks.map((t: Trick) => (belts.has(t.id) ? { ...t, belt: belts.get(t.id) } : t)), ...additions];
    data.meta = [];
  }
  // Sauvegarde v2 ou avant (spots en texte libre) : même conversion que la base.
  if (data.version < 3) {
    const { spots, sessions } = migrateLegacySpots(data.sessions, [], newId);
    data.spots = spots;
    data.sessions = sessions;
  }
  // Sauvegarde v3 ou avant : pas de mode libre. v4 ou avant : pas de révision.
  if (data.version < 4) data.lands = [];
  if (data.version < 5) data.reviews = [];
  for (const k of ['meta', 'spots', 'lands', 'reviews'] as const) checkList(data, k);
  return data as Backup;
}

/**
 * Remplace toutes les données (hors vidéos) par celles de la sauvegarde.
 * Les vidéos existantes sont conservées.
 */
export async function importData(db: TrickDB, backup: Backup): Promise<void> {
  await db.transaction('rw', [db.tricks, db.sessions, db.attempts, db.lands, db.reviews, db.focus, db.meta, db.spots], async () => {
    await Promise.all([
      db.tricks.clear(),
      db.sessions.clear(),
      db.attempts.clear(),
      db.lands.clear(),
      db.reviews.clear(),
      db.focus.clear(),
      db.meta.clear(),
      db.spots.clear(),
    ]);
    await db.tricks.bulkAdd(backup.tricks);
    await db.sessions.bulkAdd(backup.sessions);
    await db.attempts.bulkAdd(backup.attempts);
    await db.lands.bulkAdd(backup.lands);
    await db.reviews.bulkAdd(backup.reviews);
    await db.focus.bulkAdd(backup.focus);
    await db.meta.bulkAdd(backup.meta);
    await db.spots.bulkAdd(backup.spots);
  });
}

/** Id de l'unique copie de sécurité. */
const SAFETY_ID = 'before-import';

/**
 * Remplace les données en gardant une copie de celles d'avant (une seule : la dernière).
 * Tout ou rien : si l'import échoue, ni les données ni la copie ne changent.
 */
export async function replaceData(db: TrickDB, backup: Backup): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    await db.safety.put({ id: SAFETY_ID, backup: await exportData(db) });
    await importData(db, backup);
  });
}

/** La copie des données d'avant le dernier import, ou null. */
export const readSafetyCopy = async (db: TrickDB): Promise<Backup | null> => (await db.safety.get(SAFETY_ID))?.backup ?? null;

/** Résumé affichable de cette copie, ou null. */
export async function safetySummary(db: TrickDB): Promise<{ at: number; sessions: number; attempts: number } | null> {
  const copy = await readSafetyCopy(db);
  return copy && { at: copy.exportedAt, sessions: copy.sessions.length, attempts: copy.attempts.length };
}
