import { supabase, q } from '../supabase.js';
import { h, btn, empty, run, fmtDate, icon } from '../core/ui.js';
import { uid } from '../core/state.js';

const ICON = { reminder: 'alarm-clock', mission: 'target', workout: 'check-circle', comment: 'message-circle', follow: 'user-plus', like: 'heart' };
export default async function notifications(el, ctx) {
  const list = await q(supabase.from('notifications').select('*').eq('user_id', uid()).order('created_at', { ascending: false }).limit(60));
  const mark = filter => run(null, async () => { await q(filter(supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', uid()))); await ctx.reload(); await ctx.badge(); });
  el.append(h('div', { class: 'row between' }, list.some(n => !n.read_at) && btn('Marcar todas como leídas', () => mark(x => x.is('read_at', null)), { variant: 'ghost' })),
    ...(list.length ? list.map(n => h('div', { class: 'event' + (n.read_at ? '' : ' unread') }, icon(ICON[n.type]), h('div', { class: 'grow' }, h('p', {}, n.message), h('small', { class: 'muted' }, fmtDate(n.created_at))),
      !n.read_at && btn('Leída', () => mark(x => x.eq('id', n.id)), { variant: 'ghost' }))) : [empty('No tienes notificaciones.', 'bell-off')]));
}
