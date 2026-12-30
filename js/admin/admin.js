// Panel administrativo. La interfaz se oculta aquí, pero la autorización real la imponen RLS y las funciones SQL.
import { supabase, q, upload, removeFile } from '../supabase.js';
import { requireUser } from '../auth/auth.js';
import { h, icon, icons, brand, btn, card, stat, empty, form, field, input, select, check, modal, confirmBox, run, applyTheme, fmtDate, fmtDistance, secureImg } from '../core/ui.js';
import { createRouter } from '../core/router.js';
import { publicProfiles } from '../core/state.js';

const rpc = (name, args) => q(supabase.rpc(name, args));
const row = (title, sub, ...actions) => h('div', { class: 'event' }, h('div', { class: 'grow' }, h('b', {}, title), h('small', { class: 'muted' }, sub)), h('div', { class: 'row' }, ...actions));
const danger = (label, message, fn) => btn(label, async () => { if (await confirmBox(message, label)) await run(null, fn); }, { variant: 'danger' });

async function dashboard(el) {
  const s = await rpc('admin_stats'), logs = await q(supabase.from('admin_logs').select('*').order('created_at', { ascending: false }).limit(20));
  el.append(h('div', { class: 'grid three' }, stat('Usuarios registrados', s.users), stat('Activos (30 días)', s.active), stat('Entrenamientos', s.workouts),
    stat('Distancia total', fmtDistance(s.distance_m)), stat('Publicaciones', s.posts)),
    card('Actividad reciente', s.recent.length ? s.recent.map(r => row(`@${r.username} · ${r.title}`, `${fmtDate(r.started_at)} · ${fmtDistance(r.distance_m)}`)) : empty('Sin actividad.')),
    card('Registro de acciones administrativas', logs.length ? logs.map(l => row(l.action.replace(/^insert /, 'Creó en ').replace(/^update /, 'Actualizó en ').replace(/^delete /, 'Eliminó de ').replace(/training_videos/, 'vídeos').replace(/workouts/, 'entrenamientos').replace(/reports/, 'reportes').replace(/posts/, 'publicaciones').replace(/comments/, 'comentarios'), `${new Date(l.created_at).toLocaleString('es')} · ${l.target || ''}`)) : empty('Sin acciones registradas.')));
}

async function users(el, ctx) {
  const list = h('div');
  const load = async search => {
    const data = await rpc('admin_list_users', { search });
    list.replaceChildren(...(data.length ? data.map(u => row(`${u.full_name || u.username} (@${u.username})`, `${u.email} · ${u.role === 'admin' ? 'Administrador' : 'Usuario'}${u.suspended ? ' · SUSPENDIDO' : ''} · ${fmtDate(u.created_at)}`,
      btn('Ver', () => run(null, () => view(u)), { variant: 'ghost' }),
      btn(u.suspended ? 'Reactivar' : 'Suspender', async () => { if (await confirmBox(`¿${u.suspended ? 'Reactivar' : 'Suspender'} a @${u.username}?`)) await run(null, async () => { await rpc('admin_set_user', { target: u.id, new_suspended: !u.suspended }); await load(search); }); }, { variant: 'ghost' }),
      btn(u.role === 'admin' ? 'Quitar admin' : 'Hacer admin', async () => { if (await confirmBox(`¿Cambiar el rol de @${u.username}?`)) await run(null, async () => { await rpc('admin_set_user', { target: u.id, new_role: u.role === 'admin' ? 'user' : 'admin' }); await load(search); }); }, { variant: 'ghost' }),
      danger('Eliminar', `Se borrarán la cuenta, datos y archivos de @${u.username}. No se puede deshacer.`, async () => {
        const { error } = await supabase.functions.invoke('admin-delete-user', { body: { target: u.id } });
        if (error) throw new Error('No se pudo eliminar. Comprueba que la función admin-delete-user está desplegada.');
        await load(search);
      }))) : [empty('Sin resultados.', 'search')]));
    icons();
  };
  async function view(u) {
    const [p, hist] = await Promise.all([q(supabase.from('profiles').select('username,full_name,bio,is_public,last_seen_at').eq('id', u.id).single()),
      q(supabase.from('workout_history').select('*').eq('user_id', u.id).order('started_at', { ascending: false }).limit(50))]);
    modal('@' + p.username, h('p', {}, p.full_name), h('p', {}, p.bio), h('p', { class: 'muted' }, `Última actividad: ${fmtDate(p.last_seen_at)}`),
      ...(hist.length ? hist.map(r => row(r.title, `${fmtDate(r.started_at)} · ${fmtDistance(r.distance_m)}`)) : [empty('Sin entrenamientos.')]));
  }
  el.append(form([field('Buscar por nombre, usuario o correo', input('search', { type: 'search' }))], 'Buscar', f => load(f.search.trim())), card(null, list));
  await load('');
}

