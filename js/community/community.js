// Comunidad: publicaciones, likes, comentarios, seguidores y reportes.
import { supabase, q, upload, removeFile } from '../supabase.js';
import { h, btn, card, stat, empty, segmented, modal, form, field, input, select, avatar, secureImg, confirmBox, run, icons, fmtDate, fmtDistance, fmtTime } from '../core/ui.js';
import { state, uid, unit, history, publicProfiles } from '../core/state.js';

let tab = 'recent';
const PAGE = 20;

export default async function community(el, ctx) {
  const feed = h('div', { class: 'feed' });
  let offset = 0;
  const more = btn('Cargar más', e => run(e.currentTarget, load), { variant: 'ghost' });
  const following = new Set((await q(supabase.from('follows').select('followed_id').eq('follower_id', uid()))).map(f => f.followed_id));

  async function load() {
    let query = supabase.from('posts').select('*, likes(user_id), comments(count)').order('created_at', { ascending: false }).range(offset, offset + PAGE - 1);
    if (tab === 'mine') query = query.eq('user_id', uid());
    if (tab === 'following') query = query.in('user_id', [...following]);
    const posts = await q(query), people = await publicProfiles(posts.map(p => p.user_id));
    offset += posts.length; more.hidden = posts.length < PAGE;
    feed.append(...posts.map(p => postCard(p, people[p.user_id] || { username: 'usuario' })));
    if (!offset) feed.append(empty(tab === 'following' ? 'Aún no hay publicaciones de personas que sigues.' : 'Todavía no hay publicaciones.', 'users'));
    icons();
  }
  const refresh = async () => { offset = 0; feed.replaceChildren(); await load(); };

  function person(p) {
    const d = modal('@' + p.username, h('div', { class: 'row' }, avatar(p, 'big'), h('b', {}, p.full_name || p.username)),
      p.cover_path && secureImg('covers', p.cover_path, { class: 'cover wide' }),
      p.is_public ? h('p', {}, p.bio || 'Sin biografía.') : h('p', { class: 'muted' }, 'Este perfil es privado.'),
      p.id !== uid() && (p.is_public || following.has(p.id)) && btn(following.has(p.id) ? 'Dejar de seguir' : 'Seguir', e => run(e.currentTarget, async () => {
        if (following.has(p.id)) { await q(supabase.from('follows').delete().match({ follower_id: uid(), followed_id: p.id })); following.delete(p.id); }
        else { await q(supabase.from('follows').insert({ follower_id: uid(), followed_id: p.id })); following.add(p.id); }
        d.close(); await refresh();
      })));
  }

  function postCard(p, author) {
    const s = p.shared_stats;
    let liked = p.likes.some(l => l.user_id === uid()), likes = p.likes.length;
    const like = btn(String(likes), e => run(e.currentTarget, async () => {
      if (liked) await q(supabase.from('likes').delete().match({ post_id: p.id, user_id: uid() }));
      else await q(supabase.from('likes').insert({ post_id: p.id, user_id: uid() }));
      liked = !liked; likes += liked ? 1 : -1;
      like.classList.toggle('liked', liked); like.querySelector('span').textContent = likes;
    }), { variant: 'ghost' + (liked ? ' liked' : ''), ico: 'heart', title: 'Me gusta' });
    const node = h('article', { class: 'card post' },
      h('header', { class: 'row between' }, h('button', { type: 'button', class: 'author', onclick: () => person(author) }, avatar(author), h('b', {}, '@' + author.username)),
        h('small', { class: 'muted' }, fmtDate(p.created_at) + ' · ' + { public: 'Comunidad', followers: 'Seguidores', private: 'Solo yo' }[p.visibility])),
      p.body && h('p', {}, p.body), p.image_path && secureImg('posts', p.image_path, { class: 'cover' }),
      s && h('div', { class: 'grid three shared' }, stat(s.title, fmtDistance(s.distance_m, unit())), stat('Duración', fmtTime(s.duration_s)), stat('Origen', s.source === 'treadmill' ? 'Caminadora' : s.source === 'mixed' ? 'Mixto' : 'Manual')),
      h('div', { class: 'row' }, like, btn(String(p.comments[0]?.count ?? 0), () => comments(p), { variant: 'ghost', ico: 'message-circle', title: 'Comentarios' }),
        p.user_id === uid() ? btn('Eliminar', async () => {
          if (await confirmBox('¿Eliminar tu publicación?', 'Eliminar')) await run(null, async () => { await q(supabase.from('posts').delete().eq('id', p.id)); await removeFile('posts', p.image_path); node.remove(); }); }, { variant: 'ghost', ico: 'trash-2' })
          : btn('Reportar', () => report(p), { variant: 'ghost', ico: 'flag' })));
    return node;
  }

  async function comments(p) {
    const list = h('div');
    const paint = async () => {
      const cs = await q(supabase.from('comments').select('*').eq('post_id', p.id).order('created_at')), who = await publicProfiles(cs.map(c => c.user_id));
      list.replaceChildren(...(cs.length ? cs.map(c => h('div', { class: 'event' }, h('div', {}, h('b', {}, '@' + (who[c.user_id]?.username || 'usuario')), h('p', {}, c.body)),
        c.user_id === uid() && btn('Eliminar', async () => { if (await confirmBox('¿Eliminar comentario?', 'Eliminar')) await run(null, async () => { await q(supabase.from('comments').delete().eq('id', c.id)); await paint(); }); }, { variant: 'ghost' }))) : [empty('Sé el primero en comentar.', 'message-circle')]));
      icons();
    };
    modal('Comentarios', list, form([field('Tu comentario', input('body', { required: true, maxLength: 600 }))], 'Enviar', async (f, el) => {
      await q(supabase.from('comments').insert({ post_id: p.id, user_id: uid(), body: f.body })); el.reset(); await paint(); }));
    await run(null, paint);
  }
  const report = p => {
    const d = modal('Reportar publicación', form([field('Motivo', h('textarea', { name: 'reason', required: true, minLength: 3, maxLength: 500 }))], 'Enviar reporte',
      async f => { await q(supabase.from('reports').insert({ reporter_id: uid(), post_id: p.id, reason: f.reason })); d.close(); }));
  };
  const create = () => run(null, async () => {
    const rows = (await history()).slice(0, 20);
    const d = modal('Nueva publicación', form([
      field('Texto', h('textarea', { name: 'body', maxLength: 2000, rows: 4 })),
      field('Fotografía (opcional)', input('file', { type: 'file', accept: 'image/jpeg,image/png,image/webp' })),
      field('Compartir entrenamiento', select('history_id', [['', 'Ninguno'], ...rows.map(r => [r.id, `${fmtDate(r.started_at)} · ${r.title}`])], '')),
      field('Quién puede verlo', select('visibility', [['private', 'Solo yo'], ['followers', 'Seguidores'], ['public', 'Comunidad']], state.profile.default_visibility))],
      'Publicar', async (f, el) => {
        const file = el.file.files[0];
        if (!f.body.trim() && !file && !f.history_id) throw new Error('Escribe algo, añade una foto o un entrenamiento.');
        const image_path = file ? await upload('posts', uid(), file) : null;
        try { await q(supabase.from('posts').insert({ user_id: uid(), body: f.body.trim(), image_path, history_id: f.history_id || null, visibility: f.visibility })); }
        catch (e) { await removeFile('posts', image_path); throw e; }
        d.close(); await refresh();
      }));
  });
  el.append(h('div', { class: 'row between' }, btn('Publicar', create, { ico: 'plus', variant: 'primary liquid' })),
    segmented([['recent', 'Recientes'], ['following', 'Siguiendo'], ['mine', 'Mías']], tab, v => { tab = v; run(null, refresh); }), feed, more);
  await load();
}
