// Componentes reutilizables y utilidades de formato.
import { LOGO_PATH } from '../config.js';
import { signedUrl } from '../supabase.js';
import { isoDay } from './date.js';
import { translateError } from './errors.js';

/** Crea un elemento. El texto de usuario entra siempre como nodo de texto (sin innerHTML => sin XSS). */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && k !== 'list' && k !== 'form') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat(9).filter(c => c != null && c !== false));
  return el;
}
export const icons = () => window.lucide?.createIcons();
export const icon = name => h('i', { 'data-lucide': name, 'aria-hidden': 'true' });

export function brand(size = '') {
  const img = h('img', { src: LOGO_PATH, alt: 'DECK RUN', class: 'logo ' + size, onerror: () => img.remove() });
  return h('span', { class: 'brand ' + size }, img, h('strong', {}, 'DECK RUN'));
}

export function toast(message, type = 'ok') {
  const host = document.querySelector('dialog[open]') || document.body; // un <dialog> modal tapa el resto
  let box = host.querySelector(':scope > .toasts');
  if (!box) host.append(box = h('div', { class: 'toasts', role: 'status' }));
  const t = h('div', { class: 'toast ' + type }, message);
  box.append(t);
  setTimeout(() => t.remove(), 5000);
}

/** Ejecuta una acción asíncrona bloqueando el botón y mostrando errores. */
export async function run(btn, fn, okMsg) {
  if (btn?.disabled) return false;
  if (btn) { btn.disabled = true; btn.classList.add('busy'); }
  try { await fn(); if (okMsg) toast(okMsg); return true; }
  catch (e) { console.error(e); toast(translateError(e), 'error'); return false; }
  finally { if (btn) { btn.disabled = false; btn.classList.remove('busy'); } }
}
export const btn = (label, onclick, { variant = 'primary', ico, type = 'button', disabled, title } = {}) =>
  h('button', { class: `btn ${variant}`, type, onclick, disabled, title }, ico && icon(ico), h('span', {}, label));

export const card = (title, ...children) => h('section', { class: 'card' }, title && h('h3', {}, title), ...children);
export const stat = (label, value, ico) => h('div', { class: 'stat' }, ico && icon(ico), h('span', {}, label), h('b', {}, value));
export const empty = (msg, ico = 'inbox') => h('div', { class: 'empty' }, icon(ico), h('p', {}, msg));
export const loader = () => h('div', { class: 'loader', 'aria-label': 'Cargando' });

export function segmented(options, value, onchange) {
  const wrap = h('div', { class: 'segmented', role: 'tablist' });
  for (const [val, label] of options) {
    wrap.append(h('button', { type: 'button', class: val === value ? 'on' : '', onclick: e => {
      wrap.querySelectorAll('button').forEach(b => b.classList.remove('on'));
      e.currentTarget.classList.add('on'); onchange(val);
    } }, label));
  }
  return wrap;
}

export function field(label, input) { return h('label', { class: 'field' }, h('span', {}, label), input); }
export const input = (name, props = {}) => h('input', { name, ...props });
export const select = (name, options, value) =>
  h('select', { name }, options.map(([v, l]) => h('option', { value: v, selected: v === value }, l)));
export const check = (name, label, checked) => h('label', { class: 'check' }, h('input', { type: 'checkbox', name, checked }), label);

export function form(children, submitLabel, onsubmit) {
  const submit = btn(submitLabel, null, { type: 'submit', variant: 'primary liquid' });
  return h('form', { onsubmit: e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    run(submit, () => onsubmit(Object.fromEntries(fd), e.target));
  } }, ...children, submit);
}

export function modal(title, ...body) {
  const d = h('dialog', { class: 'modal', onclose: () => d.remove() },
    h('header', {}, h('h3', {}, title), h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Cerrar', onclick: () => d.close() }, icon('x'))),
    ...body);
  document.body.append(d); d.showModal(); icons();
  return d;
}
export function confirmBox(message, okLabel = 'Confirmar') {
  return new Promise(resolve => {
    let ok = false;
    const d = modal('Confirmación', h('p', {}, message), h('div', { class: 'row end' },
      btn('Cancelar', () => d.close(), { variant: 'ghost' }),
      btn(okLabel, () => { ok = true; d.close(); }, { variant: 'danger' })));
    d.addEventListener('close', () => resolve(ok));
  });
}

/** <img> de un bucket privado mediante URL firmada. */
export function secureImg(bucket, path, props = {}) {
  const img = h('img', { alt: '', loading: 'lazy', ...props });
  if (path) signedUrl(bucket, path).then(u => u && (img.src = u));
  return img;
}
export function avatar(p, size = '') {
  const el = h('span', { class: 'avatar ' + size }, (p?.username || '?')[0].toUpperCase());
  if (p?.avatar_path) signedUrl('profiles', p.avatar_path).then(u => u && el.replaceChildren(h('img', { src: u, alt: '' })));
  return el;
}

// ---------- Formato ----------
export function fmtDistance(m, unit = 'km') {
  if (m == null) return '—';
  if (unit === 'm') return `${Math.round(m).toLocaleString('es')} m`;
  return `${(m / (unit === 'mi' ? 1609.344 : 1000)).toFixed(2)} ${unit}`;
}
export const fmtSpeed = (kmh, unit = 'km') => kmh == null ? '—' : unit === 'mi' ? `${(kmh / 1.609344).toFixed(1)} mph` : `${Number(kmh).toFixed(1)} km/h`;
export const fmtIncline = v => v == null ? '—' : `${Number(v).toFixed(1)} %`;
export function fmtTime(s) {
  s = Math.round(s || 0);
  const p = n => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${p(Math.floor(s / 60))}:${p(s % 60)}`;
}
export const fmtDate = (d, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => new Date(d).toLocaleDateString('es', opts);
export const fmtClock = d => new Date(d).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
export { isoDay };

// ---------- Gráficas ----------
export function chart(type, labels, datasets, { mini = false } = {}) {
  const canvas = h('canvas');
  const wrap = h('div', { class: 'chart' + (mini ? ' mini' : '') }, canvas);
  queueMicrotask(() => {
    if (!window.Chart) return wrap.replaceChildren(empty('No se pudo cargar Chart.js', 'bar-chart-3'));
    const text = getComputedStyle(document.documentElement).getPropertyValue('--muted');
    new window.Chart(canvas, { type, data: { labels, datasets: datasets.map(d => ({
      borderColor: '#147BFF', backgroundColor: type === 'bar' ? '#147BFF' : 'rgba(20,123,255,.18)',
      fill: true, tension: .35, pointRadius: 0, borderRadius: 6, ...d })) },
      options: { maintainAspectRatio: false, interaction: { intersect: false, mode: 'index' },
        plugins: { legend: { display: datasets.length > 1, labels: { color: text } } },
        scales: { x: { display: !mini, ticks: { color: text, maxTicksLimit: 8 }, grid: { display: false } },
          y: { display: !mini, beginAtZero: true, ticks: { color: text }, grid: { color: 'rgba(130,150,180,.15)' } } } } });
  });
  return wrap;
}

export const applyTheme = t => { document.documentElement.dataset.theme = t; try { localStorage.setItem('dr-theme', t); } catch {} };
export const savedTheme = () => { try { return localStorage.getItem('dr-theme') || 'dark'; } catch { return 'dark'; } };
