// Router por hash: cambia de vista sin recargar. Cada vista registra sus listeners en ctx para limpiarlos.
import { translateError } from './errors.js';
import { h, loader, empty, icons, btn } from './ui.js';

export function createRouter(outlet, routes, extra = {}) {
  let cleanups = [], token = 0;
  const flush = () => { cleanups.splice(0).forEach(f => f()); };
  async function render() {
    const name = location.hash.slice(1).split('?')[0], view = routes[name] || routes[Object.keys(routes)[0]];
    const mine = ++token;
    flush();
    document.querySelectorAll('dialog').forEach(d => d.close());
    document.querySelectorAll('[data-route]').forEach(a => a.classList.toggle('on', a.dataset.route === (routes[name] ? name : Object.keys(routes)[0])));
    const page = h('div', { class: 'page' }), wait = loader();
    outlet.replaceChildren(wait, page);
    const own = [];
    cleanups = own;
    const ctx = { ...extra, reload: render, cleanup: f => own.push(f),
      on: (target, type, fn) => { target.addEventListener(type, fn); own.push(() => target.removeEventListener(type, fn)); } };
    try {
      const res = await fetch(`pages/${routes[name] ? name : Object.keys(routes)[0]}.html`);
      if (!res.ok) throw new Error('No se encontró la pantalla.');
      page.innerHTML = await res.text(); // plantilla propia del proyecto, sin datos de usuario
      await view(page.querySelector('[data-content]'), ctx);
    }
    catch (e) {
      console.error(e);
      const missing = /does not exist|Could not find|schema cache/.test(e.message || '');
      page.append(empty(missing ? 'La base de datos no está configurada. Ejecuta sql/deck_run.sql en Supabase.' : 'No se pudo cargar. ' + translateError(e), 'alert-triangle'), btn('Reintentar', render));
    }
    if (mine !== token) return own.splice(0).forEach(f => f());
    wait.remove(); icons();
  }
  addEventListener('hashchange', render);
  return render;
}
