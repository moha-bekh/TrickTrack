import { useEffect, useRef, useState } from 'react';
import { actions } from '../actions';
import { parseBackup } from '../backup';
import { saveJson } from '../native';
import { Button, Section, Segmented, TopBar, cx, daysAgo, fmtDate } from '../components/ui';
import { askReminderPermission, reminderPermission, useReminderSettings, useWeekGoal, type ReminderPermission } from '../engage';
import { isNative } from '../native';
import { DEVICE_KEYS, device, useDevice } from '../device';
import { useClipCount, useSafetyCopy, useStats } from '../hooks';
import * as R from '../rules';
import { go } from '../router';
import { REVIEW_SOURCES } from '../revision';
import { REVIEW_SOURCE_LABEL, useReviewPrefs } from '../reviewPrefs';
import { Icon } from '../components/icons';
import { THEMES, THEME_IDS, THEME_LABEL, useTheme } from '../theme';
import { LANGS, lang, locale, setLang, t, tn, type Lang } from '../i18n';
import { TipJar } from '../components/TipJar';

export function More() {
  const { tricks, stats } = useStats();
  if (!tricks || !stats) return null;

  return (
    <div>
      <TopBar title={t('Réglages & données')} meta={`TrickTrack v${__APP_VERSION__}`} />
      <WeekGoal />
      <ReviewSettings />
      <Reminders />
      <Section title={t('Répertoire')}>
        <Button arrow className="w-full" onClick={() => go('/tricks')}>
          {t('Gérer le répertoire')}
        </Button>
        <Button arrow className="mt-2 w-full" onClick={() => go('/spots')}>
          {t('Mes spots')}
        </Button>
      </Section>
      <Backup />
      <Storage />
      <Theme />
      <Language />
      <Section title={t('Règles de calcul')}>
        <ul className="grid gap-2 text-ink-soft">
          <li>{t("Score = réussites sur les {n} dernières tentatives (ramené sur 10 s'il y en a moins).", { n: R.SCORE_WINDOW })}</li>
          <li>{t('Solide : score ≥ {n}.', { n: R.SOLID_THRESHOLD })}</li>
          <li>
            {t('Acquis : score ≥ {s} en fin de session sur {k} sessions travaillées consécutives (≥ {m} essais chacune), et score actuel ≥ {s}.', {
              s: R.SOLID_THRESHOLD,
              k: R.ACQUIRED_SESSIONS,
              m: R.MIN_ATTEMPTS_PER_SESSION,
            })}
          </li>
        </ul>
      </Section>
      <TipJar />
      <About />
    </div>
  );
}

function Backup() {
  const file = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const doExport = async () => {
    const data = await actions.exportBackup();
    const d = new Date().toISOString().slice(0, 10);
    await saveJson(data, `tricktrack-${d}.json`);
    device.write(DEVICE_KEYS.lastExport, Date.now());
    setMsg({ ok: true, text: t('Export : {s} sessions, {a} tentatives, {t} tricks.', { s: data.sessions.length, a: data.attempts.length, t: data.tricks.length }) });
  };

  const doImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const backup = parseBackup(await f.text());
      if (!confirm(t('Remplacer toutes les données actuelles par cette sauvegarde ({s} sessions, {a} tentatives) ? Les vidéos sont conservées.', { s: backup.sessions.length, a: backup.attempts.length }))) return;
      await actions.importBackup(backup);
      setMsg({ ok: true, text: t('Import terminé.') });
    } catch (err) {
      setMsg({ ok: false, text: t('Import impossible : {msg}', { msg: (err as Error).message }) });
    }
  };

  const copy = useSafetyCopy();
  const doRestore = async () => {
    if (!copy) return;
    if (!confirm(t('Remettre les données du {when} ({s} sessions, {a} tentatives) ? Celles d’aujourd’hui sont gardées à leur place.', { when: fmtDate(copy.at), s: copy.sessions, a: copy.attempts }))) return;
    try {
      await actions.restoreSafetyCopy();
      setMsg({ ok: true, text: t('Données remises.') });
    } catch (err) {
      setMsg({ ok: false, text: t('Impossible : {msg}', { msg: (err as Error).message }) });
    }
  };

  const [last] = useDevice<number | null>(DEVICE_KEYS.lastExport, null);
  return (
    <Section title={t('Sauvegarde JSON (hors vidéos)')}>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="primary" onClick={doExport}>{t('Exporter')}</Button>
        <Button onClick={() => file.current?.click()}>{t('Importer')}</Button>
      </div>
      <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={doImport} />
      <p className="mt-2 text-sm text-ink-soft">{t("Dernier export : {when}. L'import remplace tout.", { when: last ? daysAgo(last) : t('jamais') })}</p>
      {copy && <Button className="mt-2 w-full" onClick={doRestore}>{t('Remettre les données d’avant l’import')}</Button>}
      {msg && <p className={msg.ok ? 'mt-2 font-bold text-landed' : 'mt-2 font-bold text-missed'}>{msg.text}</p>}
    </Section>
  );
}

