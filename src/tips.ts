/**
 * Pourboires facultatifs (achats consommables StoreKit 2) : plugin natif TipJar (ios/App/App/TipJarPlugin.swift).
 * Hors de l'app native, ou si l'App Store ne répond pas, il n'y a simplement aucun produit.
 * Ne jamais renvoyer le proxy du plugin depuis une promesse ou une fonction async.
 */
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { isNative } from './native';

export interface TipProduct {
  id: string;
  /** Prix localisé par l'App Store (« 0,99 € »). */
  displayPrice: string;
  displayName: string;
}
export type TipStatus = 'success' | 'cancelled' | 'pending';

interface TipJarPlugin {
  products(): Promise<{ products: TipProduct[] }>;
  purchase(o: { id: string }): Promise<{ status: TipStatus }>;
  addListener(event: 'tip', cb: (e: { id: string }) => void): Promise<PluginListenerHandle>;
}
const TipJar = registerPlugin<TipJarPlugin>('TipJar');

/** Les trois pourboires, du moins cher au plus cher ; [] si indisponibles. */
export async function tipProducts(): Promise<TipProduct[]> {
  if (!isNative) return [];
  try {
    const r = await TipJar.products();
    return r.products ?? [];
  } catch {
    return [];
  }
}

/** Lance l'achat. Rejette si l'App Store refuse (réseau, achats désactivés). */
export async function buyTip(id: string): Promise<TipStatus> {
  const r = await TipJar.purchase({ id });
  return r.status;
}

/** Un achat en attente (validation parentale…) a abouti plus tard. */
export function onTipCompleted(cb: (id: string) => void): () => void {
  if (!isNative) return () => {};
  let handle: PluginListenerHandle | undefined;
  let gone = false;
  void TipJar.addListener('tip', (e) => cb(e.id)).then((h) => {
    if (gone) void h.remove();
    else handle = h;
  });
  return () => {
    gone = true;
    void handle?.remove();
  };
}
