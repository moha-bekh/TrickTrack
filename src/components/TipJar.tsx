import { useEffect, useState } from 'react';
import { t } from '../i18n';
import { buyTip, onTipCompleted, tipProducts, type TipProduct } from '../tips';
import { Button, Section } from './ui';

type Msg = { ok: boolean; text: string } | null;

/** « Soutenir TrickTrack » : trois pourboires facultatifs. Masqué sur le web ou sans produits disponibles. */
export function TipJar() {
  const [products, setProducts] = useState<TipProduct[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);

  useEffect(() => {
    let alive = true;
    void tipProducts().then((p) => alive && setProducts(p));
    const off = onTipCompleted(() => setMsg({ ok: true, text: t('Merci pour ton soutien !') }));
    return () => {
      alive = false;
      off();
    };
  }, []);

  if (products.length === 0) return null;

  const buy = async (p: TipProduct) => {
    setBusy(p.id);
    setMsg(null);
    try {
      const status = await buyTip(p.id);
      if (status === 'success') setMsg({ ok: true, text: t('Merci pour ton soutien !') });
      else if (status === 'pending') setMsg({ ok: true, text: t('Achat en attente de validation. Merci !') });
    } catch {
      setMsg({ ok: false, text: t('Le pourboire n’a pas abouti. Réessaie plus tard.') });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Section title={t('Soutenir TrickTrack')}>
      <div className="grid gap-3 rounded-[18px] border border-line bg-card p-4">
        <p className="text-ink-soft">
          {t('TrickTrack est gratuit et open source, sans pub ni abonnement. Si l’app t’aide à progresser, un pourboire aide à la faire vivre.')}
        </p>
        <div className="grid grid-cols-3 gap-2">
          {products.map((p) => (
            <Button key={p.id} className="px-2" disabled={busy !== null} aria-label={`${p.displayName}, ${p.displayPrice}`} onClick={() => void buy(p)}>
              <span className="flex flex-col items-center leading-tight">
                <span className="num text-base font-extrabold">{p.displayPrice}</span>
                <span className="text-xs font-semibold text-ink-soft">{p.displayName}</span>
              </span>
            </Button>
          ))}
        </div>
        {msg && (
          <p role="status" className={msg.ok ? 'font-bold text-landed' : 'font-bold text-missed'}>
            {msg.text}
          </p>
        )}
      </div>
    </Section>
  );
}
