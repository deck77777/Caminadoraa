import { supabase, q, upload, removeFile } from '../supabase.js';
import { h, card, form, field, input, select, check, btn, run, toast, applyTheme } from '../core/ui.js';
import { state, uid, updateProfile } from '../core/state.js';
import * as auth from '../auth/auth.js';

export default async function settings(el, ctx) {
  const p = state.profile, n = p.notify_prefs;
  const image = (label, bucket, column) => field(label, h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', onchange: e => {
    const file = e.target.files[0];
    if (file) run(null, async () => { const old = p[column], path = await upload(bucket, uid(), file); await updateProfile({ [column]: path }); await removeFile(bucket, old); await ctx.reload(); }, 'Imagen actualizada');
  } }));
  let weight = ''; try { weight = localStorage.getItem('dr-weight') || ''; } catch {}
  el.append(card('Perfil', image('Foto de perfil', 'profiles', 'avatar_path'), image('Imagen de portada', 'covers', 'cover_path'),
      form([field('Nombre', input('full_name', { value: p.full_name, required: true, maxLength: 80 })),
        field('Nombre de usuario', input('username', { value: p.username, required: true, pattern: '[a-z0-9_.]{3,24}' })),
        field('Biografía', h('textarea', { name: 'bio', maxLength: 300, value: p.bio }))], 'Guardar perfil',
        async f => { await updateProfile(f); toast('Perfil guardado'); })),
    card('Preferencias y privacidad', form([
      field('Unidades de distancia', select('distance_unit', [['km', 'Kilómetros'], ['m', 'Metros'], ['mi', 'Millas']], p.distance_unit)),
      field('Tema', select('theme', [['dark', 'Oscuro'], ['light', 'Claro']], p.theme)),
      check('is_public', 'Perfil público (nombre, biografía y portada visibles; permite seguidores)', p.is_public),
      field('Privacidad predeterminada de publicaciones', select('default_visibility', [['private', 'Solo yo'], ['followers', 'Seguidores'], ['public', 'Comunidad']], p.default_visibility)),
      h('b', {}, 'Notificaciones'), check('reminders', 'Recordatorios', n.reminders), check('missions', 'Misiones', n.missions), check('workouts', 'Entrenamiento finalizado', n.workouts), check('social', 'Comunidad (me gusta, comentarios, seguidores)', n.social),
      field('Peso en kg para estimar calorías (opcional; se guarda solo en este navegador)', input('weight', { type: 'number', min: 20, max: 400, value: weight }))], 'Guardar preferencias',
      async f => {
        try { localStorage.setItem('dr-weight', f.weight); } catch {}
        await updateProfile({ distance_unit: f.distance_unit, theme: f.theme, is_public: !!f.is_public, default_visibility: f.default_visibility,
          notify_prefs: { reminders: !!f.reminders, missions: !!f.missions, workouts: !!f.workouts, social: !!f.social } });
        applyTheme(f.theme); toast('Preferencias guardadas');
      })),
    card('Correo', h('p', { class: 'muted' }, 'Actual: ' + state.user.email), form([field('Nuevo correo', input('email', { type: 'email', required: true }))], 'Cambiar correo',
      async (f, el) => { await auth.updateEmail(f.email); el.reset(); toast('Revisa tu correo para confirmar el cambio.'); })),
    card('Contraseña', form([field('Nueva contraseña', input('password', { type: 'password', required: true, autocomplete: 'new-password' })), field('Confirmar', input('confirm', { type: 'password', required: true, autocomplete: 'new-password' }))],
      'Cambiar contraseña', async (f, el) => { auth.checkPassword(f.password, f.confirm); await auth.updatePassword(f.password); el.reset(); toast('Contraseña actualizada'); })),
    card('Sesiones', h('p', { class: 'muted' }, 'Supabase no permite listar las sesiones desde el navegador, pero sí cerrar las de otros dispositivos.'),
      h('div', { class: 'row' }, btn('Cerrar otras sesiones', e => run(e.currentTarget, () => q(supabase.auth.signOut({ scope: 'others' })), 'Otras sesiones cerradas'), { variant: 'ghost' }),
        btn('Cerrar sesión', auth.logout, { variant: 'danger', ico: 'log-out' }))));
}
