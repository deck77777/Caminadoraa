// Gestor Bluetooth: conexión, inspección GATT, telemetría y control. Toda la comunicación BLE vive aquí.
import { translateError } from '../core/errors.js';
import { FTMS, parseTreadmillData, parseRange, commands } from './ftms.js';

// UUID de iFit según proyectos comunitarios (NO verificados en la Series 5).
// Se declaran solo para que el navegador permita INSPECCIONARLOS. No se escribe en ellos.
export const IFIT_UUIDS = {
  service: '00001533-1412-efde-1523-785feabcd123',
  write: '00001534-1412-efde-1523-785feabcd123',
  notify: '00001535-1412-efde-1523-785feabcd123'
};
const OPTIONAL = [IFIT_UUIDS.service, FTMS.service, 'device_information', 'battery_service', 'heart_rate'];

class Treadmill extends EventTarget {
  state = 'disconnected';  // disconnected | connecting | connected | reconnecting
  device = null; services = []; log = []; data = {}; rssi = null;
  protocol = null;         // 'ftms' | 'ifit' | 'unknown'
  limits = { speed: { min: 1, max: 16, step: 0.1 }, incline: { min: 0, max: 10, step: 0.5 } };
  #cp = null; #manual = false; #chars = new Map(); #pending = null; #hasControl = false; #queue = Promise.resolve();

