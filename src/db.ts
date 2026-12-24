import Dexie, { type EntityTable } from 'dexie';
import { SEED_TRICKS, beltUpgrade } from './seed';
import { migrateLegacySpots } from './spots';
import type { Backup } from './backup';
import type { Attempt, Clip, Focus, Land, Meta, Review, Session, Spot, SpotPhoto, Trick } from './types';

export const SCHEMA_V1 = {
  tricks: 'id, category, level',
  sessions: 'id, startedAt',
  attempts: 'id, sessionId, [trickId+stance], timestamp',
  clips: 'id, [trickId+stance], sessionId, createdAt',
  focus: '[trickId+stance], addedAt',
};

export interface SafetyCopy {
  id: string;
  backup: Backup;
}

export class TrickDB extends Dexie {
  tricks!: EntityTable<Trick, 'id'>;
  sessions!: EntityTable<Session, 'id'>;
  attempts!: EntityTable<Attempt, 'id'>;
  lands!: EntityTable<Land, 'id'>;
  reviews!: EntityTable<Review, 'id'>;
  clips!: EntityTable<Clip, 'id'>;
  focus!: Dexie.Table<Focus, [string, string]>;
  meta!: EntityTable<Meta, 'key'>;
  spots!: EntityTable<Spot, 'id'>;
  spotPhotos!: EntityTable<SpotPhoto, 'id'>;
  /** Copie des données d'avant le dernier import. Jamais exportée. */
  safety!: EntityTable<SafetyCopy, 'id'>;

  constructor(name = 'tricktrack') {
    super(name);
    this.version(1).stores(SCHEMA_V1);
    // v2 : ceintures. Ne touche qu'aux tricks (ajout de `belt` + nouveaux tricks).
    this.version(2)
      .stores({ meta: 'key' })
      .upgrade(async (tx) => {
        const tricks = tx.table<Trick, string>('tricks');
        const { updates, additions } = beltUpgrade(await tricks.toArray());
        for (const u of updates) await tricks.update(u.id, { belt: u.belt });
        if (additions.length) await tricks.bulkAdd(additions);
      });
    // v3 : spots perso. Le texte libre des sessions devient un spot, référencé par `spotId`.
    this.version(3)
      .stores({ sessions: 'id, startedAt, spotId', spots: 'id, name' })
      .upgrade(async (tx) => {
        const sessions = tx.table<Session, string>('sessions');
        const { spots, sessions: updated } = migrateLegacySpots(await sessions.toArray(), [], newId);
        if (spots.length) await tx.table<Spot, string>('spots').bulkAdd(spots);
        await sessions.bulkPut(updated);
      });
    // v4 : photos de spots (nouvelle table, rien à convertir).
    this.version(4).stores({ spotPhotos: 'id, spotId, createdAt' });
    // v5 : posés du mode libre (nouvelle table, rien à convertir).
    this.version(5).stores({ lands: 'id, sessionId, [trickId+stance], timestamp' });
    // v6 : cartes de révision (nouvelle table, rien à convertir).
    this.version(6).stores({ reviews: 'id, sessionId, [trickId+stance], timestamp' });
    // v7 : copie de sécurité avant import (nouvelle table, rien à convertir).
    this.version(7).stores({ safety: 'id' });
    // Données de départ, uniquement à la création de la base (déjà au format v2).
    this.on('populate', (tx) => {
      tx.table('tricks').bulkAdd(SEED_TRICKS);
    });
  }
}

/** Clés de la table `meta`. La médaille Légende garde son nom interne historique. */
export const META_KEYS = { blackBelt: 'blackBelt' } as const;
export interface BlackBelt {
  done: boolean;
  at?: number;
}

export const db = new TrickDB();

export const newId = () => crypto.randomUUID();
