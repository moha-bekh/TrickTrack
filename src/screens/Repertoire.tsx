import { useState } from 'react';
import { actions } from '../actions';
import { BeltDot, Button, HeaderAction, Section, TopBar, cx } from '../components/ui';
import { useTricks } from '../hooks';
import { sortTricks } from '../stats';
import { Icon } from '../components/icons';
import { t, tn } from '../i18n';
import { go } from '../router';
import { BELTS, BELT_COLOR, BELT_LABEL, CATEGORIES, CATEGORY_LABEL, STANCES, STANCE_LABEL, STANCE_SHORT, type Belt, type Category, type Level, type Stance, type Trick } from '../types';

export function Repertoire() {
  const tricks = useTricks();
  const [showArchived, setShowArchived] = useState(false);
  if (!tricks) return null;
  const active = sortTricks(tricks.filter((t) => !t.archived));
  const archived = sortTricks(tricks.filter((t) => t.archived));

  const row = (trick: Trick) => (
    <li key={trick.id}>
      <a href={`#/tricks/${trick.id}`} className="flex min-h-14 items-center gap-3 py-2 active:bg-card-soft">
        <span className="num w-8 shrink-0 text-sm text-ink-soft">N{trick.level}</span>
        <BeltDot belt={trick.belt} />
        <span className="min-w-0 flex-1 truncate font-semibold">
          {trick.name}
          {trick.custom && <span className="eyebrow ml-2">{t('perso')}</span>}
        </span>
        <span className="num flex gap-1 text-xs">
          {STANCES.map((s) => (
            <span key={s} className={cx('flex h-6 w-6 items-center justify-center border', trick.stances.includes(s) ? 'border-ink' : 'border-dashed border-line text-faint')}>
              {STANCE_SHORT[s]}
            </span>
          ))}
        </span>
      </a>
    </li>
  );

  return (
    <div>
      <TopBar title={t('Répertoire')} meta={tn(active.length, '{n} trick', '{n} tricks')} right={<HeaderAction primary href="#/tricks/new"><Icon name="plus" size={18} />{t('Ajouter')}</HeaderAction>} />
      {CATEGORIES.map((c) => {
        const list = active.filter((t) => t.category === c);
        if (!list.length) return null;
        return (
          <Section key={c} title={CATEGORY_LABEL[c]}>
            <ul className="divide-y divide-line">{list.map(row)}</ul>
          </Section>
        );
      })}
      {archived.length > 0 && (
        <Section title={`${t('Archivés')} · ${archived.length}`} right={<button className="text-sm underline underline-offset-4" onClick={() => setShowArchived(!showArchived)}>{showArchived ? t('Masquer') : t('Afficher')}</button>}>
          {showArchived && <ul className="divide-y divide-line opacity-70">{archived.map(row)}</ul>}
        </Section>
      )}
    </div>
  );
}

export function TrickForm({ id }: { id?: string }) {
  const tricks = useTricks();
  if (!tricks) return null;
  const existing = id ? tricks.find((t) => t.id === id) : undefined;
  if (id && !existing) return <TopBar title={t('Trick introuvable')} backTo="/tricks" />;
  return <TrickFormInner key={id ?? 'new'} existing={existing} />;
}

