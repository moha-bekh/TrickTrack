/**
 * Partage d'une image PNG générée sur le téléphone : feuille de partage iOS en natif (fichier écrit
 * dans le cache de l'app), Web Share avec fichier si le navigateur le permet, sinon téléchargement.
 */
import { isNative } from './native';

export type ShareResult = 'shared' | 'downloaded' | 'cancelled';

const isAbort = (e: unknown) => e instanceof Error && (e.name === 'AbortError' || /cancel/i.test(e.message));

export async function shareImage(blob: Blob, filename: string, title: string): Promise<ShareResult> {
  if (isNative) {
    // Les plugins Capacitor sont des proxys qui répondent à « then » : on les déstructure ici,
    // sans jamais les renvoyer depuis une promesse.
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
    const data = await blobToBase64(blob);
    const { uri } = await Filesystem.writeFile({ path: filename, data, directory: Directory.Cache });
    try {
      await Share.share({ title, files: [uri] });
      return 'shared';
    } catch (e) {
      if (isAbort(e)) return 'cancelled';
      throw e;
    }
  }

  const file = new File([blob], filename, { type: 'image/png' });
  if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch (e) {
      if (isAbort(e)) return 'cancelled';
      // Repli sur le téléchargement (ex. partage refusé hors geste utilisateur).
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}

/** Contenu base64 d'un Blob, sans le préfixe « data:…;base64, » (format attendu par Filesystem). */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
