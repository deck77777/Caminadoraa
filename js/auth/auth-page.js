// Pantallas de acceso, registro y recuperación.
import { translateError } from '../core/errors.js';
import { supabase } from '../supabase.js';
import * as auth from './auth.js';
import { h, icon, icons, brand, btn, field, input, form, check, toast, run, modal, applyTheme, savedTheme } from '../core/ui.js';

applyTheme(savedTheme());
const box = document.querySelector('#auth');
let recovering = new URLSearchParams(location.search).has('recovery') || location.hash.includes('type=recovery');

function password(name, label, autocomplete) {
  const i = input(name, { type: 'password', required: true, autocomplete, minLength: autocomplete === 'current-password' ? 1 : 8 });
  const eye = h('button', { type: 'button', class: 'icon-btn eye', 'aria-label': 'Mostrar u ocultar contraseña', onclick: () => {
    i.type = i.type === 'password' ? 'text' : 'password';
    eye.replaceChildren(icon(i.type === 'password' ? 'eye' : 'eye-off')); icons();
  } }, icon('eye'));
  return field(label, h('span', { class: 'pass' }, i, eye));
}
const email = () => field('Correo electrónico', input('email', { type: 'email', required: true, autocomplete: 'email' }));
const link = (label, fn) => h('button', { type: 'button', class: 'link', onclick: fn }, label);
const terms = () => modal('Términos y privacidad',
  h('p', {}, 'DECK RUN guarda tu cuenta, entrenamientos y el contenido que decidas subir, en Supabase. Tu perfil es privado por defecto y puedes borrar tus publicaciones y fotos.'),
  h('p', {}, 'La app no es un dispositivo médico. Consulta a un profesional antes de iniciar un programa de ejercicio y usa siempre la llave de seguridad de tu caminadora.'));

const views = {
  login: () => [h('h2', {}, 'Iniciar sesión'),
    form([email(), password('password', 'Contraseña', 'current-password')], 'Entrar', async d => { await auth.login(d); location.replace('app.html'); }),
    h('div', { class: 'row between' }, link('¿Olvidaste tu contraseña?', () => show('recover')), link('Crear cuenta', () => show('register')))],
  register: () => [h('h2', {}, 'Crear cuenta'),
    form([field('Nombre', input('full_name', { required: true, maxLength: 80, autocomplete: 'name' })),
      field('Nombre de usuario', input('username', { required: true, maxLength: 24, autocomplete: 'username' })), email(),
      password('password', 'Contraseña', 'new-password'), password('confirm', 'Confirmar contraseña', 'new-password'),
      h('div', { class: 'row' }, check('terms', 'Acepto los términos', false), link('Leer', terms))],
      'Registrarme', async d => {
        const res = await auth.register(d);
        if (res.session) return location.replace('app.html');
        show('confirm', d.email);
      }),
    link('Ya tengo cuenta', () => show('login'))],
  confirm: mail => [h('h2', {}, 'Revisa tu correo'), h('p', {}, `Enviamos un enlace de confirmación a ${mail}.`),
    btn('Reenviar correo', e => run(e.currentTarget, () => auth.resendConfirmation(mail), 'Correo reenviado'), { variant: 'ghost' }),
    link('Volver al inicio', () => show('login'))],
  recover: () => [h('h2', {}, 'Recuperar contraseña'),
    form([email()], 'Enviar enlace', async d => { await auth.sendRecovery(d.email); toast('Si el correo existe, recibirás un enlace.'); }),
    link('Volver', () => show('login'))],
  reset: () => [h('h2', {}, 'Nueva contraseña'),
    form([password('password', 'Contraseña', 'new-password'), password('confirm', 'Confirmar', 'new-password')], 'Guardar', async d => {
      auth.checkPassword(d.password, d.confirm); await auth.updatePassword(d.password); location.replace('app.html');
    })]
};
function show(name, arg) {
  box.replaceChildren(h('div', { class: 'auth-brand' }, brand('xl'), h('p', { class: 'slogan' }, 'TU ENTRENAMIENTO. TU PROGRESO. TU CAMINO.')), ...views[name](arg));
  icons();
}

supabase.auth.onAuthStateChange(evt => { if (evt === 'PASSWORD_RECOVERY') { recovering = true; show('reset'); } });
const { data: { session } } = await supabase.auth.getSession();
const linkError = new URLSearchParams(location.hash.slice(1)).get('error_description');
if (session && !recovering) location.replace('app.html');
else { show(recovering && session ? 'reset' : 'login'); if (linkError) toast(translateError({ message: linkError }), 'error'); }
document.querySelector('.splash')?.remove();