function TrickFormInner({ existing }: { existing?: Trick }) {
  const [name, setName] = useState(existing?.name ?? '');
  const [category, setCategory] = useState<Category>(existing?.category ?? 'flat');
  const [level, setLevel] = useState<Level>(existing?.level ?? 1);
  const [belt, setBelt] = useState<Belt | undefined>(existing?.belt);
  const [stances, setStances] = useState<Stance[]>(existing?.stances ?? ['regular']);
  const [error, setError] = useState<string | null>(null);

  const toggleStance = (s: Stance) =>
    setStances((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : STANCES.filter((x) => cur.includes(x) || x === s)));

  const submit = async () => {
    if (!name.trim()) return setError(t('Donne un nom au trick.'));
    if (!stances.length) return setError(t('Choisis au moins une position.'));
    const removed = existing?.stances.filter((s) => !stances.includes(s)) ?? [];
    if (removed.length && !confirm(t('Retirer {list} ? Les tentatives restent enregistrées mais ne seront plus affichées.', { list: removed.map((s) => STANCE_LABEL[s]).join(', ') }))) return;
    const savedId = await actions.saveTrick({
      id: existing?.id,
      name: name.trim(),
      category,
      level,
      ...(belt ? { belt } : {}),
      stances,
      custom: existing?.custom ?? true,
      archived: existing?.archived ?? false,
    });
    go(existing ? `/tricks` : `/trick/${savedId}/${stances[0]}`);
  };

  const seg = (on: boolean) => cx('min-h-14 rounded-[13px] border px-1 text-sm font-bold', on ? 'border-ink bg-ink text-white' : 'border-line bg-card');

  return (
    <div>
      <TopBar title={existing ? t('Modifier le trick') : t('Nouveau trick')} backTo="/tricks" />
      <div className="grid gap-6 px-4 py-6">
        <label className="grid gap-2">
          <span className="eyebrow">{t('Nom')}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Ex. Tre flip')} className="h-16 rounded-[14px] border-2 border-line bg-card px-4 text-xl font-bold outline-none placeholder:text-faint focus:border-ink" />
        </label>
        <fieldset className="grid gap-2">
          <legend className="eyebrow mb-2">{t('Catégorie')}</legend>
          <div className="grid grid-cols-4 gap-1">
            {CATEGORIES.map((c) => (
              <button key={c} type="button" className={seg(category === c)} onClick={() => setCategory(c)}>{CATEGORY_LABEL[c]}</button>
            ))}
          </div>
        </fieldset>
        <fieldset className="grid gap-2">
          <legend className="eyebrow mb-2">{t('Niveau (ordre de progression)')}</legend>
          <div className="grid grid-cols-4 gap-1">
            {([1, 2, 3, 4] as Level[]).map((l) => (
              <button key={l} type="button" className={cx(seg(level === l), 'num text-lg')} onClick={() => setLevel(l)}>{l}</button>
            ))}
          </div>
        </fieldset>
        <fieldset className="grid gap-2">
          <legend className="eyebrow mb-2">{t('Médaille (facultatif)')}</legend>
          <div className="grid grid-cols-4 gap-1.5">
            <button type="button" aria-pressed={!belt} className={seg(!belt)} onClick={() => setBelt(undefined)}>{t('Aucune')}</button>
            {BELTS.map((b) => (
              <button key={b} type="button" aria-pressed={belt === b} className={cx(seg(belt === b), 'flex items-center justify-center gap-1.5 normal-case')} onClick={() => setBelt(b)}>
                <span className="inline-block h-3 w-3 rounded-full border-[1.5px] border-current" style={{ background: BELT_COLOR[b] }} />
                {BELT_LABEL[b]}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="grid gap-2">
          <legend className="eyebrow mb-2">{t('Positions applicables')}</legend>
          <div className="grid grid-cols-2 gap-1">
            {STANCES.map((s) => (
              <button key={s} type="button" aria-pressed={stances.includes(s)} className={seg(stances.includes(s))} onClick={() => toggleStance(s)}>
                <span className="inline-flex items-center gap-1.5">{stances.includes(s) && <Icon name="check" size={16} />}{STANCE_LABEL[s]}</span>
              </button>
            ))}
          </div>
        </fieldset>
        {error && <p className="font-bold text-missed">{error}</p>}
        <Button variant="primary" big onClick={submit}>{t('Enregistrer')}</Button>
        {existing && (
          <Button
            onClick={async () => {
              await actions.setArchived(existing.id, !existing.archived);
              go('/tricks');
            }}
          >
            {existing.archived ? t('Désarchiver') : t('Archiver')}
          </Button>
        )}
        {existing && !existing.archived && <p className="text-sm text-ink-soft">{t('Archiver masque le trick de la grille sans effacer son historique.')}</p>}
      </div>
    </div>
  );
}
