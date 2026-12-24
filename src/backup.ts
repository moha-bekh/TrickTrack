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

export function parseBackup(text: string): Backup {
  const data = JSON.parse(text);
  if (data?.format !== BACKUP_FORMAT) throw new Error(t("Ce fichier n'est pas une sauvegarde TrickTrack."));
  if (typeof data.version !== 'number' || data.version > BACKUP_VERSION)
    throw new Error(t('Version de sauvegarde non prise en charge.'));
  for (const k of ['tricks', 'sessions', 'attempts', 'focus'] as const) {
    if (!Array.isArray(data[k])) throw new Error(t('Sauvegarde incomplète : « {k} » manquant.', { k }));
  }
  // Sauvegarde v1 (avant les ceintures) : on applique la même mise à niveau que la base.
  if (data.version < 2) {
    const { updates, additions } = beltUpgrade(data.tricks);
    const belts = new Map(updates.map((u) => [u.id, u.belt]));
    data.tricks = [...data.tricks.map((t: Trick) => (belts.has(t.id) ? { ...t, belt: belts.get(t.id) } : t)), ...additions];
    data.meta = [];
  }
  if (!Array.isArray(data.meta)) throw new Error(t('Sauvegarde incomplète : « {k} » manquant.', { k: 'meta' }));
  // Sauvegarde v2 ou avant (spots en texte libre) : même conversion que la base.
  if (data.version < 3) {
    const { spots, sessions } = migrateLegacySpots(data.sessions, [], newId);
    data.spots = spots;
    data.sessions = sessions;
  }
  if (!Array.isArray(data.spots)) throw new Error(t('Sauvegarde incomplète : « {k} » manquant.', { k: 'spots' }));
  // Sauvegarde v3 ou avant : pas de mode libre.
  if (data.version < 4) data.lands = [];
  if (!Array.isArray(data.lands)) throw new Error(t('Sauvegarde incomplète : « {k} » manquant.', { k: 'lands' }));
  // Sauvegarde v4 ou avant : pas de révision.
  if (data.version < 5) data.reviews = [];
  if (!Array.isArray(data.reviews)) throw new Error(t('Sauvegarde incomplète : « {k} » manquant.', { k: 'reviews' }));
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

