// Punto de entrada de la aplicación de usuario.
import { translateError } from './core/errors.js';
import { supabase, q } from './supabase.js';
import { requireUser, logout } from './auth/auth.js';
import { h, icon, icons, brand, btn, toast, applyTheme, isoDay } from './core/ui.js';
import { createRouter } from './core/router.js';
import { state, updateProfile } from './core/state.js';
import { session } from './workout/session.js';
import { treadmill } from './bluetooth/treadmill.js';
import home from './views/home.js';
import exercise from './views/exercise.js';
import plan from './views/plan.js';
import progress from './views/progress.js';
import profile from './views/profile.js';
import settings from './views/settings.js';
import device from './views/device.js';
import notifications from './views/notifications.js';
import community from './community/community.js';

const root = document.querySelector('#app');
const NAV = [['home', 'Inicio', 'house'], ['exercise', 'Ejercicio', 'activity'], ['plan', 'Plan', 'calendar'], ['progress', 'Progreso', 'bar-chart-3'], ['profile', 'Perfil', 'user']];

async function start() {
  Object.assign(state, await requireUser());
  applyTheme(state.profile.theme);
  if (state.profile.suspended) {
    root.replaceChildren(h('div', { class: 'center-screen' }, brand('xl'), h('h2', {}, 'Cuenta suspendida'), h('p', {}, 'Contacta con el administrador.'), btn('Cerrar sesión', logout)));
    return;
  }
  const count = h('b', { class: 'count', hidden: true });
  const badge = async () => {
    const { count: n } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', state.user.id).is('read_at', null);
    count.textContent = n || ''; count.hidden = !n;
  };
  const link = ([route, label, ico]) => h('a', { href: '#' + route, 'data-route': route }, icon(ico), h('span', {}, label));
  const top = (route, ico, label, extra) => h('a', { href: '#' + route, class: 'icon-btn', 'data-route': route, title: label, 'aria-label': label }, icon(ico), extra);
  const outlet = h('main');
  root.replaceChildren(
    h('nav', { class: 'side' }, brand(), ...NAV.map(link), link(['community', 'Comunidad', 'users']), link(['device', 'Bluetooth', 'bluetooth']),
      state.profile.role === 'admin' && h('a', { href: 'admin.html' }, icon('shield'), h('span', {}, 'Administración'))),
    h('header', { class: 'top' }, brand(), h('span', { class: 'grow' }), top('community', 'users', 'Comunidad'), top('device', 'bluetooth', 'Bluetooth'),
      top('notifications', 'bell', 'Notificaciones', count), top('settings', 'settings', 'Configuración'),
      state.profile.role === 'admin' && h('a', { href: 'admin.html', class: 'icon-btn mobile-only', title: 'Administración' }, icon('shield'))),
    outlet, h('nav', { class: 'bottom' }, ...NAV.map(link)));
  const render = createRouter(outlet, { home, exercise, plan, progress, profile, community, settings, device, notifications }, { badge });
  await render();

  treadmill.addEventListener('lost', () => toast('Se perdió la conexión con la caminadora. La sesión queda en pausa.', 'error'));
  addEventListener('beforeunload', e => { if (session.status !== 'idle') e.preventDefault(); });
  updateProfile({ last_seen_at: new Date().toISOString() }).catch(() => {});
  session.flushPending(state.user.id);
  const poll = async () => { await supabase.rpc('create_reminders', { today: isoDay() }); await badge(); };
  poll(); setInterval(() => document.hidden || poll(), 60000);
}
start().catch(e => {
  console.error(e);
  if (e.message === 'Sin sesión') return;
  root.replaceChildren(h('div', { class: 'center-screen' }, brand('xl'), h('h2', {}, 'No se pudo abrir DECK RUN'),
    h('p', {}, 'Comprueba tu conexión y que sql/deck_run.sql esté ejecutado. Detalle: ' + translateError(e)), btn('Reintentar', () => location.reload()), btn('Cerrar sesión', logout, { variant: 'ghost' })));
  icons();
}).finally(() => { document.querySelector('.splash')?.remove(); icons(); });
