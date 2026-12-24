import { Component, useEffect, useState, type ReactNode } from 'react';
import { actions } from '../actions';
import { t } from '../i18n';
import { saveJson } from '../native';
import { hideNativeTabBar } from '../tabbar';
import { Button, fmtDate } from './ui';

/**
 * Filet de l'app : une erreur d'affichage montre cet écran au lieu d'une page blanche.
 * On peut y sauver ses données et, si le problème vient d'un import, revenir à celles d'avant.
 */
export class CrashScreen extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  render() {
    return this.state.error ? <Rescue error={this.state.error} /> : this.props.children;
  }
}

/** Repart de l'accueil : l'écran fautif n'est pas rouvert aussitôt. */
function restart() {
  location.hash = '/';
  location.reload();
}

function Rescue({ error }: { error: Error }) {
  const [copy, setCopy] = useState<Awaited<ReturnType<typeof actions.safetyCopy>>>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    hideNativeTabBar();
    actions.safetyCopy().then(setCopy, () => undefined);
  }, []);

  const attempt = async (f: () => Promise<unknown>) => {
    setFailed(null);
    try {
      await f();
    } catch (err) {
      setFailed(t('Impossible : {msg}', { msg: (err as Error).message }));
    }
  };
  const exportAll = async () => saveJson(await actions.exportBackup(), `tricktrack-${new Date().toISOString().slice(0, 10)}.json`);
  const restore = async () => {
    if (!copy || !confirm(t('Remettre les données du {when} ({s} sessions, {a} tentatives) ? Celles d’aujourd’hui sont gardées à leur place.', { when: fmtDate(copy.at), s: copy.sessions, a: copy.attempts }))) return;
    await actions.restoreSafetyCopy();
    restart();
  };

  return (
    <main role="alert" className="pt-safe mx-auto grid min-h-dvh max-w-xl content-center gap-3 px-4 py-6">
      <h1 className="text-[28px] leading-tight font-extrabold tracking-tight">{t('Oups, un trick raté')}</h1>
      <p className="mb-3 text-ink-soft">{t('L’app a rencontré un problème. Tes données sont toujours sur le téléphone.')}</p>
      <Button variant="primary" big onClick={restart}>{t('Relancer l’app')}</Button>
      <Button onClick={() => attempt(exportAll)}>{t('Exporter mes données')}</Button>
      {copy && <Button onClick={() => attempt(restore)}>{t('Remettre les données d’avant l’import')}</Button>}
      {failed && <p className="font-bold text-missed">{failed}</p>}
      <p className="num mt-3 text-xs break-words text-ink-soft">{error.message}</p>
    </main>
  );
}
