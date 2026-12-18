/**
 * Photos de spots : réduction sur le téléphone avant stockage, et partage d'un spot à ses potes
 * (photos + nom + note + lien Plans). Rien ne sort de l'appareil sans passer par la feuille de partage.
 */
import { t } from './i18n';
import { SPOT_PHOTO_MAX_SIDE, SPOT_PHOTO_QUALITY, SPOT_SHARE_MAX_PHOTOS } from './rules';
import { shareFiles, type ShareResult } from './shareImage';
import { mapsUrl } from './spots';
import { SPOT_KIND_LABEL, type Spot, type SpotPhoto } from './types';

/** Taille cible : le plus grand côté ramené à `max`, sans jamais agrandir. */
export function fitSize(width: number, height: number, max = SPOT_PHOTO_MAX_SIDE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Texte joint au partage d'un spot. */
export function spotShareText(spot: Pick<Spot, 'name' | 'kind' | 'note' | 'address'>): string {
  const head = spot.kind ? `${spot.name} · ${SPOT_KIND_LABEL[spot.kind]}` : spot.name;
  return [t('On ride ici ? {name}', { name: head }), spot.address?.trim(), spot.note?.trim()].filter(Boolean).join('\n\n');
}

/** Nom de fichier lisible pour une photo partagée. */
export function photoFilename(spotName: string, index: number): string {
  const slug =
    spotName
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'spot';
  return `${slug}-${index + 1}.jpg`;
}

/** Décode une image choisie (orientation EXIF respectée), la réduit et la réencode en JPEG. */
export async function resizePhoto(file: Blob): Promise<{ blob: Blob; width: number; height: number }> {
  const source = await decode(file);
  const { width, height } = fitSize(source.width, source.height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.drawImage(source.image, 0, 0, width, height);
  source.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', SPOT_PHOTO_QUALITY));
  if (!blob) throw new Error('encode');
  return { blob, width, height };
}

async function decode(file: Blob): Promise<{ image: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { image: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      // Repli sur <img> (format que createImageBitmap ne sait pas lire).
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { image: img, width: img.naturalWidth, height: img.naturalHeight, close: () => {} };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Ouvre la feuille de partage avec les photos du spot (les plus récentes d'abord), le texte et le lien Plans. */
export function shareSpot(spot: Spot, photos: SpotPhoto[]): Promise<ShareResult> {
  return shareFiles({
    files: photos.slice(0, SPOT_SHARE_MAX_PHOTOS).map((p, i) => ({ blob: p.blob, filename: photoFilename(spot.name, i) })),
    title: spot.name,
    text: spotShareText(spot),
    url: mapsUrl(spot),
  });
}
