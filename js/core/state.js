// Estado compartido de la sesión de usuario y consultas comunes.
import { supabase, q } from '../supabase.js';
export const state = { user: null, profile: null };
export const unit = () => state.profile?.distance_unit || 'km';
export const uid = () => state.user.id;

export async function history() {
  const all = [];
  for (let from = 0; ; from += 1000) {
    const page = await q(supabase.from('workout_history').select('*').eq('user_id', uid()).order('started_at', { ascending: false }).range(from, from + 999));
    all.push(...page);
    if (page.length < 1000) return all;
  }
}
export async function updateProfile(patch) {
  state.profile = await q(supabase.from('profiles').update(patch).eq('id', uid()).select().single());
}
export async function publicProfiles(ids) {
  const list = ids.length ? await q(supabase.from('public_profiles').select('*').in('id', [...new Set(ids)])) : [];
  return Object.fromEntries(list.map(p => [p.id, p]));
}
export const goals = async () => (await q(supabase.from('workout_plans').select('*').eq('user_id', uid()).maybeSingle()))
  || { weekly_sessions: 3, weekly_minutes: 90, weekly_distance_m: 5000 };
