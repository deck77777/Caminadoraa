// Comprobación de la instalación (solo lectura).
import { translateError } from './core/errors.js';
import { supabase } from './supabase.js';

const list = document.querySelector('#results');
function show(name, ok, detail = '') {
  const li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('b');
  a.textContent = name; b.textContent = (ok ? '✅ ' : '❌ ') + detail;
  li.append(a, b); list.append(li);
}

show('Contexto seguro (Bluetooth y ubicación)', window.isSecureContext);
show('Web Bluetooth en este navegador', !!navigator.bluetooth);
const logo = new Image();
logo.onload = () => show('Logotipo assets/logo.png', true);
logo.onerror = () => show('Logotipo assets/logo.png', false, 'falta');
logo.src = 'assets/logo.png';

const rpc = await supabase.rpc('username_available', { name: 'prueba_instalacion' });
show('Conexión y SQL ejecutado', !rpc.error, rpc.error ? translateError(rpc.error) : '');

const { data: { session } } = await supabase.auth.getSession();
if (!session) show('Tablas', false, 'inicia sesión y recarga');
else for (const t of ['profiles', 'workouts', 'workout_history', 'workout_metrics', 'workout_plans', 'calendar_events', 'progress_photos',
  'posts', 'comments', 'likes', 'follows', 'reports', 'training_videos', 'notifications', 'admin_logs']) {
  const { error } = await supabase.from(t).select('*', { head: true, count: 'exact' });
  show('Tabla ' + t, !error, error ? translateError(error) : '');
}
