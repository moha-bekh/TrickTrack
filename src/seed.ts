import type { Belt, Stance, Trick } from './types';

const ALL: Stance[] = ['regular', 'fakie', 'nollie', 'switch'];
const RF: Stance[] = ['regular', 'fakie'];
const R: Stance[] = ['regular'];
const t = (
  id: string,
  name: string,
  category: Trick['category'],
  level: Trick['level'],
  stances: Stance[] = ALL,
  belt?: Belt,
): Trick => ({ id, name, category, level, stances, custom: false, archived: false, ...(belt ? { belt } : {}) });

/** Répertoire d'origine (v1). */
export const SEED_TRICKS_V1: Trick[] = [
  t('ollie', 'Ollie', 'flat', 1),
  t('fs-180', 'FS 180', 'flat', 2),
  t('bs-180', 'BS 180', 'flat', 2),
  t('pop-shove-it', 'Pop shove-it', 'flat', 2),
  t('fs-shove-it', 'FS shove-it', 'flat', 2),
  t('360-shove-it', '360 shove-it', 'flat', 3),
  t('kickflip', 'Kickflip', 'flat', 3),
  t('heelflip', 'Heelflip', 'flat', 3),
  t('varial-flip', 'Varial flip', 'flat', 4),
  t('manual', 'Manual', 'manual', 1),
  t('nose-manual', 'Nose manual', 'manual', 2),
  t('50-50-grind', '50-50 grind', 'curb', 2),
  t('boardslide', 'Boardslide', 'curb', 3),
  t('drop-in', 'Drop in', 'rampe', 1, R),
  t('kickturn', 'Kickturn', 'rampe', 1, RF),
  t('50-50-stall', '50-50 stall', 'rampe', 2, R),
  t('rock-and-roll', 'Rock & roll', 'rampe', 2, R),
  t('rock-to-fakie', 'Rock to fakie', 'rampe', 2, R),
  t('axle-stall', 'Axle stall', 'rampe', 3, R),
];

/** Ceintures des tricks existants, par nom. */
export const BELT_BY_NAME: Record<string, Belt> = {
  Ollie: 'orange',
  'FS 180': 'orange',
  'BS 180': 'orange',
  'Pop shove-it': 'orange',
  'FS shove-it': 'orange',
  Kickflip: 'orange',
  Heelflip: 'orange',
  'Varial flip': 'verte',
};

/** Tricks ajoutés avec les ceintures (v2). */
export const BELT_NEW_TRICKS: Trick[] = [
  t('kickturn-backside', 'Kickturn backside', 'flat', 1, RF, 'blanche'),
  t('kickturn-frontside', 'Kickturn frontside', 'flat', 1, RF, 'blanche'),
  t('tic-tac', 'Tic-tac', 'flat', 1, RF, 'blanche'),
  t('tail-stop', 'Tail stop', 'flat', 1, R, 'blanche'),
  t('pivot-bs-180', 'Pivot BS 180', 'flat', 1, RF, 'blanche'),
  t('pivot-fs-180', 'Pivot FS 180', 'flat', 1, RF, 'blanche'),
  t('popcorn', 'Popcorn', 'flat', 1, RF, 'jaune'),
  t('caveman', 'Caveman', 'flat', 1, R, 'jaune'),
  t('boneless', 'Boneless', 'flat', 1, R, 'jaune'),
  t('body-varial', 'Body varial', 'flat', 1, RF, 'jaune'),
];

/** Nom normalisé pour la correspondance (casse, accents, espaces, tirets). */
export const normName = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const BELT_BY_NORM = new Map(Object.entries(BELT_BY_NAME).map(([n, b]) => [normName(n), b]));

/**
 * Ajoute les ceintures et les nouveaux tricks à un répertoire existant :
 * - ceinture renseignée par nom, uniquement si le trick n'en a pas déjà une ;
 * - nouveaux tricks ajoutés seulement si aucun trick du même nom (ou du même id) n'existe.
 * Ne modifie rien d'autre. Renvoie les tricks à mettre à jour et ceux à ajouter.
 */
export function beltUpgrade(existing: Trick[]): { updates: { id: string; belt: Belt }[]; additions: Trick[] } {
  const updates: { id: string; belt: Belt }[] = [];
  for (const tr of existing) {
    const belt = BELT_BY_NORM.get(normName(tr.name));
    if (belt && !tr.belt) updates.push({ id: tr.id, belt });
  }
  const names = new Set(existing.map((tr) => normName(tr.name)));
  const ids = new Set(existing.map((tr) => tr.id));
  const additions = BELT_NEW_TRICKS.filter((tr) => !names.has(normName(tr.name)) && !ids.has(tr.id));
  return { updates, additions };
}

/** Répertoire de départ d'une installation neuve. */
export const SEED_TRICKS: Trick[] = [
  ...SEED_TRICKS_V1.map((tr) => (BELT_BY_NAME[tr.name] ? { ...tr, belt: BELT_BY_NAME[tr.name] } : tr)),
  ...BELT_NEW_TRICKS,
];
