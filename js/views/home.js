import { supabase, q } from '../supabase.js';
import { h, btn, card, stat, empty, chart, fmtDistance, fmtTime, fmtSpeed, fmtIncline, fmtDate, isoDay } from '../core/ui.js';
import { state, unit, uid, history, goals } from '../core/state.js';
import { treadmill } from '../bluetooth/treadmill.js';
import { session } from '../workout/session.js';
import { totals, weekStart, buckets } from '../stats/stats.js';
import { connectFlow, statusChip } from './device.js';

export default async function home(el, ctx) {
  const [rows, goal, next] = await Promise.all([history(), goals(), q(supabase.from('calendar_events').select('*').eq('user_id', uid())
    .eq('status', 'pending').eq('kind', 'workout').gte('event_date', isoDay()).order('event_date').order('event_time').limit(1))]);
  const week = totals(rows.filter(r => new Date(r.started_at) >= weekStart()));
  const last = rows[0], days = buckets(rows, 'day').slice(-7), live = h('div', { class: 'grid four' });
  const paint = () => live.replaceChildren(
    stat('Velocidad', session.status !== 'idle' ? fmtSpeed(session.speed, unit()) : treadmill.data.speed != null ? fmtSpeed(treadmill.data.speed, unit()) : '—'),
    stat('Inclinación', session.status !== 'idle' ? fmtIncline(session.incline) : fmtIncline(treadmill.data.incline)),
    stat('Distancia acumulada', fmtDistance(totals(rows).distance + session.distance, unit())),
    stat('Tiempo de entrenamiento', fmtTime(totals(rows).duration + session.duration)));
  paint();
  ctx.on(session, 'tick', () => { paint(); window.lucide?.createIcons(); }); ctx.on(treadmill, 'data', paint);

  const hour = new Date().getHours();
  const ring = (label, value, target) => {
    const pct = target ? Math.min(100, Math.round(value / target * 100)) : 0;
    return h('div', { class: 'ring', style: `--p:${pct}` }, h('b', {}, pct + '%'), h('span', {}, label));
  };
  el.append(
    h('header', { class: 'hero' }, h('div', {},
      h('p', { class: 'muted' }, fmtDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long' })),
      h('h1', {}, `${hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches'}, ${state.profile.full_name.split(' ')[0] || state.profile.username}`)),
      h('div', { class: 'row' }, statusChip(ctx), btn('Conectar caminadora', e => connectFlow(e.currentTarget), { ico: 'bluetooth', variant: 'primary liquid' }))),
    live,
    card('Objetivo semanal', h('div', { class: 'rings' }, ring('Sesiones', week.sessions, goal.weekly_sessions),
      ring('Minutos', week.duration / 60, goal.weekly_minutes), ring('Distancia', week.distance, goal.weekly_distance_m))),
    h('div', { class: 'grid two' },
      card('Resumen semanal', h('div', { class: 'grid three' }, stat('Sesiones', week.sessions), stat('Distancia', fmtDistance(week.distance, unit())), stat('Tiempo', fmtTime(week.duration))),
        chart('bar', days.map(d => d.label), [{ label: 'Minutos', data: days.map(d => Math.round(d.duration / 60)) }], { mini: true })),
      card('Último entrenamiento', last ? h('div', {}, h('b', {}, last.title), h('p', { class: 'muted' }, fmtDate(last.started_at)),
        h('p', {}, `${fmtDistance(last.distance_m, unit())} · ${fmtTime(last.duration_s)}`)) : empty('Aún no has entrenado. Empieza en Ejercicio.', 'activity')),
      card('Próximo entrenamiento', next[0] ? h('div', {}, h('b', {}, next[0].title), h('p', { class: 'muted' }, fmtDate(next[0].event_date + 'T12:00') + (next[0].event_time ? ' · ' + next[0].event_time.slice(0, 5) : '')))
        : empty('Nada programado.', 'calendar'), btn('Abrir plan', () => location.hash = '#plan', { variant: 'ghost' })),
      card('Accesos rápidos', h('div', { class: 'grid two' }, [['#exercise', 'Entrenar', 'play'], ['#community', 'Comunidad', 'users'], ['#device', 'Bluetooth', 'bluetooth'], ['#progress', 'Progreso', 'line-chart']]
        .map(([to, label, ico]) => btn(label, () => location.hash = to, { variant: 'ghost', ico }))))));
}