function Storage() {
  const [est, setEst] = useState<StorageEstimate | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const clips = useClipCount();
  useEffect(() => {
    navigator.storage?.estimate?.().then(setEst);
    navigator.storage?.persisted?.().then(setPersisted);
  }, [clips]);
  const mb = (n?: number) => (n ? `${(n / 1024 / 1024).toFixed(1)} ${t('Mo')}` : '—');
  return (
    <Section title={t('Stockage local')}>
      <p className="num">
        {t('{size} utilisés', { size: mb(est?.usage) })} · {tn(clips ?? 0, '{n} clip', '{n} clips')}
      </p>
      <p className="mt-1 text-sm text-ink-soft">
        {persisted ? t('Stockage persistant activé : le navigateur ne videra pas les données.') : t('Le navigateur peut effacer les données si le téléphone manque de place.')}
      </p>
      {!persisted && navigator.storage?.persist && (
        <Button className="mt-3" onClick={async () => setPersisted(await navigator.storage.persist())}>
          {t('Protéger mes données')}
        </Button>
      )}
    </Section>
  );
}

/** Réglages de la révision (flashcards) : essais par trick, taille du paquet, d'où viennent les tricks. */
function ReviewSettings() {
  const p = useReviewPrefs();
  return (
    <Section title={t('Révision')}>
      <div className="grid gap-4 rounded-[18px] border border-line bg-card p-4">
        <p className="text-sm text-ink-soft">{t('L’app te demande un trick, tu as quelques essais pour le plaquer. Ça ne touche pas à ton score ni à tes médailles.')}</p>
        <div className="grid gap-2">
          <div className="font-bold">{tn(p.tries, '{n} essai par trick', '{n} essais par trick')}</div>
          <Segmented size="sm" label={t('Essais par trick')} value={String(p.tries)} onChange={(v) => p.setTries(Number(v))} options={R.REVIEW_TRIES_OPTIONS.map((n) => ({ value: String(n), label: String(n) }))} />
        </div>
        <div className="grid gap-2">
          <div className="font-bold">{tn(p.size, '{n} trick par révision', '{n} tricks par révision')}</div>
          <Segmented size="sm" label={t('Tricks par révision')} value={String(p.size)} onChange={(v) => p.setSize(Number(v))} options={R.REVIEW_SIZE_OPTIONS.map((n) => ({ value: String(n), label: String(n) }))} />
        </div>
        <div className="grid gap-2">
          <div className="font-bold">{t('Tricks proposés')}</div>
          <Segmented size="sm" label={t('Tricks proposés')} value={p.source} onChange={p.setSource} options={REVIEW_SOURCES.map((s) => ({ value: s, label: REVIEW_SOURCE_LABEL[s] }))} />
          <p className="text-sm text-ink-soft">
            {p.source === 'picks'
              ? t('Seulement les tricks que tu as ajoutés depuis leur fiche.')
              : p.source === 'stats'
                ? t('Les tricks que tu as déjà posés, en commençant par ceux qui n’ont pas été révisés depuis longtemps.')
                : t('Tes tricks déjà posés, plus ceux que tu as ajoutés depuis leur fiche.')}
          </p>
        </div>
        <Button arrow className="w-full" onClick={() => go('/revision')}>
          {t('Lancer une révision')}
        </Button>
      </div>
    </Section>
  );
}

/** Couleur de l'app : même DA, teinte au choix. */
function Theme() {
  const [theme, setTheme] = useTheme();
  return (
    <Section title={t('Couleur')}>
      <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label={t('Couleur de l’app')}>
        {THEME_IDS.map((id) => {
          const p = THEMES[id];
          const on = id === theme;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setTheme(id)}
              className={cx(
                'flex flex-col items-center gap-1.5 rounded-[14px] border bg-card px-1 pt-2.5 pb-2 text-[12px] font-bold',
                on ? 'border-ink ring-2 ring-ink' : 'border-line',
              )}
            >
              <span className="relative h-9 w-9 rounded-full ring-1 ring-ink/25" style={{ background: p.page }} aria-hidden>
                <span className="absolute right-0 bottom-0 h-4 w-4 rounded-full ring-2 ring-[var(--color-card)]" style={{ background: p.card }} />
                {on && (
                  <span className="absolute inset-0 flex items-center justify-center text-ink">
                    <Icon name="check" size={16} strokeWidth={3} />
                  </span>
                )}
              </span>
              {THEME_LABEL[id]}
            </button>
          );
        })}
      </div>
    </Section>
  );
}

const LANG_NAME: Record<Lang, string> = { fr: 'Français', en: 'English' };

/** Objectif de la série : combien de jours rouler par semaine. Chacun son rythme. */
function WeekGoal() {
  const [goal, setGoal] = useWeekGoal();
  return (
    <Section title={t('Objectif de série')}>
      <div className="grid gap-3 rounded-[18px] border border-line bg-card p-4">
        <div>
          <div className="font-bold">{tn(goal, '{n} jour par semaine', '{n} jours par semaine')}</div>
          <p className="text-sm text-ink-soft">{t('Une semaine compte dans ta série quand tu as roulé ce nombre de jours. Chacun son rythme.')}</p>
        </div>
        <Segmented
          size="sm"
          label={t('Jours par semaine')}
          value={String(goal)}
          onChange={(v) => setGoal(Number(v))}
          options={[1, 2, 3, 4, 5, 6, 7].map((n) => ({ value: String(n), label: String(n) }))}
        />
      </div>
    </Section>
  );
}

