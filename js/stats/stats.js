// Cálculos puros sobre el historial real de Supabase.
import { isoDay } from '../core/date.js';

export function totals(rows) {
  const n = rows.length, sum = k => rows.reduce((a, r) => a + Number(r[k] || 0), 0);
  const duration = sum('duration_s'), distance = sum('distance_m');
  return { sessions: n, duration, distance, avgDistance: n ? distance / n : 0,
    avgSpeed: duration ? distance / duration * 3.6 : 0,
    avgIncline: duration ? rows.reduce((a, r) => a + Number(r.avg_incline || 0) * r.duration_s, 0) / duration : 0 };
}
export function weekStart(d = new Date()) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - (x.getDay() + 6) % 7);
  return x;
}
/** Agrupa por día (14), semana (12), mes (12) o todo el histórico. */
export function buckets(rows, view, now = new Date()) {
  const key = { day: d => isoDay(d), week: d => isoDay(weekStart(d)), month: d => isoDay(d).slice(0, 7), all: d => isoDay(d).slice(0, 7) }[view];
  const keys = [];
  if (view === 'all') {
    const first = rows.length ? new Date(Math.min(...rows.map(r => new Date(r.started_at)))) : now;
    for (let d = new Date(first.getFullYear(), first.getMonth(), 1); d <= now; d.setMonth(d.getMonth() + 1)) keys.push(key(d));
  } else {
    for (let i = (view === 'day' ? 13 : 11); i >= 0; i--) {
      const d = view === 'month' ? new Date(now.getFullYear(), now.getMonth() - i, 1)
        : new Date(now.getFullYear(), now.getMonth(), now.getDate() - i * (view === 'week' ? 7 : 1));
      keys.push(key(d));
    }
  }
  return keys.map(k => ({ label: k.length === 7 ? k : k.slice(8) + '/' + k.slice(5, 7), ...totals(rows.filter(r => key(new Date(r.started_at)) === k)) }));
}
/** Días consecutivos con actividad hasta hoy (o ayer). */
export function streak(rows, now = new Date()) {
  const days = new Set(rows.map(r => isoDay(new Date(r.started_at))));
  const d = new Date(now);
  if (!days.has(isoDay(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(isoDay(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
export function achievements(rows) {
  const t = totals(rows);
  const weeks = {};
  for (const r of rows) (weeks[isoDay(weekStart(new Date(r.started_at)))] ??= new Set()).add(isoDay(new Date(r.started_at)));
  const bestWeek = Math.max(0, ...Object.values(weeks).map(s => s.size));
  const best = longestStreak(rows);
  return [
    ['Primer entrenamiento', 'flag', t.sessions, 1], ['Primera semana activa', 'calendar-check', bestWeek, 3],
    ['10 km acumulados', 'map', t.distance / 1000, 10], ['100 km acumulados', 'mountain', t.distance / 1000, 100],
    ['Constancia: 7 días', 'flame', best, 7], ['10 entrenamientos', 'medal', t.sessions, 10],
    ['50 entrenamientos', 'trophy', t.sessions, 50], ['10 horas en movimiento', 'timer', t.duration / 3600, 10]
  ].map(([name, ico, value, goal]) => ({ name, ico, value: Math.min(value, goal), goal, done: value >= goal }));
}
function longestStreak(rows) {
  const days = [...new Set(rows.map(r => isoDay(new Date(r.started_at))))].sort();
  let best = 0, cur = 0, prev;
  for (const k of days) {
    const t = Date.parse(k);
    cur = prev != null && t - prev === 86400000 ? cur + 1 : 1; prev = t; best = Math.max(best, cur);
  }
  return best;
}
