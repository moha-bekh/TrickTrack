import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EN } from './i18n.en';
import { setLang, t, tn } from './i18n';
import { BELT_LABEL, STANCE_LABEL } from './types';
import { STATUS_LABEL } from './rules';

/** Toutes les clés t('…'), tn(…, '…', '…') et labels({…}) du code de l'interface. */
function usedKeys(): Set<string> {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.tsx?$/.test(f) && !/\.test\.ts$|i18n|seed\.ts$/.test(f)) files.push(p);
    }
  };
  walk(join(__dirname));
  const keys = new Set<string>();
  for (const f of files) {
    const s = readFileSync(f, 'utf8');
    for (const m of s.matchAll(/\b(?:t|tr)\(\s*(['"])((?:\\.|(?!\1).)*)\1/g)) keys.add(m[2].replace(/\\'/g, "'"));
    for (const m of s.matchAll(/\btn\([^,]+,\s*(['"])((?:\\.|(?!\1).)*)\1,\s*(['"])((?:\\.|(?!\3).)*)\3/g)) {
      keys.add(m[2]);
      keys.add(m[4]);
    }
    for (const m of s.matchAll(/labels\(\{([^}]*)\}/g)) for (const v of m[1].matchAll(/:\s*'([^']*)'/g)) keys.add(v[1]);
    for (const m of s.matchAll(/label: '([^']+)', symbol/g)) keys.add(m[1]);
  }
  return keys;
}

describe('traductions', () => {
  it('chaque texte de l’interface a sa traduction anglaise', () => {
    const missing = [...usedKeys()].filter((k) => !(k in EN));
    expect(missing).toEqual([]);
  });

  it('les variables sont conservées dans chaque traduction', () => {
    const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    const broken = Object.entries(EN).filter(([fr, en]) => vars(fr).join() !== vars(en).join());
    expect(broken).toEqual([]);
  });

  it('bascule les libellés et le texte selon la langue', () => {
    setLang('en');
    expect(t('Démarrer une session')).toBe('Start a session');
    expect(STATUS_LABEL.acquired).toBe('Mastered');
    expect(BELT_LABEL.orange).toBe('Silver');
    expect(tn(3, '{n} essai', '{n} essais')).toBe('3 tries');
    setLang('fr');
    expect(BELT_LABEL.orange).toBe('Argent');
    expect(STANCE_LABEL.regular).toBe('Regular');
    expect(tn(1, '{n} essai', '{n} essais')).toBe('1 essai');
  });
});
