import { supabase, q, signedUrl } from '../supabase.js';
import { h, btn, card, stat, empty, segmented, modal, secureImg, check, chart, confirmBox, toast, run, input, field,
  fmtDistance, fmtTime, fmtSpeed, fmtIncline, fmtDate, fmtClock, icons } from '../core/ui.js';
import { unit, uid } from '../core/state.js';
import { treadmill } from '../bluetooth/treadmill.js';
import { session } from '../workout/session.js';
import { createRoute } from '../maps/route.js';
import { statusChip, connectFlow } from './device.js';

let tab = 'manual';
const read = k => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

export default async function exercise(el, ctx) {
  if (session.status !== 'idle') tab = 'manual';
  const body = h('div');
  const local = [], flush = () => local.splice(0).forEach(fn => fn());
  const tabCtx = { ...ctx, cleanup: fn => local.push(fn), on: (t, type, fn) => { t.addEventListener(type, fn); local.push(() => t.removeEventListener(type, fn)); } };
  ctx.cleanup(flush);
  const show = async v => {
    tab = v; flush(); body.replaceChildren();
    await ({ manual, video }[v])(body, tabCtx, show); icons();
  };
  el.append(h('div', { class: 'row between' }, statusChip(ctx)),
    segmented([['manual', 'Entrenamiento manual'], ['video', 'Con vídeo']], tab, show), body);
  await show(tab);
}

async function video(el, ctx, show) {
  const list = await q(supabase.from('workouts').select('*, training_videos(*)').eq('published', true).order('created_at', { ascending: false }));
  if (!list.length) return el.append(empty('La biblioteca está vacía. Un administrador puede añadir entrenamientos.', 'video-off'));
  el.append(h('div', { class: 'grid three' }, list.map(w => h('article', { class: 'card media' },
    secureImg('covers', w.cover_path, { class: 'cover' }), h('h3', {}, w.title),
    h('p', { class: 'muted' }, `${w.duration_min} min · ${w.difficulty} · ${w.category}`),
    btn('Ver', () => open(w, ctx, show), { ico: 'play' })))));
}

async function open(w, ctx, show) {
  const v = Array.isArray(w.training_videos) ? w.training_videos[0] : w.training_videos;
  const src = v ? v.external_url || await signedUrl('training-videos', v.storage_path) : null;
  const d = modal(w.title,
    src ? h('video', { src, controls: true, playsInline: true }) : empty('Este entrenamiento aún no tiene vídeo.', 'video-off'),
    h('p', {}, w.description),
    h('div', { class: 'grid two' }, stat('Velocidad recomendada', fmtSpeed(w.speed_kmh, unit())), stat('Inclinación recomendada', fmtIncline(w.incline_pct))),
    h('p', { class: 'muted' }, treadmill.canControl ? 'Tu caminadora permite enviar estos valores.' : 'Sincronización no disponible: ajusta estos valores en la consola de la caminadora.'),
    h('div', { class: 'row' },
      btn('Enviar a la caminadora', e => run(e.currentTarget, async () => {
        if (!await confirmBox('La cinta puede cambiar de velocidad. ¿Estás sobre ella, sujeto y con la llave de seguridad puesta?', 'Enviar')) return;
        if (w.speed_kmh != null) await treadmill.setSpeed(Number(w.speed_kmh));
        if (w.incline_pct != null) await treadmill.setIncline(Number(w.incline_pct));
      }, 'Valores enviados'), { variant: 'ghost', disabled: !treadmill.canControl }),
      btn('Iniciar sesión de entrenamiento', () => {
        if (session.status !== 'idle') return toast('Ya hay una sesión en curso.', 'error');
        session.start(uid(), w); d.querySelector('video')?.play().catch(() => {}); toast('Sesión en marcha.');
      }),
      btn('Ver controles / finalizar', () => { d.close(); show('manual'); }, { variant: 'ghost' })));
}

