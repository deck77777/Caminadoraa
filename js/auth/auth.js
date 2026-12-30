// Servicio de autenticación (Supabase Auth).
import { supabase, q } from '../supabase.js';

const pageUrl = (suffix = '') => new URL('index.html' + suffix, location.href).href;

export async function register({ full_name, username, email, password, confirm, terms }) {
  username = username.trim().toLowerCase();
  if (full_name.trim().length < 2) throw new Error('Escribe tu nombre.');
  if (!/^[a-z0-9_.]{3,24}$/.test(username)) throw new Error('Usuario: 3-24 caracteres (a-z, 0-9, _ y .).');
  checkPassword(password, confirm);
  if (!terms) throw new Error('Debes aceptar los términos.');
  if (!await q(supabase.rpc('username_available', { name: username }))) throw new Error('Ese nombre de usuario ya está en uso.');
  return q(supabase.auth.signUp({ email, password, options: { data: { username, full_name: full_name.trim() }, emailRedirectTo: pageUrl() } }));
}
export function checkPassword(password, confirm) {
  if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/\d/.test(password)) throw new Error('La contraseña necesita 8 caracteres, con letras y números.');
  if (password !== confirm) throw new Error('Las contraseñas no coinciden.');
}
export const login = ({ email, password }) => q(supabase.auth.signInWithPassword({ email, password }));
export const logout = async () => { await supabase.auth.signOut({ scope: 'local' }); location.replace('index.html'); };
export const sendRecovery = email => q(supabase.auth.resetPasswordForEmail(email, { redirectTo: pageUrl('?recovery=1') }));
export const resendConfirmation = email => q(supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: pageUrl() } }));
export const updatePassword = password => q(supabase.auth.updateUser({ password }));
export const updateEmail = email => q(supabase.auth.updateUser({ email }, { emailRedirectTo: pageUrl() }));

/** Protege una página privada. La protección real de los datos la hace RLS. */
export async function requireUser() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { location.replace('index.html'); throw new Error('Sin sesión'); }
  const profile = await q(supabase.from('profiles').select('*').eq('id', session.user.id).single());
  supabase.auth.onAuthStateChange(evt => { if (evt === 'SIGNED_OUT') location.replace('index.html'); });
  return { user: session.user, profile };
}
