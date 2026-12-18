import { useState } from 'react';
import { ClipCompare } from '../components/ClipCompare';
import { Empty, TopBar, fmtTime } from '../components/ui';
import { defaultSelection, pickerOptions } from '../clipCompare';
import { useClips, useTricks } from '../hooks';
import { locale, t } from '../i18n';
import { STANCE_LABEL, type Clip, type Stance } from '../types';

/** Écran « Comparer » : deux clips d'un même couple trick × position, lus ensemble au ralenti. */
export function ClipCompareScreen({ trickId, stance }: { trickId: string; stance: Stance }) {
  const tricks = useTricks();
  const clips = useClips(trickId, stance);
  const [picked, setPicked] = useState<{ before: string; after: string } | null>(null);

  if (!tricks || !clips) return null;
  const trick = tricks.find((x) => x.id === trickId);
  const title = t('Comparer');
  const meta = trick ? `${trick.name} · ${STANCE_LABEL[stance]}` : undefined;

  // Choix courant, ou par défaut si un clip choisi a été supprimé entre-temps.
  const valid = picked && clips.some((c) => c.id === picked.before) && clips.some((c) => c.id === picked.after);
  const sel = valid ? picked : defaultSelection(clips);

  if (!sel) {
    return (
      <div>
        <TopBar title={title} meta={meta} backTo={true} />
        <div className="p-4">
          <Empty>{t('Il faut au moins deux clips de ce trick dans cette position pour comparer.')}</Empty>
        </div>
      </div>
    );
  }

  const byId = (id: string) => clips.find((c) => c.id === id)!;
  const options = pickerOptions(clips, sel.before, sel.after);

  return (
    <div>
      <TopBar title={title} meta={meta} backTo={true} />
      {clips.length > 2 && (
        <div className="grid grid-cols-2 gap-2 px-4 pt-1">
          <ClipSelect label={t('Avant')} value={sel.before} options={options.before} all={clips} onChange={(id) => setPicked({ ...sel, before: id })} />
          <ClipSelect label={t('Après')} value={sel.after} options={options.after} all={clips} onChange={(id) => setPicked({ ...sel, after: id })} />
        </div>
      )}
      <div className="px-4 pt-2 pb-4">
        <ClipCompare key={`${sel.before}|${sel.after}`} a={byId(sel.before)} b={byId(sel.after)} />
      </div>
    </div>
  );
}

function ClipSelect({
  label,
  value,
  options,
  all,
  onChange,
}: {
  label: string;
  value: string;
  options: Clip[];
  all: Clip[];
  onChange: (id: string) => void;
}) {
  // L'heure n'apparaît que si deux clips tombent le même jour.
  const sameDay = (c: Clip) => all.some((o) => o.id !== c.id && shortDate(o.createdAt) === shortDate(c.createdAt));
  return (
    <label className="grid min-w-0 gap-1">
      <span className="eyebrow px-1">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-12 w-full min-w-0 truncate rounded-[13px] border border-line bg-card pr-9 pl-3 text-[15px] font-bold text-ink"
      >
        {options.map((c) => (
          <option key={c.id} value={c.id}>
            {`${shortDate(c.createdAt)}${sameDay(c) ? ` · ${fmtTime(c.createdAt)}` : ''}`}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Date courte pour tenir dans un demi-écran : « 20 oct. 2026 ». */
const shortDate = (ts: number) => new Date(ts).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