async function manual(el, ctx) {
  const metrics = h('div', { class: 'grid four big' }), controls = h('div', { class: 'row center' }), adjust = h('div', { class: 'grid two' });
  const source = h('p', { class: 'muted center' }), bar = h('div', { class: 'progress' }, h('i'));
  const mapEl = h('div', { class: 'map' });
  let estimated = read('dr-map-manual') === '1', route;

  const stepper = (kind, label, step) => {
    const value = h('b');
    const change = async dir => {
      if (treadmill.canControl) {
        if (!sessionStorage.getItem('dr-safe')) {
          if (!await confirmBox('Vas a controlar la cinta desde la app. Súbete con precaución, sujétate y usa la llave de seguridad.', 'Entendido')) return;
          sessionStorage.setItem('dr-safe', '1');
        }
        const current = treadmill.data[kind] ?? treadmill.limits[kind].min;
        await run(null, () => kind === 'speed' ? treadmill.setSpeed(current + dir * step) : treadmill.setIncline(current + dir * step));
      } else session.setManual(kind, session[kind] + dir * step);
    };
    const minus = btn('−', () => change(-1), { variant: 'ghost round', title: 'Bajar ' + label }), plus = btn('+', () => change(1), { variant: 'ghost round', title: 'Subir ' + label });
    return { value, node: card(label, h('div', { class: 'stepper' }, minus, value, plus)), buttons: [minus, plus] };
  };
  const spd = stepper('speed', 'Velocidad', 0.5), inc = stepper('incline', 'Inclinación', 0.5);
  adjust.append(spd.node, inc.node);

  const paint = () => {
    metrics.replaceChildren(stat('Tiempo', fmtTime(session.duration)), stat('Distancia', fmtDistance(session.distance, unit())),
      stat('Velocidad', fmtSpeed(session.speed, unit())), stat('Inclinación', fmtIncline(session.incline)));
    spd.value.textContent = fmtSpeed(session.speed, unit()); inc.value.textContent = fmtIncline(session.incline);
    const locked = session.status === 'idle' || (session.live && !treadmill.canControl);
    [...spd.buttons, ...inc.buttons].forEach(b => b.disabled = locked);
    source.textContent = session.live ? (treadmill.canControl ? 'Datos y control reales de la caminadora.' : 'Datos reales de la caminadora. Ajusta desde su consola.')
      : 'Modo manual: indica lo que marca la consola. La distancia es una estimación y los botones NO mueven la cinta.';
    const m = estimated ? session.distance : session.treadmillDistance;
    route?.update(m); bar.firstChild.style.width = (m % 1000) / 10 + '%';
    progress.textContent = `Ruta virtual: ${fmtDistance(m, unit())} · vuelta ${Math.floor(m / 1000) + 1} (${Math.floor((m % 1000) / 10)} %)`;
  };
  const paintControls = () => {
    const s = session.status;
    const machine = async action => { if (treadmill.canControl) await run(null, () => treadmill[action]()); };
    controls.replaceChildren(...[
      s === 'idle' && btn('Iniciar', () => { session.start(uid()); paintControls(); }, { ico: 'play', variant: 'primary liquid xl' }),
      s === 'running' && btn('Pausar', async () => { await machine('pause'); session.pause(); paintControls(); }, { ico: 'pause', variant: 'ghost xl' }),
      s === 'paused' && btn('Reanudar', async () => { await machine('resume'); session.resume(); paintControls(); }, { ico: 'play', variant: 'primary xl' }),
      s !== 'idle' && btn('Finalizar', finish, { ico: 'square', variant: 'danger xl' }),
      treadmill.state !== 'connected' && btn('Conectar caminadora', e => connectFlow(e.currentTarget), { ico: 'bluetooth', variant: 'ghost' })].filter(Boolean));
    icons(); paint();
  };
  async function finish() {
    if (!await confirmBox('¿Finalizar y guardar el entrenamiento?', 'Finalizar')) return;
    if (session.duration < 5) { session.discard(); paintControls(); return toast('Sesión demasiado corta: no se guardó.', 'error'); }
    if (treadmill.canControl) await run(null, () => treadmill.pause());
    const result = await session.finish(Number(read('dr-weight')) || null);
    paintControls(); summary(result);
  }

  const progress = h('p', { class: 'muted' });
  const est = check('est', 'Avanzar también con distancia estimada (modo manual)', estimated);
  est.querySelector('input').onchange = e => { estimated = e.target.checked; write('dr-map-manual', estimated ? '1' : '0'); paint(); };
  el.append(metrics, source, controls, adjust, card('Recorrido virtual',
    h('p', { class: 'muted small' }, 'Circuito virtual de 1 km anclado a tu ubicación inicial. No es un desplazamiento GPS ni sigue calles. Avanza con la distancia informada por la caminadora.'),
    mapEl, bar, progress, est,
    h('div', { class: 'row' }, btn('Usar mi ubicación', e => run(e.currentTarget, () => route.locate()), { ico: 'map-pin', variant: 'ghost' }),
      btn('Centrar mapa', () => route?.center(), { ico: 'crosshair', variant: 'ghost' }))));
  route = createRoute(mapEl);
  if (!route) mapEl.replaceChildren(empty('No se pudo cargar el mapa.', 'map'));
  ctx.cleanup(() => route?.destroy());
  ctx.on(session, 'tick', paint); ctx.on(treadmill, 'state', paintControls); ctx.on(treadmill, 'data', paint);
  paintControls();
}

export function summary({ row, metrics, saved }) {
  let u = unit();
  const grid = h('div', { class: 'grid two' });
  const paint = () => grid.replaceChildren(...[
    ['Fecha', fmtDate(row.started_at)], ['Inicio', fmtClock(row.started_at)], ['Fin', fmtClock(row.ended_at)], ['Duración', fmtTime(row.duration_s)],
    ['Distancia', fmtDistance(row.distance_m, u)], ['Velocidad promedio', fmtSpeed(row.avg_speed, u)], ['Velocidad máxima', fmtSpeed(row.max_speed, u)],
    ['Inclinación promedio', fmtIncline(row.avg_incline)], ['Inclinación máxima', fmtIncline(row.max_incline)], ['Tiempo pausado', fmtTime(row.paused_s)],
    row.calories_est != null && ['Calorías (estimación orientativa)', row.calories_est + ' kcal'],
    ['Origen de los datos', { treadmill: 'Caminadora', manual: 'Manual (estimado)', mixed: 'Mixto' }[row.source]]].filter(Boolean).map(([a, b]) => stat(a, b)));
  paint();
  const labels = metrics.map(m => fmtTime(m.t_s));
  modal('Resumen del entrenamiento',
    saved === false && h('div', { class: 'notice warn' }, 'No se pudo guardar en Supabase. Queda en este navegador y se reintentará al volver a abrir la app.'),
    segmented([['km', 'Kilómetros'], ['m', 'Metros'], ['mi', 'Millas']], u, v => { u = v; paint(); }), grid,
    metrics.length > 1 ? h('div', {}, chart('line', labels, [{ label: 'Velocidad km/h', data: metrics.map(m => m.speed_kmh) }]),
      chart('line', labels, [{ label: 'Inclinación %', data: metrics.map(m => m.incline_pct), borderColor: '#20C997' }]))
      : empty('Sesión muy corta para graficar.', 'line-chart'));
}
