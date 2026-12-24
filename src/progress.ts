/**
 * Évolution des tricks : posés (libre + exam) et réussite en exam, séance par séance, et tendance
 * récente de chaque couple. Logique pure, tout part des tentatives et des posés libres.
 */
import { pairKey, type PairKey } from './stats';
import type { Attempt, Land, Stance, Trick } from './types';

const DAY = 86_400_000;

export interface TimelinePoint {
  sessionId: string;
  date: number;
  /** Fois posé dans la séance (libre + exam). */
  landed: number;
  /** Posés libres de la séance. */
  free: number;
  /** Essais d'exam et posés en exam. */
  attempts: number;
  examLanded: number;
  /** Réussite en exam (%), null sans exam dans la séance. */
  rate: number | null;
}

/** Une ligne par séance où le couple a été travaillé, dans l'ordre chronologique. */
export function pairTimeline(attempts: Attempt[], lands: Land[], trickId: string, stance: Stance): TimelinePoint[] {
  const by = new Map<string, TimelinePoint>();
  const row = (sessionId: string, ts: number) => {
    let p = by.get(sessionId);
    if (!p) by.set(sessionId, (p = { sessionId, date: ts, landed: 0, free: 0, attempts: 0, examLanded: 0, rate: null }));
    p.date = Math.min(p.date, ts);
    return p;
  };
  for (const a of attempts) {
    if (a.trickId !== trickId || a.stance !== stance) continue;
    const p = row(a.sessionId, a.timestamp);
    p.attempts++;
    if (a.landed) {
      p.examLanded++;
      p.landed++;
    }
  }
  for (const l of lands) {
    if (l.trickId !== trickId || l.stance !== stance) continue;
    const p = row(l.sessionId, l.timestamp);
    p.free++;
    p.landed++;
  }
  return [...by.values()]
    .map((p) => ({ ...p, rate: p.attempts ? Math.round((p.examLanded / p.attempts) * 100) : null }))
    .sort((a, b) => a.date - b.date);
}

export interface Trend {
  trickId: string;
  stance: Stance;
  trick: Trick;
  /** Fois posé depuis toujours. */
  total: number;
  /** Fois posé sur la période récente, et la période d'avant (même durée). */
  recent: number;
  previous: number;
  /** Séances où le couple a été travaillé. */
  sessions: number;
  lastAt: number;
}

/**
 * Tendance de chaque couple posé au moins une fois : posés sur les `days` derniers jours comparés
 * aux `days` d'avant. Du plus posé récemment au moins posé, puis le plus récent d'abord.
 */
export function trends(tricks: Trick[], attempts: Attempt[], lands: Land[], now: number, days = 30): Trend[] {
  const byId = new Map(tricks.filter((t) => !t.archived).map((t) => [t.id, t]));
  const from = now - days * DAY;
  const before = from - days * DAY;
  const out = new Map<PairKey, Trend & { ids: Set<string> }>();
  const add = (e: { trickId: string; stance: Stance; sessionId: string; timestamp: number }) => {
    const trick = byId.get(e.trickId);
    if (!trick || !trick.stances.includes(e.stance)) return;
    const k = pairKey(e.trickId, e.stance);
    let t = out.get(k);
    if (!t) out.set(k, (t = { trickId: e.trickId, stance: e.stance, trick, total: 0, recent: 0, previous: 0, sessions: 0, lastAt: 0, ids: new Set() }));
    t.total++;
    if (e.timestamp >= from) t.recent++;
    else if (e.timestamp >= before) t.previous++;
    t.ids.add(e.sessionId);
    t.lastAt = Math.max(t.lastAt, e.timestamp);
  };
  for (const a of attempts) if (a.landed) add(a);
  for (const l of lands) add(l);
  return [...out.values()]
    .map(({ ids, ...t }) => ({ ...t, sessions: ids.size }))
    .sort((a, b) => b.recent - a.recent || b.lastAt - a.lastAt);
}
