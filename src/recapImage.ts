/**
 * Image du bilan du mois (1080 × 1350, format portrait des réseaux), dessinée sur un <canvas> dans
 * la DA Violet Ink. Tout se fait sur le téléphone : l'image n'est jamais envoyée nulle part.
 */
import { palette } from './theme';
import { locale, t, tn } from './i18n';
import { monthLabel, type MonthRecap } from './recap';
import { STATUS_LABEL, type Status } from './rules';
import { BELT_COLOR, BELT_LABEL, STANCE_LABEL, type Belt } from './types';

export const RECAP_WIDTH = 1080;
export const RECAP_HEIGHT = 1350;

/** Couleurs de l'image : celles du thème choisi au moment du dessin. */
const colors = () => {
  const p = palette();
  return {
    page: p.page,
    card: p.card,
    ink: '#0b0a10',
    inkSoft: p.inkSoft,
    line: p.line,
    white: '#ffffff',
    onInk: p.card,
    rowLine: p.inkSoft,
    status: { never: p.never, unlocked: p.unlocked, progress: '#c9803f', solid: '#d4d7df', acquired: '#f2c230' } as Record<Status, string>,
  };
};
let C = colors();
const SANS = 'Inter, ui-sans-serif, system-ui, -apple-system, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, Menlo, monospace';
const PAD = 72;
const INNER = RECAP_WIDTH - PAD * 2;

/** Attend les polices de la page (Inter, JetBrains Mono) : un canvas ne les charge pas tout seul. */
async function fontsReady() {
  if (typeof document === 'undefined' || !document.fonts) return;
  await Promise.all(
    ['500 40px Inter', '700 40px Inter', '800 40px Inter', '500 30px "JetBrains Mono"', '700 30px "JetBrains Mono"'].map((f) =>
      document.fonts.load(f).catch(() => []),
    ),
  );
  await document.fonts.ready;
}

type Ctx = CanvasRenderingContext2D;

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function card(ctx: Ctx, x: number, y: number, w: number, h: number, fill = C.card) {
  roundRect(ctx, x, y, w, h, 36);
  ctx.fillStyle = fill;
  ctx.fill();
  if (fill !== C.ink) {
    ctx.lineWidth = 2;
    ctx.strokeStyle = C.line;
    ctx.stroke();
  }
}

/** Police la plus grande (≤ max) où le texte tient dans `width`, puis coupe avec « … » si même `min` déborde. */
function fit(ctx: Ctx, text: string, weight: number, family: string, max: number, min: number, width: number): string {
  let size = max;
  ctx.font = `${weight} ${size}px ${family}`;
  while (size > min && ctx.measureText(text).width > width) {
    size -= 2;
    ctx.font = `${weight} ${size}px ${family}`;
  }
  if (ctx.measureText(text).width <= width) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > width) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

function mono(ctx: Ctx, text: string, x: number, y: number, opts: { size?: number; color?: string; align?: CanvasTextAlign; width?: number } = {}) {
  const { size = 26, color = C.inkSoft, align = 'left', width } = opts;
  ctx.textAlign = align;
  ctx.fillStyle = color;
  const label = text.toLocaleUpperCase(locale());
  const s = width ? fit(ctx, label, 700, MONO, size, size * 0.7, width) : label;
  if (!width) ctx.font = `700 ${size}px ${MONO}`;
  ctx.fillText(s, x, y);
  ctx.textAlign = 'left';
}

/** Tuile de chiffre : étiquette mono en haut, gros chiffre, unité plus petite collée au chiffre. */
function tile(ctx: Ctx, x: number, y: number, w: number, h: number, label: string, value: string, unit = '') {
  card(ctx, x, y, w, h);
  mono(ctx, label, x + 36, y + 52, { width: w - 72 });
  ctx.fillStyle = C.ink;
  ctx.font = `800 92px ${SANS}`;
  ctx.fillText(value, x + 32, y + h - 26);
  if (unit) {
    const vw = ctx.measureText(value).width;
    ctx.font = `800 44px ${SANS}`;
    ctx.fillText(unit, x + 32 + vw + 8, y + h - 28);
  }
}

