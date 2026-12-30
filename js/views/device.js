// Pantalla de diagnóstico Bluetooth.
import { h, btn, card, empty, stat, run, confirmBox, toast, check, fmtSpeed, fmtIncline } from '../core/ui.js';
import { treadmill, IFIT_UUIDS } from '../bluetooth/treadmill.js';

const LABEL = { disconnected: 'Desconectada', connecting: 'Conectando…', connected: 'Conectada', reconnecting: 'Reconectando…' };

export function statusChip(ctx) {
  const el = h('span', { class: 'chip' });
  const paint = () => { el.className = 'chip ' + treadmill.state; el.textContent = '● ' + LABEL[treadmill.state]; };
  paint(); ctx.on(treadmill, 'state', paint);
  return el;
}
export const connectFlow = (button, all = false) => run(button, async () => {
  if (await treadmill.scan({ all })) { await treadmill.connect(); toast('Caminadora conectada'); }
});

export default async function device(el, ctx) {
  const body = h('div'), logBox = h('pre', { class: 'log' });
  let all = false;
  const paintLog = () => { logBox.textContent = treadmill.log.join('\n') || 'Sin eventos.'; logBox.scrollTop = logBox.scrollHeight; };
  const paint = () => {
    const t = treadmill, ok = v => v ? '✅ Disponible' : '⛔ No disponible';
    const caps = [['Detectar y conectar', t.state === 'connected'], ['Leer velocidad', t.canRead && t.data.speed != null],
      ['Leer inclinación', t.canRead && t.data.incline != null], ['Leer distancia', t.canRead && t.data.distance != null],
      ['Leer tiempo', t.canRead && t.data.elapsed != null], ['Controlar velocidad e inclinación', t.canControl], ['Pausar y reanudar', t.canControl]];
    body.replaceChildren(
      card('Dispositivo', t.device ? h('div', { class: 'grid four' }, stat('Nombre', t.name), stat('Estado', LABEL[t.state]),
          stat('Señal', t.rssi == null ? 'No disponible' : t.rssi + ' dBm'), stat('Protocolo', ({ ftms: 'FTMS estándar', ifit: 'iFit propietario', unknown: 'Desconocido' })[t.protocol] || '—'))
        : empty('Ningún dispositivo seleccionado.', 'bluetooth'),
        t.device && h('div', { class: 'row' }, t.state === 'connected'
          ? btn('Desconectar', () => t.disconnect(), { variant: 'danger' })
          : btn('Conectar', e => run(e.currentTarget, () => t.connect()), { disabled: t.state !== 'disconnected' }))),
      t.protocol === 'ifit' && t.state === 'connected' && h('div', { class: 'notice' },
        'Se detectó el servicio propietario de iFit. Sus comandos no están verificados para la Series 5, así que DECK RUN no envía nada a la máquina. Puedes inspeccionarla, suscribirte y exportar el diagnóstico.'),
      card('Funciones verificadas en esta conexión', h('ul', { class: 'caps' }, caps.map(([n, v]) => h('li', {}, h('span', {}, n), h('b', {}, ok(v)))))),
      t.canRead && card('Datos en vivo', h('div', { class: 'grid three' }, stat('Velocidad', fmtSpeed(t.data.speed)), stat('Inclinación', fmtIncline(t.data.incline)), stat('Distancia', t.data.distance != null ? t.data.distance + ' m' : '—'))),
      card('Servicios y características GATT', t.services.length ? t.services.map(s => h('details', { open: true }, h('summary', {}, h('code', {}, s.uuid)),
        s.chars.map(c => h('div', { class: 'gatt' }, h('div', {}, h('code', {}, c.uuid), h('small', { class: 'muted' }, c.props.map(x => ({ read: 'lectura', write: 'escritura', writeWithoutResponse: 'escritura sin respuesta', notify: 'notificación', indicate: 'indicación' })[x]).join(', ') + (c.value ? ' → ' + c.value : ''))),
          h('div', { class: 'row' }, c.props.includes('read') && btn('Leer', e => run(e.currentTarget, () => t.read(c)), { variant: 'ghost', disabled: t.state !== 'connected' }),
            (c.props.includes('notify') || c.props.includes('indicate')) && btn('Suscribir', e => run(e.currentTarget, () => t.subscribe(c), 'Suscrito'), { variant: 'ghost', disabled: t.state !== 'connected' }))))))
        : empty('Conecta para inspeccionar. Solo aparecen los servicios que la app declaró: iFit, FTMS, información, batería y pulso.', 'search')));
    window.lucide?.createIcons();
  };
  const exportLog = () => {
    const report = { device: treadmill.device?.name, protocol: treadmill.protocol, userAgent: navigator.userAgent,
      services: treadmill.services.map(s => ({ uuid: s.uuid, chars: s.chars.map(({ uuid, props, value }) => ({ uuid, props, value })) })), log: treadmill.log };
    const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })), download: 'deckrun-diagnostico.json' });
    a.click(); URL.revokeObjectURL(a.href);
  };
  const toggle = check('all', 'Mostrar todos los dispositivos cercanos', false);
  toggle.querySelector('input').onchange = e => all = e.target.checked;
  el.append(
    !treadmill.supported && h('div', { class: 'notice warn' }, 'Este navegador o esta conexión no permite Web Bluetooth. Usa Chrome o Edge (ordenador o Android) en una dirección HTTPS o en localhost. Safari y los navegadores de iPhone no lo admiten.'),
    h('div', { class: 'row' }, btn('Buscar I_TL', e => connectFlow(e.currentTarget, all), { ico: 'search', variant: 'primary liquid', disabled: !treadmill.supported }), toggle),
    body, card('Registro', logBox, btn('Exportar diagnóstico', exportLog, { variant: 'ghost', ico: 'download' })),
    h('p', { class: 'muted small' }, `UUID anunciado por tu equipo: ${IFIT_UUIDS.service}`));
  for (const e of ['state', 'services', 'rssi']) ctx.on(treadmill, e, paint);
  let last = 0;
  ctx.on(treadmill, 'data', () => { if (Date.now() - last > 1000) { last = Date.now(); paint(); } });
  ctx.on(treadmill, 'log', paintLog);
  paint(); paintLog();
}
