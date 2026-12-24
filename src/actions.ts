/**
 * Écritures hors session en direct (répertoire, focus, clips, médaille Légende, sauvegarde).
 * Reçoit la base et la session en direct : testable sur une base vierge, comme backup.ts.
 * Le cycle de vie des sessions est dans session.ts.
 */
import { exportData, parseBackup, readSafetyCopy, replaceData, safetySummary, type Backup } from './backup';
import { db as appDb, META_KEYS, newId, type BlackBelt, type TrickDB } from './db';
import { setFocusOrder, pruneFocus, togglePin, type PinResult } from './focus';
import { live as appLive, type LiveSession } from './session';
import { cleanSpotName, spotKey } from './spots';
import type { Clip, Pair, Spot, SpotKind, Stance, Trick } from './types';

export function createActions(db: TrickDB, live: LiveSession) {
  return {
    deleteAttempt: (id: string) => db.attempts.delete(id),

    async updateSession(id: string, changes: { spotId?: string | null; note?: string }) {
      await db.sessions.update(id, { spotId: changes.spotId ?? undefined, note: changes.note?.trim() || undefined });
    },

    deleteSession: (id: string) => live.remove(id),

    togglePin: (pair: Pair): Promise<PinResult> => togglePin(db, pair),

    /** Crée ou remplace un trick ; le focus suit les positions retirées. */
    async saveTrick(trick: Omit<Trick, 'id'> & { id?: string }): Promise<string> {
      const id = trick.id ?? newId();
      const saved: Trick = { ...trick, id };
      await db.tricks.put(saved);
      await pruneFocus(db, saved);
      return id;
    },

    async setArchived(id: string, archived: boolean) {
      await db.tricks.update(id, { archived });
      const trick = await db.tricks.get(id);
      if (trick) await pruneFocus(db, trick);
    },

    /** Ajoute un clip ; `camera` (filmé avec l'app) certifie le couple, `library` (galerie) non. */
    async addClip(trickId: string, stance: Stance, blob: Blob, source: 'camera' | 'library', sessionId?: string) {
      const clip: Clip = { id: newId(), trickId, stance, blob, sessionId, source, createdAt: Date.now() };
      await db.clips.add(clip);
    },

    deleteClip: (id: string) => db.clips.delete(id),

    setFocusOrder: (order: Pair[]) => setFocusOrder(db, order),

    async setBlackBelt(done: boolean) {
      const value: BlackBelt = done ? { done: true, at: Date.now() } : { done: false };
      await db.meta.put({ key: META_KEYS.blackBelt, value });
    },

    /** Ajoute un spot, ou renvoie celui qui porte déjà ce nom (casse et accents ignorés). */
    async addSpot(name: string, kind?: SpotKind): Promise<string> {
      const clean = cleanSpotName(name);
      const same = (await db.spots.toArray()).find((s) => spotKey(s.name) === spotKey(clean));
      if (same) return same.id;
      const id = newId();
      await db.spots.add({ id, name: clean, kind, createdAt: Date.now() });
      return id;
    },

    async updateSpot(id: string, changes: { name?: string; kind?: SpotKind | null; note?: string; address?: string }) {
      const patch: Partial<Spot> = {};
      if (changes.name !== undefined && cleanSpotName(changes.name)) patch.name = cleanSpotName(changes.name);
      if (changes.kind !== undefined) patch.kind = changes.kind ?? undefined;
      if (changes.note !== undefined) patch.note = changes.note.trim() || undefined;
      if (changes.address !== undefined) patch.address = changes.address.replace(/\s+/g, ' ').trim() || undefined;
      await db.spots.update(id, patch);
    },

    /** Supprime un spot ; ses sessions restent, sans spot. */
    async deleteSpot(id: string) {
      await db.transaction('rw', db.spots, db.sessions, db.spotPhotos, async () => {
        await db.sessions.where('spotId').equals(id).modify((s) => {
          delete s.spotId;
        });
        await db.spotPhotos.where('spotId').equals(id).delete();
        await db.spots.delete(id);
      });
    },

    /** Ajoute des photos déjà réduites (voir resizePhoto). Renvoie le nombre ajouté. */
    async addSpotPhotos(spotId: string, photos: { blob: Blob; width: number; height: number }[]): Promise<number> {
      const now = Date.now();
      await db.spotPhotos.bulkAdd(photos.map((p, i) => ({ id: newId(), spotId, ...p, createdAt: now + i })));
      return photos.length;
    },

    deleteSpotPhoto: (id: string) => db.spotPhotos.delete(id),

    exportBackup: (): Promise<Backup> => exportData(db),

    /** Remplace toutes les données par la sauvegarde (copie de sécurité d'abord) ; l'état de session en direct est oublié. */
    async importBackup(backup: Backup) {
      await replaceData(db, backup);
      live.reset();
    },

    /** Résumé de la copie faite avant le dernier import, ou null s'il n'y en a pas. */
    safetyCopy: () => safetySummary(db),

    /** Remet les données d'avant le dernier import ; celles d'aujourd'hui deviennent la copie. false s'il n'y a rien à remettre. */
    async restoreSafetyCopy(): Promise<boolean> {
      const copy = await readSafetyCopy(db);
      if (!copy) return false;
      // Relue comme un fichier : une copie faite par une version plus ancienne est convertie, une copie abîmée refusée.
      await replaceData(db, parseBackup(JSON.stringify(copy)));
      live.reset();
      return true;
    },
  };
}

export type Actions = ReturnType<typeof createActions>;

/** Instance de l'app. */
export const actions = createActions(appDb, appLive);
