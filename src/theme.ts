/**
 * Thèmes de couleur : même DA (page saturée, cartes plus claires, encre noire, statuts médaille),
 * teinte au choix. Le thème remplace les variables CSS de la palette ; les écrans n'ont rien à savoir.
 * Les dessins hors CSS (3D, image de bilan) lisent `palette()` au moment de dessiner.
 */
import { useDevice, DEVICE_KEYS, device } from './device';
import { labels } from './i18n';

export interface Palette {
  page: string;
  deep: string;
  card: string;
  cardSoft: string;
  line: string;
  inkSoft: string;
  faint: string;
  never: string;
  neverInk: string;
  unlocked: string;
  /** Repères des graphiques (seuil solide). */
  accent: string;
  /** 3D : flancs de rampe, dessus de curb. */
  flank: string;
  pale: string;
}

export type ThemeId = 'violet' | 'ciel' | 'lagon' | 'menthe' | 'lime' | 'peche' | 'rose' | 'ardoise';
export const THEME_IDS: ThemeId[] = ['violet', 'ciel', 'lagon', 'menthe', 'lime', 'peche', 'rose', 'ardoise'];
export const DEFAULT_THEME: ThemeId = 'violet';

export const THEMES: Record<ThemeId, Palette> = {
  violet: {
    page: '#a994ff', deep: '#9c85f8', card: '#c8bbff', cardSoft: '#d6cbff', line: '#8a72ec', inkSoft: '#2a2340', faint: '#342b55',
    never: '#b9a9f6', neverInk: '#3e3561', unlocked: '#ece6ff', accent: '#3a0ca3', flank: '#b3a0ff', pale: '#eee8ff',
  },
  ciel: {
    page: '#8ec5ff', deep: '#7cb8fa', card: '#bcdcff', cardSoft: '#cee6ff', line: '#5c9de6', inkSoft: '#1b2c45', faint: '#1f3454',
    never: '#a7d1ff', neverInk: '#24426b', unlocked: '#e9f4ff', accent: '#0a3f96', flank: '#9ccbff', pale: '#ecf5ff',
  },
  menthe: {
    page: '#7fdbb3', deep: '#6dcea4', card: '#afedd1', cardSoft: '#c5f3de', line: '#45b184', inkSoft: '#15382a', faint: '#1a4333',
    never: '#9be5c5', neverInk: '#1d4c39', unlocked: '#e4faef', accent: '#075f3d', flank: '#8fdfbd', pale: '#e8fbf2',
  },
  rose: {
    page: '#ff9fc9', deep: '#f78cbd', card: '#ffc6df', cardSoft: '#ffd6e8', line: '#e26ea6', inkSoft: '#41162c', faint: '#4d1b35',
    never: '#ffb4d5', neverInk: '#652341', unlocked: '#fff0f6', accent: '#8b0f4c', flank: '#ffadd1', pale: '#fff2f8',
  },
  lagon: {
    page: '#6fd3d1', deep: '#5ec6c4', card: '#a8ebe9', cardSoft: '#c0f1f0', line: '#36a9a6', inkSoft: '#12393a', faint: '#164446',
    never: '#8fe0de', neverInk: '#1b4f4e', unlocked: '#e2f9f8', accent: '#035e5c', flank: '#84dbd9', pale: '#e7fbfa',
  },
  peche: {
    page: '#ffb592', deep: '#f9a47e', card: '#ffd3bd', cardSoft: '#ffe0d0', line: '#e5875f', inkSoft: '#43200f', faint: '#522814',
    never: '#ffc5a9', neverInk: '#6a3219', unlocked: '#fff1ea', accent: '#8f3a0c', flank: '#ffc0a3', pale: '#fff3ec',
  },
  ardoise: {
    page: '#aeb8cc', deep: '#a0abc1', card: '#cbd2e0', cardSoft: '#d8dee9', line: '#8390aa', inkSoft: '#232a38', faint: '#2b3344',
    never: '#bcc5d6', neverInk: '#374259', unlocked: '#edf0f6', accent: '#26365e', flank: '#b8c1d4', pale: '#f0f2f7',
  },
  lime: {
    page: '#c5e46b', deep: '#b7d859', card: '#dff2a6', cardSoft: '#e8f6c0', line: '#98bf3b', inkSoft: '#2b390e', faint: '#334410',
    never: '#d1ec8c', neverInk: '#3c4c13', unlocked: '#f5fbe2', accent: '#476800', flank: '#cbe77c', pale: '#f6fce6',
  },
};

export const THEME_LABEL: Record<ThemeId, string> = labels({
  violet: 'Violet',
  ciel: 'Ciel',
  menthe: 'Menthe',
  rose: 'Rose',
  lime: 'Lime',
  lagon: 'Lagon',
  peche: 'Pêche',
  ardoise: 'Ardoise',
});

const CSS_VARS: Record<keyof Palette, string | null> = {
  page: 'page', deep: 'deep', card: 'card', cardSoft: 'card-soft', line: 'line', inkSoft: 'ink-soft', faint: 'faint',
  never: 'never', neverInk: 'never-ink', unlocked: 'unlocked', accent: 'accent', flank: null, pale: null,
};

const isTheme = (v: unknown): v is ThemeId => typeof v === 'string' && (THEME_IDS as string[]).includes(v);
export const currentTheme = (): ThemeId => {
  const v = device.read<ThemeId | null>(DEVICE_KEYS.theme, null);
  return isTheme(v) ? v : DEFAULT_THEME;
};

/** Palette du thème choisi. */
export const palette = (): Palette => THEMES[currentTheme()];

/** Couleur de la palette en entier 0xRRGGBB (three.js). */
export const paletteHex = (k: keyof Palette): number => parseInt(palette()[k].slice(1), 16);

/** Applique un thème aux variables CSS et à la couleur de la barre d'état du navigateur. */
export function applyTheme(id: ThemeId = currentTheme()) {
  const p = THEMES[id];
  const root = document.documentElement.style;
  for (const [k, name] of Object.entries(CSS_VARS)) if (name) root.setProperty(`--color-${name}`, p[k as keyof Palette]);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', p.page);
}

export function useTheme(): [ThemeId, (id: ThemeId) => void] {
  const [stored, set] = useDevice<ThemeId | null>(DEVICE_KEYS.theme, null);
  const id = isTheme(stored) ? stored : DEFAULT_THEME;
  return [
    id,
    (next) => {
      set(next);
      applyTheme(next);
    },
  ];
}
