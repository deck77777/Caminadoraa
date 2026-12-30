import { supabase, q } from '../supabase.js';
import { h, btn, card, empty, segmented, modal, form, field, input, select, check, confirmBox, run, icons, icon, isoDay, fmtDate, fmtDistance } from '../core/ui.js';
import { uid, unit, history, goals } from '../core/state.js';
import { totals, weekStart, streak, achievements } from '../stats/stats.js';

let view = 'month', cursor = new Date(), selected = isoDay();

export default async function plan(el, ctx) {
  const [events, rows, goal] = await Promise.all([
    q(supabase.from('calendar_events').select('*').eq('user_id', uid()).order('event_date').order('event_time')), history(), goals()]);
  const reload = () => ctx.reload();
  const week = totals(rows.filter(r => new Date(r.started_at) >= weekStart()));
  const byDay = d => events.filter(e => e.event_date === d);

  const eventCard = e => h('div', { class: `event ${e.kind} ${e.status}` },
    h('div', {}, h('b', {}, e.title), h('small', { class: 'muted' }, `${fmtDate(e.event_date + 'T12:00')}${e.event_time ? ' · ' + e.event_time.slice(0, 5) : ''} · ${e.kind === 'rest' ? 'Descanso' : e.status === 'completed' ? 'Completada' : 'Pendiente'}`)),
    h('div', { class: 'row' }, e.kind === 'workout' && btn(e.status === 'completed' ? 'Reabrir' : 'Completar', ev => run(ev.currentTarget, async () => {
      await q(supabase.from('calendar_events').update({ status: e.status === 'completed' ? 'pending' : 'completed' }).eq('id', e.id)); await reload(); }), { variant: 'ghost' }),
      btn('Eliminar', async () => { if (await confirmBox('¿Eliminar esta actividad?', 'Eliminar')) await run(null, async () => { await q(supabase.from('calendar_events').delete().eq('id', e.id)); await reload(); }); }, { variant: 'ghost' })));

  const add = () => {
    const d = modal('Programar', form([field('Título', input('title', { required: true, maxLength: 100 })),
      field('Fecha', input('event_date', { type: 'date', required: true, value: selected })), field('Hora (opcional)', input('event_time', { type: 'time' })),
      field('Tipo', select('kind', [['workout', 'Entrenamiento'], ['rest', 'Día de descanso']], 'workout')), check('remind', 'Recordármelo', true)],
      'Guardar', async f => { await q(supabase.from('calendar_events').insert({ ...f, event_time: f.event_time || null, remind: !!f.remind, user_id: uid(), plan_id: goal.id ?? null })); selected = f.event_date; d.close(); await reload(); }));
  };
  const editGoals = () => {
    const d = modal('Mis objetivos semanales', form([
      field('Sesiones', input('weekly_sessions', { type: 'number', min: 1, max: 14, value: goal.weekly_sessions, required: true })),
      field('Minutos', input('weekly_minutes', { type: 'number', min: 10, max: 2000, value: goal.weekly_minutes, required: true })),
      field('Distancia (metros)', input('weekly_distance_m', { type: 'number', min: 0, max: 500000, value: goal.weekly_distance_m, required: true }))],
      'Guardar', async f => { await q(supabase.from('workout_plans').upsert({ user_id: uid(), weekly_sessions: +f.weekly_sessions, weekly_minutes: +f.weekly_minutes, weekly_distance_m: +f.weekly_distance_m }, { onConflict: 'user_id' })); d.close(); await reload(); }));
  };

  const calendar = h('div');
  const paint = () => {
    const chosen = new Date(selected + 'T12:00');
    let days, title;
    if (view === 'month') {
      const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1), start = weekStart(first);
      days = Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
      title = first.toLocaleDateString('es', { month: 'long', year: 'numeric' });
    } else if (view === 'week') {
      const start = weekStart(chosen);
      days = Array.from({ length: 7 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
      title = 'Semana del ' + fmtDate(start);
    } else { days = []; title = fmtDate(chosen, { weekday: 'long', day: 'numeric', month: 'long' }); }
    const move = n => {
      if (view === 'month') cursor = new Date(cursor.getFullYear(), cursor.getMonth() + n, 1);
      else { chosen.setDate(chosen.getDate() + n * (view === 'week' ? 7 : 1)); selected = isoDay(chosen); cursor = chosen; }
      paint();
    };
    const list = view === 'week' ? events.filter(e => days.some(d => isoDay(d) === e.event_date)) : byDay(selected);
    calendar.replaceChildren(
      h('div', { class: 'row between' }, btn('‹', () => move(-1), { variant: 'ghost round', title: 'Anterior' }), h('h3', { class: 'cap' }, title), btn('›', () => move(1), { variant: 'ghost round', title: 'Siguiente' })),
      days.length ? h('div', { class: 'calendar' }, ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map(x => h('span', { class: 'muted' }, x)), days.map(d => {
        const k = isoDay(d), evs = byDay(k), done = rows.some(r => isoDay(new Date(r.started_at)) === k) || evs.some(e => e.status === 'completed');
        return h('button', { type: 'button', class: ['day', k === selected && 'on', k === isoDay() && 'today', view === 'month' && d.getMonth() !== cursor.getMonth() && 'out', done && 'done', evs.some(e => e.kind === 'rest') && 'rest'].filter(Boolean).join(' '),
          onclick: () => { selected = k; paint(); } }, d.getDate(), evs.length ? h('i') : null);
      })) : '',
      list.length ? h('div', {}, list.map(eventCard)) : empty('Sin actividades.', 'calendar'));
    icons();
  };

  const mission = (label, value, target, text) => h('div', { class: 'mission' }, h('div', { class: 'row between' }, h('span', {}, label), h('b', {}, text)),
    h('div', { class: 'progress' }, h('i', { style: `width:${target ? Math.min(100, value / target * 100) : 100}%` })));
  const pending = events.filter(e => e.status === 'pending' && e.kind === 'workout' && e.event_date <= isoDay()).length;
  el.append(h('div', { class: 'row between' }, btn('Programar', add, { ico: 'plus', variant: 'primary liquid' })),
    segmented([['day', 'Diario'], ['week', 'Semanal'], ['month', 'Mensual']], view, v => { view = v; paint(); }),
    card(null, calendar),
    h('div', { class: 'grid two' },
      card('Misiones de la semana', mission('Sesiones', week.sessions, goal.weekly_sessions, `${week.sessions}/${goal.weekly_sessions}`),
        mission('Minutos', week.duration / 60, goal.weekly_minutes, `${Math.round(week.duration / 60)}/${goal.weekly_minutes}`),
        mission('Distancia', week.distance, goal.weekly_distance_m, `${fmtDistance(week.distance, unit())} / ${fmtDistance(goal.weekly_distance_m, unit())}`),
        btn('Cambiar objetivos', editGoals, { variant: 'ghost' })),
      card('Constancia', h('p', { class: 'huge' }, icon('flame'), ` ${streak(rows)} días de racha`), h('p', { class: 'muted' }, `Actividades pendientes hasta hoy: ${pending}`),
        h('p', { class: 'muted' }, 'Descansar también forma parte del plan.'))),
    card('Logros', badges(rows)));
  paint();
}
export const badges = rows => h('div', { class: 'badges' }, achievements(rows).map(a => h('div', { class: 'badge' + (a.done ? ' done' : '') }, icon(a.ico), h('span', {}, a.name), h('small', {}, a.done ? 'Conseguido' : `${Math.floor(a.value)}/${a.goal}`))));