  get supported() { return !!navigator.bluetooth && window.isSecureContext; }
  get canRead() { return this.state === 'connected' && this.protocol === 'ftms' && this.#chars.has(uuid(FTMS.treadmillData)); }
  get canControl() { return this.state === 'connected' && !!this.#cp; }
  get name() { return this.device?.name || 'Sin nombre'; }

  #emit(type) { this.dispatchEvent(new Event(type)); }
  #set(state) { this.state = state; this.#emit('state'); }
  addLog(msg) { this.log.push(`${new Date().toLocaleTimeString()}  ${msg}`); if (this.log.length > 500) this.log.shift(); this.#emit('log'); }

  /** Abre el selector del navegador (el usuario elige; la web no puede escanear en segundo plano). */
  async scan({ all = false } = {}) {
    if (!this.supported) throw new Error('Web Bluetooth no disponible: usa Chrome o Edge con HTTPS o localhost.');
    const options = all ? { acceptAllDevices: true, optionalServices: OPTIONAL }
      : { filters: [{ name: 'I_TL' }, { services: [IFIT_UUIDS.service] }, { services: [FTMS.service] }], optionalServices: OPTIONAL };
    let device;
    try { device = await navigator.bluetooth.requestDevice(options); }
    catch (e) { if (e.name === 'NotFoundError') return null; throw e; }
    if (this.device && this.device !== device) this.disconnect();
    this.device?.removeEventListener('gattserverdisconnected', this.#onLost);
    this.device = device; this.rssi = null;
    device.addEventListener('gattserverdisconnected', this.#onLost);
    this.addLog(`Dispositivo seleccionado: ${device.name || '(sin nombre)'}`);
    this.#watchSignal(device);
    this.#emit('state');
    return device;
  }

  async #watchSignal(device) { // RSSI: solo en navegadores con funciones experimentales
    if (!device.watchAdvertisements) return;
    device.addEventListener('advertisementreceived', e => { this.rssi = e.rssi; this.#emit('rssi'); });
    try { await device.watchAdvertisements(); } catch (e) { this.addLog('Señal no disponible: ' + translateError(e)); }
  }

  async connect() {
    if (!this.device) throw new Error('Primero busca un dispositivo.');
    this.#manual = false;
    if (this.state !== 'reconnecting') this.#set('connecting');
    try {
      const server = await withTimeout(this.device.gatt.connect(), 15000);
      await this.#inspect(server);
      this.#set('connected');
    } catch (e) {
      this.addLog('Error de conexión: ' + translateError(e));
      this.device.gatt.disconnect(); this.#set('disconnected'); throw e;
    }
  }

  disconnect() { this.#manual = true; this.device?.gatt?.disconnect(); this.#reset(); this.#set('disconnected'); }

  #reset() { this.#cp = null; this.#hasControl = false; this.#chars.clear(); this.data = {}; this.#pending?.reject(new Error('Desconectado')); this.#pending = null; }

  #onLost = async () => {
    this.#reset();
    if (this.#manual) return this.#set('disconnected');
    this.addLog('Conexión perdida');
    this.#emit('lost');
    this.#set('reconnecting');
    for (let i = 1; i <= 4 && !this.#manual && this.state === 'reconnecting'; i++) {
      await new Promise(r => setTimeout(r, i * 1500));
      if (this.#manual) return;
      try { await this.connect(); return; } catch { if (i < 4) this.state = 'reconnecting'; }
    }
    this.#set('disconnected');
  };

  async #inspect(server) {
    this.services = []; this.#chars.clear(); this.#cp = null; this.protocol = 'unknown';
    const found = await server.getPrimaryServices().catch(() => []);
    for (const s of found) {
      const chars = [];
      for (const c of await s.getCharacteristics().catch(() => [])) {
        const props = ['read', 'write', 'writeWithoutResponse', 'notify', 'indicate'].filter(p => c.properties[p]);
        chars.push({ uuid: c.uuid, props, char: c, value: '' });
        this.#chars.set(c.uuid, c);
      }
      this.services.push({ uuid: s.uuid, chars });
      this.addLog(`Servicio ${s.uuid} (${chars.length} características)`);
    }
    const has = u => this.services.some(s => s.uuid === u);
    if (has(uuid(FTMS.service))) this.protocol = 'ftms';
    else if (has(IFIT_UUIDS.service)) this.protocol = 'ifit';
    if (this.protocol === 'ftms') await this.#setupFtms();
    this.#emit('services');
  }

  async #setupFtms() {
    const get = id => this.#chars.get(uuid(id));
    for (const [id, key, scale, signed] of [[FTMS.speedRange, 'speed', 100, false], [FTMS.inclineRange, 'incline', 10, true]]) {
      try { if (get(id)) this.limits[key] = parseRange(await get(id).readValue(), scale, signed); }
      catch (e) { this.addLog('No se pudo leer un rango: ' + translateError(e)); }
    }
    const td = get(FTMS.treadmillData);
    if (td) await this.#listen(td, v => { Object.assign(this.data, parseTreadmillData(v)); this.#emit('data'); });
    const cp = get(FTMS.controlPoint);
    if (cp) {
      try {
        await this.#listen(cp, v => {
          if (v.getUint8(0) !== 0x80 || !this.#pending || v.getUint8(1) !== this.#pending.op) return;
          v.getUint8(2) === 1 ? this.#pending.resolve() : this.#pending.reject(new Error(`La caminadora rechazó el comando (código ${v.getUint8(2)}).`));
          this.#pending = null;
        });
        this.#cp = cp;
      } catch (e) { this.addLog('Control no disponible: ' + translateError(e)); }
    }
  }

  async #listen(c, handler) {
    c.oncharacteristicvaluechanged = e => handler(e.target.value);
    await c.startNotifications();
  }

  /** Lectura y suscripción manual desde el diagnóstico (nunca escribe). */
  async read(info) { info.value = hex(await info.char.readValue()); this.addLog(`Leído ${info.uuid}: ${info.value}`); this.#emit('services'); }
  async subscribe(info) {
    if (this.protocol === 'ftms' && [FTMS.treadmillData, FTMS.controlPoint].some(i => uuid(i) === info.uuid)) throw new Error('Ya está suscrita automáticamente.');
    info.char.addEventListener('characteristicvaluechanged', e => { info.value = hex(e.target.value); this.addLog(`Notificación ${info.uuid}: ${info.value}`); });
    await info.char.startNotifications(); this.addLog('Suscrito a ' + info.uuid);
  }

  // ---------- Control (solo FTMS) ----------
  #write(bytes) {
    const task = this.#queue.then(async () => {
      if (!this.#cp) throw new Error('El control no está disponible.');
      const done = new Promise((resolve, reject) => { this.#pending = { op: bytes[0], resolve, reject }; });
      done.catch(() => {});
      await this.#cp.writeValueWithResponse(bytes);
      await withTimeout(done, 4000);
    });
    this.#queue = task.catch(() => {});
    return task;
  }
  async #command(bytes) {
    if (!this.#hasControl) { await this.#write(commands.requestControl()); this.#hasControl = true; }
    await this.#write(bytes);
    this.addLog('Comando aceptado: ' + hex(new DataView(bytes.buffer)));
  }
  clamp(kind, value) {
    const { min, max } = this.limits[kind];
    return Math.min(max, Math.max(min, Math.round(value * 10) / 10));
  }
  setSpeed(kmh) { return this.#command(commands.speed(this.clamp('speed', kmh))); }
  setIncline(pct) { return this.#command(commands.incline(this.clamp('incline', pct))); }
  pause() { return this.#command(commands.pause()); }
  resume() { return this.#command(commands.resume()); }
}

const uuid = n => `0000${n.toString(16).padStart(4, '0')}-0000-1000-8000-00805f9b34fb`;
export const hex = v => [...new Uint8Array(v.buffer, v.byteOffset, v.byteLength)].map(b => b.toString(16).padStart(2, '0')).join(' ');
function withTimeout(p, ms) {
  let t;
  return Promise.race([p, new Promise((_, rej) => t = setTimeout(() => rej(new Error('Tiempo de espera agotado')), ms))]).finally(() => clearTimeout(t));
}
export const treadmill = new Treadmill();
