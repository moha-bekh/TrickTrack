import { labels } from './i18n';
export type Stance = 'regular' | 'fakie' | 'nollie' | 'switch';
export type Category = 'flat' | 'manual' | 'curb' | 'rampe';
export type Level = 1 | 2 | 3 | 4;
export type Belt = 'blanche' | 'jaune' | 'orange' | 'verte' | 'bleue' | 'marron' | 'noire';

export interface Trick {
  id: string;
  name: string;
  category: Category;
  level: Level; // ordre de progression
  stances: Stance[]; // positions applicables à ce trick
  custom: boolean; // ajouté par l'utilisateur
  archived: boolean;
  belt?: Belt; // absent pour les tricks hors système de ceintures (curb, rampe…)
}

export interface Session {
  id: string;
  startedAt: number;
  endedAt?: number;
  /** Spot de la session (table `spots`). */
  spotId?: string;
  /** Ancien format (texte libre), converti en spot par la migration v3 et l'import. */
  spot?: string;
  note?: string;
}

export type SpotKind = 'park' | 'street' | 'bowl' | 'flat' | 'diy';
export const SPOT_KINDS: SpotKind[] = ['park', 'street', 'bowl', 'flat', 'diy'];

/** Un spot perso : ajouté par le rider, jamais partagé. Ses stats se déduisent des sessions. */
export interface Spot {
  id: string;
  name: string;
  kind?: SpotKind;
  note?: string;
  /** Adresse libre, utilisée pour l'itinéraire et le partage (sinon on cherche le nom). */
  address?: string;
  createdAt: number;
}

/** Photo d'un spot, réduite sur le téléphone avant d'être stockée (JPEG). Jamais envoyée sans partage. */
export interface SpotPhoto {
  id: string;
  spotId: string;
  blob: Blob;
  width: number;
  height: number;
  createdAt: number;
}

export interface Attempt {
  id: string;
  sessionId: string;
  trickId: string;
  stance: Stance;
  landed: boolean;
  timestamp: number;
}

/**
 * Un « posé » du mode libre : on note seulement qu'on l'a rentré, sans compter les ratés.
 * Table à part : ne touche jamais au score, au taux de réussite ni aux médailles.
 */
export interface Land {
  id: string;
  sessionId: string;
  trickId: string;
  stance: Stance;
  timestamp: number;
}

/**
 * Une carte de révision : le trick demandé, plaqué ou non en `tries` essais (au plus le réglage).
 * Ne sert qu'à programmer les prochaines révisions : jamais compté dans le score ni les médailles.
 */
export interface Review {
  id: string;
  sessionId: string;
  trickId: string;
  stance: Stance;
  landed: boolean;
  tries: number;
  timestamp: number;
}

export interface Clip {
  id: string;
  trickId: string;
  stance: Stance;
  sessionId?: string;
  blob: Blob;
  createdAt: number;
  /**
   * Origine : « camera » = filmé avec l'app, ce qui certifie le couple ; « library » = importé de la galerie.
   * Absent sur les clips d'avant la certification : ils ne certifient rien.
   */
  source?: 'camera' | 'library';
}

/** Un couple trick × position : l'unité de progression. */
export interface Pair {
  trickId: string;
  stance: Stance;
}
export const samePair = (a: Pair | null | undefined, b: Pair | null | undefined) =>
  !!a && !!b && a.trickId === b.trickId && a.stance === b.stance;

export interface Focus {
  trickId: string;
  stance: Stance;
  addedAt: number;
}

export const STANCES: Stance[] = ['regular', 'fakie', 'nollie', 'switch'];
export const CATEGORIES: Category[] = ['flat', 'manual', 'curb', 'rampe'];

export const STANCE_LABEL: Record<Stance, string> = labels({
  regular: 'Regular',
  fakie: 'Fakie',
  nollie: 'Nollie',
  switch: 'Switch',
});
export const STANCE_SHORT: Record<Stance, string> = {
  regular: 'R',
  fakie: 'F',
  nollie: 'N',
  switch: 'S',
};
export const SPOT_KIND_LABEL: Record<SpotKind, string> = labels({
  park: 'Skatepark',
  street: 'Street',
  bowl: 'Bowl',
  flat: 'Flat',
  diy: 'DIY',
});
export const CATEGORY_LABEL: Record<Category, string> = labels({
  flat: 'Flat',
  manual: 'Manual',
  curb: 'Curb',
  rampe: 'Rampe',
});

/** Réglages manuels (ex. ceinture noire cochée à la main). */
export interface Meta {
  key: string;
  value: unknown;
}

export const BELTS: Belt[] = ['blanche', 'jaune', 'orange', 'verte', 'bleue', 'marron', 'noire'];
/**
 * Les paliers gardent leurs identifiants internes (ex-ceintures) mais s'affichent en médailles,
 * façon jeu : Fer → Bronze → Argent → Or → Platine → Diamant → Légende.
 */
export const BELT_LABEL: Record<Belt, string> = labels({
  blanche: 'Fer',
  jaune: 'Bronze',
  orange: 'Argent',
  verte: 'Or',
  bleue: 'Platine',
  marron: 'Diamant',
  noire: 'Légende',
});
export const BELT_COLOR: Record<Belt, string> = {
  blanche: '#8d8a99', // fer
  jaune: '#c9803f', // bronze
  orange: '#d4d7df', // argent
  verte: '#f2c230', // or
  bleue: '#9fe6df', // platine
  marron: '#7fd0ff', // diamant
  noire: '#0b0a10', // légende
};
/** Rang de tri : ceintures dans l'ordre, puis les tricks sans ceinture. */
export const beltRank = (b?: Belt) => (b ? BELTS.indexOf(b) : BELTS.length);
