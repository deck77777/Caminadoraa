import { supabase, q, upload, removeFile } from '../supabase.js';
import { h, btn, card, stat, empty, form, field, input, modal, avatar, secureImg, confirmBox, run, fmtDate, fmtDistance, fmtTime } from '../core/ui.js';
import { state, uid, unit, history, updateProfile } from '../core/state.js';
import { totals } from '../stats/stats.js';
import { badges } from './plan.js';

export default async function profile(el, ctx) {
  const p = state.profile;
  const [rows, photos] = await Promise.all([history(), q(supabase.from('progress_photos').select('*').eq('user_id', uid()).order('taken_on', { ascending: false }))]);
  const t = totals(rows);
  const addPhoto = () => {
    const d = modal('Nueva foto de progreso', h('p', { class: 'muted' }, 'Solo tú puedes verla.'), form([
      field('Foto', input('file', { type: 'file', accept: 'image/jpeg,image/png,image/webp', required: true })),
      field('Nota (opcional)', input('note', { maxLength: 500 })),
      field('Peso en kg (opcional y privado)', input('weight_kg', { type: 'number', step: '0.1', min: 20, max: 400 }))],
      'Subir', async (f, el) => {
        const path = await upload('progress-photos', uid(), el.file.files[0]);
        await q(supabase.from('progress_photos').insert({ user_id: uid(), storage_path: path, note: f.note, weight_kg: f.weight_kg || null }));
        d.close(); await ctx.reload();
      }));
  };
  el.append(
    h('section', { class: 'card profile' }, p.cover_path ? secureImg('covers', p.cover_path, { class: 'cover wide' }) : h('div', { class: 'cover wide' }),
      h('div', { class: 'row' }, avatar(p, 'big'), h('div', {}, h('h1', {}, p.full_name || p.username), h('p', { class: 'muted' }, '@' + p.username + (p.is_public ? ' · Perfil público' : ' · Perfil privado')))),
      p.bio && h('p', {}, p.bio),
      h('div', { class: 'row' }, btn('Editar y ajustes', () => location.hash = '#settings', { ico: 'settings' }), btn('Mis publicaciones', () => location.hash = '#community', { variant: 'ghost' }))),
    h('div', { class: 'grid three' }, stat('Sesiones', t.sessions), stat('Distancia', fmtDistance(t.distance, unit())), stat('Tiempo', fmtTime(t.duration))),
    card('Logros', badges(rows)),
    card('Observaciones personales', h('p', { class: 'muted small' }, 'Privadas.'), form([h('textarea', { name: 'notes', maxLength: 2000, rows: 4, value: p.personal_notes })], 'Guardar notas',
      async f => { await updateProfile({ personal_notes: f.notes }); })),
    card('Fotos de progreso', btn('Añadir foto', addPhoto, { ico: 'camera', variant: 'ghost' }),
      photos.length ? h('div', { class: 'grid three' }, photos.map(ph => h('figure', {}, secureImg('progress-photos', ph.storage_path, { class: 'cover' }),
        h('figcaption', {}, `${fmtDate(ph.taken_on + 'T12:00')}${ph.weight_kg ? ' · ' + ph.weight_kg + ' kg' : ''} ${ph.note}`),
        btn('Eliminar', async () => { if (await confirmBox('¿Eliminar esta foto?', 'Eliminar')) await run(null, async () => {
          await q(supabase.from('progress_photos').delete().eq('id', ph.id)); await removeFile('progress-photos', ph.storage_path); await ctx.reload(); }); }, { variant: 'ghost' }))))
        : empty('Opcional: sube fotos solo si te resulta útil.', 'image')),
    card('Historial reciente', rows.length ? rows.slice(0, 5).map(r => h('p', {}, `${fmtDate(r.started_at)} · ${r.title} · ${fmtDistance(r.distance_m, unit())}`)) : empty('Sin entrenamientos.', 'activity'),
      btn('Ver todo', () => location.hash = '#progress', { variant: 'ghost' })));
}