async function workouts(el, ctx) {
  const list = await q(supabase.from('workouts').select('*, training_videos(*)').order('created_at', { ascending: false }));
  const videoOf = w => Array.isArray(w.training_videos) ? w.training_videos[0] : w.training_videos;
  function edit(w = {}) {
    const d = modal(w.id ? 'Editar entrenamiento' : 'Nuevo entrenamiento', form([
      field('Nombre', input('title', { required: true, minLength: 3, maxLength: 100, value: w.title || '' })),
      field('Descripción', h('textarea', { name: 'description', rows: 3, value: w.description || '' })),
      h('div', { class: 'grid two' }, field('Duración (min)', input('duration_min', { type: 'number', min: 1, max: 300, required: true, value: w.duration_min || 30 })),
        field('Dificultad', select('difficulty', [['principiante', 'Principiante'], ['intermedio', 'Intermedio'], ['avanzado', 'Avanzado']], w.difficulty)),
        field('Categoría', input('category', { required: true, value: w.category || 'General' })),
        field('Velocidad (km/h)', input('speed_kmh', { type: 'number', step: '0.1', min: 0, max: 25, value: w.speed_kmh ?? '' })),
        field('Inclinación (%)', input('incline_pct', { type: 'number', step: '0.1', min: -6, max: 40, value: w.incline_pct ?? '' }))),
      field('Portada', input('cover', { type: 'file', accept: 'image/jpeg,image/png,image/webp' })),
      field('Vídeo MP4/WebM (máx. 50 MB)', input('video', { type: 'file', accept: 'video/mp4,video/webm' })),
      field('…o enlace HTTPS directo a un .mp4', input('external_url', { type: 'url', value: videoOf(w)?.external_url || '' })),
      check('published', 'Publicado', w.published ?? true)],
      'Guardar', async (f, el) => {
        const cover = el.cover.files[0], video = el.video.files[0];
        const data = { title: f.title, description: f.description, duration_min: +f.duration_min, difficulty: f.difficulty, category: f.category,
          speed_kmh: f.speed_kmh || null, incline_pct: f.incline_pct || null, published: !!f.published };
        if (cover) data.cover_path = await upload('covers', 'workouts', cover);
        const saved = await q(w.id ? supabase.from('workouts').update(data).eq('id', w.id).select().single() : supabase.from('workouts').insert(data).select().single());
        w.id = saved.id; // evita duplicados si falla el vídeo y se reintenta
        if (cover) await removeFile('covers', w.cover_path);
        const old = videoOf(w);
        if (video || (f.external_url && f.external_url !== old?.external_url)) {
          const storage_path = video ? await upload('training-videos', 'workouts', video, { video: true }) : null;
          await q(supabase.from('training_videos').upsert({ workout_id: w.id, storage_path, external_url: video ? null : f.external_url }, { onConflict: 'workout_id' }));
          await removeFile('training-videos', old?.storage_path);
        }
        d.close(); await ctx.reload();
      }));
  }
  el.append(h('div', { class: 'row between' }, btn('Nuevo', () => edit(), { ico: 'plus', variant: 'primary liquid' })),
    ...(list.length ? list.map(w => row(w.title, `${w.category} · ${w.difficulty} · ${w.duration_min} min · ${w.published ? 'Publicado' : 'Oculto'} · ${videoOf(w) ? 'Con vídeo' : 'Sin vídeo'}`,
      btn('Editar', () => edit(w), { variant: 'ghost' }), danger('Eliminar', `¿Eliminar "${w.title}"?`, async () => {
        await q(supabase.from('workouts').delete().eq('id', w.id)); await removeFile('covers', w.cover_path); await removeFile('training-videos', videoOf(w)?.storage_path); await ctx.reload(); }))) : [empty('No hay entrenamientos.')]));
}

