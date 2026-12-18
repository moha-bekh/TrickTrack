/**
 * Partage d'une image PNG générée sur le téléphone : feuille de partage iOS en natif (fichier écrit
 * dans le cache de l'app), Web Share avec fichier si le navigateur le permet, sinon téléchargement.
 */
import { isNative } from './native';

export type ShareResult = 'shared' | 'downloaded' | 'cancelled';

const isAbort = (e: unknown) => e instanceof Error && (e.name === 'AbortError' || /cancel/i.test(e.message));

export async function shareImage(blob: Blob, filename: string, title: string): Promise<ShareResult> {
  return shareFiles({ files: [{ blob, filename }], title });
}

export interface ShareFilesInput {
  files: { blob: Blob; filename: string }[];
  title: string;
  /** Texte d'accompagnement (nom, note…). */
  text?: string;
  /** Lien ajouté au message (ex. itinéraire Plans). */
  url?: string;
}

/** Partage un ou plusieurs fichiers, avec un texte et un lien facultatifs. Sans fichier, partage le texte seul. */
export async function shareFiles({ files, title, text, url }: ShareFilesInput): Promise<ShareResult> {
  if (isNative) {
    // Les plugins Capacitor sont des proxys qui répondent à « then » : on les déstructure ici,
    // sans jamais les renvoyer depuis une promesse.
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
    const uris: string[] = [];
    for (const f of files) {
      const data = await blobToBase64(f.blob);
      uris.push((await Filesystem.writeFile({ path: f.filename, data, directory: Directory.Cache })).uri);
    }
    try {
      await Share.share({ title, text, url, ...(uris.length ? { files: uris } : {}) });
      return 'shared';
    } catch (e) {
      if (isAbort(e)) return 'cancelled';
      throw e;
    }
  }

  const list = files.map((f) => new File([f.blob], f.filename, { type: f.blob.type || 'image/png' }));
  const data: ShareData = { title, text, url, ...(list.length ? { files: list } : {}) };
  if (typeof navigator !== 'undefined' && navigator.share && (!navigator.canShare || navigator.canShare(data))) {
    try {
      await navigator.share(data);
      return 'shared';
    } catch (e) {
      if (isAbort(e)) return 'cancelled';
      // Repli sur le téléchargement (ex. partage refusé hors geste utilisateur).
    }
  }
  for (const f of files) {
    const href = URL.createObjectURL(f.blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = f.filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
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
