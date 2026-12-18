/**
 * Pont vers les fonctions natives quand l'app tourne dans Capacitor (iOS),
 * avec repli web pour la PWA et le navigateur.
 */
import { Capacitor } from '@capacitor/core';
import { t } from './i18n';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

export const isNative = Capacitor.isNativePlatform();

type Feel = 'landed' | 'missed' | 'tap';

/** Retour haptique (Safari iOS ignore navigator.vibrate, d'où le plugin natif). */
export function haptic(feel: Feel) {
  if (isNative) {
    if (feel === 'landed') void Haptics.notification({ type: NotificationType.Success });
    else if (feel === 'missed') void Haptics.notification({ type: NotificationType.Error });
    else void Haptics.impact({ style: ImpactStyle.Light });
    return;
  }
  navigator.vibrate?.(feel === 'landed' ? 25 : feel === 'missed' ? [15, 40, 15] : 10);
}

/** Enregistre un fichier JSON : feuille de partage iOS en natif, téléchargement sur le web. */
export async function saveJson(data: unknown, filename: string) {
  const text = JSON.stringify(data, null, 2);
  if (isNative) {
    const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([
      import('@capacitor/filesystem'),
      import('@capacitor/share'),
    ]);
    const { uri } = await Filesystem.writeFile({ path: filename, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: t('Sauvegarde TrickTrack'), url: uri });
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