async function moderation(el, ctx) {
  const [reports, posts] = await Promise.all([q(supabase.from('reports').select('*').order('created_at', { ascending: false }).limit(100)),
    q(supabase.from('posts').select('*, comments(*)').order('created_at', { ascending: false }).limit(50))]);
  const who = await publicProfiles([...posts.map(p => p.user_id), ...posts.flatMap(p => p.comments.map(c => c.user_id)), ...reports.map(r => r.reporter_id)]);
  const name = id => '@' + (who[id]?.username || 'suspendido');
  const del = (table, id, image) => async () => { await q(supabase.from(table).delete().eq('id', id)); if (image) await removeFile('posts', image); await ctx.reload(); };
  const resolve = (r, status) => btn(status === 'resolved' ? 'Resolver' : 'Descartar', e => run(e.currentTarget, async () => {
    await q(supabase.from('reports').update({ status, resolved_at: new Date().toISOString(), resolved_by: (await supabase.auth.getUser()).data.user.id }).eq('id', r.id)); await ctx.reload(); }), { variant: 'ghost' });
  el.append(card('Reportes', reports.length ? reports.map(r => {
      const post = posts.find(p => p.id === r.post_id);
      return row(r.reason, `${name(r.reporter_id)} · ${fmtDate(r.created_at)} · ${{ open: 'Abierto', resolved: 'Resuelto', dismissed: 'Descartado' }[r.status]}${post ? ' · «' + post.body.slice(0, 80) + '»' : ''}`, r.status === 'open' && resolve(r, 'resolved'), r.status === 'open' && resolve(r, 'dismissed'),
        r.post_id && danger('Borrar publicación', '¿Borrar la publicación reportada?', del('posts', r.post_id, post?.image_path)));
    }) : empty('Sin reportes.', 'flag')),
    card('Publicaciones recientes', posts.length ? posts.map(p => h('div', {}, row(name(p.user_id), `${fmtDate(p.created_at)} · ${p.body}`, danger('Eliminar', '¿Eliminar publicación?', del('posts', p.id, p.image_path))),
      p.image_path && secureImg('posts', p.image_path, { class: 'thumb' }),
      p.comments.map(c => h('div', { class: 'indent' }, row(name(c.user_id), c.body, danger('Eliminar', '¿Eliminar comentario?', del('comments', c.id))))))) : empty('Sin publicaciones.')));
}

async function start() {
  const { profile } = await requireUser();
  applyTheme(profile.theme);
  const root = document.querySelector('#app');
  if (profile.role !== 'admin' || profile.suspended) return location.replace('app.html');
  const NAV = [['dashboard', 'Resumen', 'layout-dashboard'], ['users', 'Usuarios', 'users'], ['workouts', 'Entrenamientos', 'dumbbell'], ['moderation', 'Comunidad', 'shield-check']];
  const link = ([r, l, i]) => h('a', { href: '#' + r, 'data-route': r }, icon(i), h('span', {}, l));
  const outlet = h('main');
  root.replaceChildren(h('nav', { class: 'side' }, brand(), h('small', { class: 'muted' }, 'ADMINISTRACIÓN'), ...NAV.map(link), h('a', { href: 'app.html' }, icon('arrow-left'), h('span', {}, 'Volver a la app'))),
    h('header', { class: 'top' }, brand(), h('span', { class: 'grow' }), h('a', { href: 'app.html', class: 'icon-btn mobile-only', title: 'Volver' }, icon('arrow-left'))), outlet, h('nav', { class: 'bottom' }, ...NAV.map(link)));
  await createRouter(outlet, { dashboard, users, workouts, moderation })();
}
start().catch(e => console.error(e)).finally(() => { document.querySelector('.splash')?.remove(); icons(); });
