import { beforeAll, describe, expect, it } from 'vitest';
import { setLang } from './i18n';
import { DEFAULT_REMINDER, planReminders, weekStart, weekStreak, widgetSnapshot } from './streak';

// Jeudi 17 décembre 2026, 12:00 (heure locale).
beforeAll(() => setLang('en'));

const NOW = new Date(2026, 11, 17, 12, 0);
const day = (offset: number, hour = 15) => ({ startedAt: new Date(2026, 11, 17 + offset, hour).getTime() });

describe('série hebdomadaire', () => {
  it('la semaine commence le lundi', () => {
    expect(weekStart(NOW)).toEqual(new Date(2026, 11, 14));
    expect(weekStart(new Date(2026, 11, 20, 23))).toEqual(new Date(2026, 11, 14)); // dimanche
  });

  it('compte les semaines d’affilée avec au moins une session', () => {
    const s = weekStreak([day(0), day(-7), day(-8), day(-14)], NOW);
    expect(s).toMatchObject({ weeks: 3, safe: true, thisWeek: 1 });
  });

  it('une semaine encore vide ne casse pas la série avant la fin', () => {
    const s = weekStreak([day(-7), day(-14)], NOW);
    expect(s).toMatchObject({ weeks: 2, safe: false, thisWeek: 0 });
  });

  it('une semaine manquée remet à zéro, la meilleure série reste', () => {
    const s = weekStreak([day(-21), day(-28), day(-35)], NOW);
    expect(s.weeks).toBe(0);
    expect(s.best).toBe(3);
  });
});

describe('rappels', () => {
  const on = { ...DEFAULT_REMINDER, enabled: true, days: [0, 1, 2, 3, 4, 5, 6], hour: 18, minute: 0 };

  it('rien quand c’est désactivé ou sans jour', () => {
    expect(planReminders(DEFAULT_REMINDER, [], NOW, null)).toEqual([]);
    expect(planReminders({ ...on, days: [] }, [], NOW, null)).toEqual([]);
  });

  it('planifie les jours choisis sur 14 jours, à l’heure choisie', () => {
    const plan = planReminders({ ...on, days: [3, 6] }, [], NOW, null); // mercredi, samedi
    expect(plan.map((r) => r.at.getDay()).every((d) => d === 3 || d === 6)).toBe(true);
    expect(plan.every((r) => r.at.getHours() === 18 && r.at > NOW)).toBe(true);
    expect(plan).toHaveLength(4);
    expect(new Set(plan.map((r) => r.id)).size).toBe(plan.length);
  });

  it('reste silencieux aujourd’hui après une session', () => {
    const plan = planReminders(on, [day(0, 9)], NOW, null);
    expect(plan[0].at.getDate()).toBe(18);
  });

  it('protège la série quand la semaine est encore vide', () => {
    const plan = planReminders(on, [day(-7)], NOW, null);
    expect(plan[0].title).toBe('Keep your 1-week streak');
  });

  it('parle du prochain trick quand la semaine compte déjà', () => {
    const plan = planReminders(on, [day(-1), day(-7)], NOW, { name: 'Kickflip', stance: 'regular', score: 4 });
    expect(plan[0].title).toBe('Kickflip R is waiting');
    expect(plan[0].body).toContain('4/10');
  });
});

describe('widget', () => {
  it('résume série, prochain trick et médailles', () => {
    const w = widgetSnapshot([day(-1), day(-7)], NOW, { name: 'Ollie', stance: 'fakie', score: null }, { unlocked: 2, total: 7 });
    expect(w).toMatchObject({ streakWeeks: 2, safe: true, thisWeek: 1, nextName: 'Ollie F', nextScore: '–', medals: 2, medalsTotal: 7 });
    expect(w.statusLabel).toBe('1 session this week');
    // Lundi prochain : la série tient encore (la semaine passée compte), mais la nouvelle est à valider.
    expect(w.weekEndsAt).toBe(new Date(2026, 11, 21).getTime());
    expect(w.rollover).toMatchObject({ streakWeeks: 2, safe: false, statusLabel: 'Skate this week to keep it' });
  });
});
