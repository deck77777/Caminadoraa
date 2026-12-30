import { h, card, stat, empty, segmented, chart, icons, fmtDistance, fmtTime, fmtSpeed, fmtIncline, fmtDate, btn, confirmBox, run } from '../core/ui.js';
import { supabase, q } from '../supabase.js';
import { unit, history } from '../core/state.js';
import { totals, buckets } from '../stats/stats.js';
import { summary } from './exercise.js';

export default async function progress(el, ctx) {
  const rows = await history();
  if (!rows.length) return el.append(empty('Cuando guardes tu primer entrenamiento verás aquí tus estadísticas.', 'line-chart'));
  const body = h('div');
  const paint = view => {
    const b = buckets(rows, view), t = view === 'all' ? totals(rows) : b.reduce((a, x) => ({ sessions: a.sessions + x.sessions }), { sessions: 0 });
    const from = view === 'all' ? rows : rows.slice(0, t.sessions), s = totals(from);
    const labels = b.map(x => x.label), k = unit() === 'mi' ? 1609.344 : unit() === 'm' ? 1 : 1000;
    body.replaceChildren(
      h('p', { class: 'muted' }, { day: 'Últimos 14 días', week: 'Últimas 12 semanas', month: 'Últimos 12 meses', all: 'Todo el historial' }[view]),
      h('div', { class: 'grid three' }, stat('Distancia', fmtDistance(s.distance, unit())), stat('Tiempo activo', fmtTime(s.duration)), stat('Sesiones', s.sessions),
        stat('Distancia media', fmtDistance(s.avgDistance, unit())), stat('Velocidad media', fmtSpeed(s.avgSpeed, unit())), stat('Inclinación media', fmtIncline(s.avgIncline))),
      h('div', { class: 'grid two' }, card(`Distancia (${unit()})`, chart('bar', labels, [{ label: 'Distancia', data: b.map(x => +(x.distance / k).toFixed(2)) }])),
        card('Minutos de actividad', chart('line', labels, [{ label: 'Minutos', data: b.map(x => Math.round(x.duration / 60)), borderColor: '#20C997' }])),
        card('Evolución de velocidad media (km/h)', chart('line', labels, [{ label: 'km/h', data: b.map(x => +x.avgSpeed.toFixed(1)) }])),
        card('Sesiones', chart('bar', labels, [{ label: 'Sesiones', data: b.map(x => x.sessions) }]))));
    icons();
  };
  const detail = r => async () => run(null, async () => summary({ row: r, metrics: await q(supabase.from('workout_metrics').select('*').eq('history_id', r.id).order('t_s')) }));
  el.append(segmented([['day', 'Diario'], ['week', 'Semanal'], ['month', 'Mensual'], ['all', 'Histórico']], 'week', paint), body,
    card('Historial', rows.slice(0, 50).map(r => h('div', { class: 'event' }, h('div', {}, h('b', {}, r.title), h('small', { class: 'muted' }, `${fmtDate(r.started_at)} · ${fmtDistance(r.distance_m, unit())} · ${fmtTime(r.duration_s)}`)),
      h('div', { class: 'row' }, btn('Ver', detail(r), { variant: 'ghost' }), btn('Eliminar', async () => {
        if (await confirmBox('¿Eliminar este entrenamiento de forma permanente?', 'Eliminar')) await run(null, async () => { await q(supabase.from('workout_history').delete().eq('id', r.id)); await ctx.reload(); }); }, { variant: 'ghost' }))))));
  paint('week');
}