function Language() {
  return (
    <Section title={t('Langue')}>
      <Segmented label={t('Langue')} value={lang()} onChange={(l: Lang) => setLang(l)} options={LANGS.map((l) => ({ value: l, label: LANG_NAME[l] }))} />
    </Section>
  );
}

/** Jours affichés du lundi au dimanche ; valeurs comme Date.getDay (0 = dimanche). */
const WEEK = [1, 2, 3, 4, 5, 6, 0];

function Reminders() {
  const [settings, save] = useReminderSettings();
  const [permission, setPermission] = useState<ReminderPermission | null>(null);
  useEffect(() => {
    void reminderPermission().then(setPermission);
  }, []);
  if (!isNative) return null;

  const dayName = (d: number) => new Date(2026, 0, 4 + d).toLocaleDateString(locale(), { weekday: 'long' });
  const dayShort = (d: number) => new Date(2026, 0, 4 + d).toLocaleDateString(locale(), { weekday: 'narrow' });
  const time = `${String(settings.hour).padStart(2, '0')}:${String(settings.minute).padStart(2, '0')}`;

  const toggle = async () => {
    if (settings.enabled) return save({ ...settings, enabled: false });
    const ok = permission === 'granted' || (await askReminderPermission());
    setPermission(ok ? 'granted' : 'denied');
    if (ok) save({ ...settings, enabled: true });
  };

  return (
    <Section title={t('Rappels')}>
      <div className="grid gap-4 rounded-[18px] border border-line bg-card p-4">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="font-bold">{t('Me rappeler d’aller skater')}</div>
            <p className="text-sm text-ink-soft">{t('Une notif les jours choisis pour garder ta série. Rien ne quitte ton téléphone.')}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.enabled}
            aria-label={t('Me rappeler d’aller skater')}
            onClick={toggle}
            className={cx('relative h-8 w-13 shrink-0 rounded-full transition-colors', settings.enabled ? 'bg-ink' : 'bg-deep')}
          >
            <span
              aria-hidden
              className={cx('segment-thumb absolute top-1 left-1 h-6 w-6 rounded-full', settings.enabled ? 'bg-white' : 'bg-card-soft')}
              style={{ transform: settings.enabled ? 'translateX(20px)' : 'none' }}
            />
          </button>
        </div>
        {permission === 'denied' && (
          <p className="text-sm font-bold text-bad">{t('Notifications bloquées : autorise-les dans Réglages › TrickTrack.')}</p>
        )}
        {settings.enabled && (
          <>
            <div className="flex justify-between gap-1" role="group" aria-label={t('Jours')}>
              {WEEK.map((d) => {
                const on = settings.days.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    aria-label={dayName(d)}
                    onClick={() => save({ ...settings, days: on ? settings.days.filter((x) => x !== d) : [...settings.days, d] })}
                    className={cx('h-10 w-10 rounded-full text-sm font-bold uppercase', on ? 'bg-ink text-white' : 'border border-line bg-deep text-ink')}
                  >
                    {dayShort(d)}
                  </button>
                );
              })}
            </div>
            <label className="flex items-center justify-between gap-3">
              <span className="font-bold">{t('Heure')}</span>
              <input
                type="time"
                value={time}
                onChange={(e) => {
                  const [h, m] = e.target.value.split(':').map(Number);
                  if (Number.isFinite(h) && Number.isFinite(m)) save({ ...settings, hour: h, minute: m });
                }}
                className="num min-h-11 rounded-[12px] border border-line bg-card-soft px-3 text-base font-bold"
              />
            </label>
          </>
        )}
      </div>
    </Section>
  );
}

function About() {
  return (
    <Section title={t('À propos')}>
      <div className="grid gap-3 rounded-[18px] border border-line bg-card p-4">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-lg font-extrabold">TrickTrack</span>
          <span className="num text-sm font-bold text-ink-soft">v{__APP_VERSION__}</span>
        </div>
        <p className="text-ink-soft">{t('Ta progression en skate, essai par essai. Pas de compte, pas de pub, pas de pisteur : tout reste sur ton téléphone.')}</p>
        <p className="text-sm text-ink-soft">
          {t('Progression des tricks inspirée de « {guide} » de Braille Skateboarding. TrickTrack n’est pas affilié à Braille.', { guide: 'The Ultimate Trick Guide · Level 1 Foundations' })}
        </p>
        <p className="text-sm text-ink-soft">
          {t('Polices Inter et JetBrains Mono sous licence SIL OFL 1.1. Construit avec React, Dexie, Recharts et Capacitor (licences MIT).')}
        </p>
        <p className="text-sm text-ink-soft">© {new Date().getFullYear()} Mohamed Bekheira · {t('Code open source sous licence MIT.')}</p>
      </div>
    </Section>
  );
}