/** Médaille simplifiée : disque de la couleur du palier, cerclé d'encre, anneau intérieur. */
function medal(ctx: Ctx, belt: Belt, cx: number, cy: number, r: number) {
  const legend = belt === 'noire';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = BELT_COLOR[belt];
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = C.ink;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.68, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = legend ? C.status.acquired : 'rgba(11,10,16,0.35)';
  ctx.stroke();
}

export interface RecapImageInput {
  recap: MonthRecap;
  /** Nom affiché d'un trick (le bilan ne garde que les identifiants). */
  trickName: (trickId: string) => string;
}

/** Dessine le bilan dans un canvas 1080 × 1350 (le crée si besoin). */
export async function drawRecap({ recap, trickName }: RecapImageInput, canvas: HTMLCanvasElement = document.createElement('canvas')) {
  C = colors();
  await fontsReady();
  canvas.width = RECAP_WIDTH;
  canvas.height = RECAP_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas 2d indisponible');
  ctx.textBaseline = 'alphabetic';

  // Fond.
  ctx.fillStyle = C.page;
  ctx.fillRect(0, 0, RECAP_WIDTH, RECAP_HEIGHT);

  // En-tête : nom de l'app, type d'image, filet.
  mono(ctx, 'TrickTrack', PAD, 104, { size: 30, color: C.ink });
  mono(ctx, t('Bilan du mois'), RECAP_WIDTH - PAD, 104, { size: 30, color: C.ink, align: 'right' });
  ctx.fillStyle = C.ink;
  ctx.fillRect(PAD, 128, INNER, 3);

  // Mois.
  ctx.fillStyle = C.ink;
  const title = fit(ctx, monthLabel(recap.month, locale()), 800, SANS, 128, 72, INNER);
  ctx.fillText(title, PAD - 4, 258);

  // Chiffres.
  const gap = 24;
  const tw = (INNER - gap) / 2;
  const th = 168;
  let y = 300;
  tile(ctx, PAD, y, tw, th, t('Sessions'), String(recap.sessions));
  tile(ctx, PAD + tw + gap, y, tw, th, t('Essais'), String(recap.attempts));
  y += th + gap;
  tile(ctx, PAD, y, tw, th, t('Posés'), recap.attempts ? String(recap.landedRate) : '–', recap.attempts ? '%' : '');
  tile(ctx, PAD + tw + gap, y, tw, th, t('Série'), String(recap.streakWeeks), t('sem.'));
  y += th + 28;

  // Tricks gagnés (carte noire, comme un bouton principal).
  const ph = 372;
  card(ctx, PAD, y, INNER, ph, C.ink);
  const gained = recap.pairsGained;
  mono(ctx, gained.length ? tn(gained.length, '{n} trick gagné', '{n} tricks gagnés') : t('Tricks gagnés'), PAD + 40, y + 62, { color: C.onInk });
  if (recap.newPairsTried > 0) {
    mono(ctx, tn(recap.newPairsTried, '+{n} nouveau', '+{n} nouveaux'), PAD + INNER - 40, y + 62, { color: C.onInk, align: 'right' });
  }
  const rowH = 66;
  const maxRows = 4;
  if (gained.length === 0) {
    ctx.fillStyle = C.white;
    ctx.fillText(fit(ctx, t('Pas encore de trick gagné ce mois-ci.'), 700, SANS, 40, 28, INNER - 80), PAD + 40, y + ph / 2 + 24);
    ctx.fillStyle = C.onInk;
    ctx.fillText(fit(ctx, t('Chaque session rapproche le prochain.'), 500, SANS, 34, 24, INNER - 80), PAD + 40, y + ph / 2 + 76);
  } else {
    const shown = gained.length > maxRows ? gained.slice(0, maxRows - 1) : gained;
    shown.forEach((p, i) => {
      const ry = y + 96 + i * rowH;
      if (i > 0) {
        ctx.fillStyle = C.rowLine;
        ctx.fillRect(PAD + 40, ry, INNER - 80, 2);
      }
      // Pastille de statut à droite.
      const label = STATUS_LABEL[p.to].toLocaleUpperCase(locale());
      ctx.font = `700 24px ${MONO}`;
      const pw = ctx.measureText(label).width + 36;
      const px = PAD + INNER - 40 - pw;
      roundRect(ctx, px, ry + 14, pw, 40, 20);
      ctx.fillStyle = C.status[p.to];
      ctx.fill();
      ctx.fillStyle = C.ink;
      ctx.fillText(label, px + 18, ry + 43);
      // Position en mono, puis le nom.
      const stance = STANCE_LABEL[p.stance].toLocaleUpperCase(locale());
      ctx.font = `700 24px ${MONO}`;
      const sw = ctx.measureText(stance).width;
      ctx.fillStyle = C.onInk;
      ctx.fillText(stance, px - 24 - sw, ry + 43);
      ctx.fillStyle = C.white;
      ctx.fillText(fit(ctx, trickName(p.trickId), 700, SANS, 40, 28, px - 48 - sw - (PAD + 40)), PAD + 40, ry + 48);
    });
    if (gained.length > maxRows) {
      const ry = y + 96 + (maxRows - 1) * rowH;
      ctx.fillStyle = C.rowLine;
      ctx.fillRect(PAD + 40, ry, INNER - 80, 2);
      ctx.fillStyle = C.onInk;
      ctx.font = `700 34px ${SANS}`;
      ctx.fillText(tn(gained.length - shown.length, '+ {n} autre', '+ {n} autres'), PAD + 40, ry + 48);
    }
  }
  y += ph + 24;

  // Médailles et meilleur spot.
  const bh = 180;
  card(ctx, PAD, y, tw, bh);
  mono(ctx, t('Médailles'), PAD + 36, y + 56, { width: tw - 72 });
  const medals = recap.medalsUnlocked;
  if (medals.length === 0) {
    ctx.fillStyle = C.inkSoft;
    ctx.fillText(fit(ctx, t('Aucune ce mois-ci'), 700, SANS, 38, 26, tw - 72), PAD + 36, y + 136);
  } else {
    const r = 32;
    medals.slice(0, 4).forEach((b, i) => medal(ctx, b, PAD + 36 + r + i * (r * 1.5), y + 118, r));
    const mx = PAD + 36 + r * 2 + (Math.min(medals.length, 4) - 1) * r * 1.5 + 20;
    ctx.fillStyle = C.ink;
    const label = medals.length === 1 ? BELT_LABEL[medals[0]] : `+${medals.length}`;
    ctx.fillText(fit(ctx, label, 800, SANS, 44, 26, PAD + tw - 28 - mx), mx, y + 134);
  }

  const sx = PAD + tw + gap;
  card(ctx, sx, y, tw, bh);
  mono(ctx, t('Meilleur spot'), sx + 36, y + 56, { width: tw - 72 });
  const spot = recap.bestSpot;
  ctx.fillStyle = spot ? C.ink : C.inkSoft;
  ctx.fillText(fit(ctx, spot ? spot.spot.name : t('Pas de spot'), spot ? 800 : 700, SANS, 48, 28, tw - 72), sx + 36, y + 118);
  if (spot) {
    ctx.fillStyle = C.inkSoft;
    ctx.fillText(
      fit(ctx, `${tn(spot.sessions, '{n} session', '{n} sessions')} · ${t('{n}% posés', { n: spot.rate })}`, 700, MONO, 24, 18, tw - 72),
      sx + 36,
      y + 154,
    );
  }

  // Pied.
  mono(ctx, t('100 % local · sans compte'), PAD, RECAP_HEIGHT - 44, { size: 22, color: C.inkSoft });
  mono(ctx, 'tricktrack', RECAP_WIDTH - PAD, RECAP_HEIGHT - 44, { size: 22, color: C.inkSoft, align: 'right' });

  return canvas;
}

/** PNG du canvas, en Blob. */
export const canvasBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/png'));

/** Nom de fichier : tricktrack-bilan-2026-12.png. */
export const recapFilename = (recap: MonthRecap) =>
  `tricktrack-${t('bilan')}-${recap.month.year}-${String(recap.month.month + 1).padStart(2, '0')}.png`;
