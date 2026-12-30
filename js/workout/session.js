// Motor de la sesión de entrenamiento: tiempo, muestras, resumen y guardado.
import { supabase, q } from '../supabase.js';
import { treadmill } from '../bluetooth/treadmill.js';

const QUEUE = 'dr-pending';
const store = {
  get() { try { return JSON.parse(localStorage.getItem(QUEUE)) || []; } catch { return []; } },
  set(v) { try { localStorage.setItem(QUEUE, JSON.stringify(v)); } catch {} }
};

class Session extends EventTarget {
  status = 'idle'; // idle | running | paused
  #timer = null;
  constructor() {
    super();
    treadmill.addEventListener('lost', () => this.status === 'running' && this.pause());
    this.reset();
  }
  reset() {
    Object.assign(this, { status: 'idle', duration: 0, paused: 0, distance: 0, speed: 0, incline: 0, samples: [],
      startedAt: null, workout: null, userId: null, usedTreadmill: false, usedManual: false, last: 0, base: null, simDistance: 0 });
  }
  get live() { return treadmill.canRead && treadmill.data.speed != null; }

  start(userId, workout = null) {
    if (this.status !== 'idle') return;
    this.reset();
    Object.assign(this, { userId, workout, status: 'running', startedAt: new Date(), last: Date.now() });
    if (!this.live && workout) { this.speed = Number(workout.speed_kmh) || 0; this.incline = Number(workout.incline_pct) || 0; }
    this.#timer = setInterval(() => this.tick(), 1000);
    this.#emit();
  }
  tick() {
    const now = Date.now(), dt = (now - this.last) / 1000;
    this.last = now;
    if (this.status === 'paused') { this.paused += dt; return this.#emit(); }
    this.duration += dt;
    if (this.live) {
      this.usedTreadmill = true;
      const d = treadmill.data;
      this.speed = d.speed;
      if (d.incline != null) this.incline = d.incline;
      if (d.distance != null) {
        // Distancia medida por la máquina (relativa al inicio de la sesión)
        if (this.base == null || d.distance < this.base) this.base = d.distance - this.distance;
        this.distance = d.distance - this.base;
      } else this.distance += this.speed / 3.6 * dt;
    } else if (!this.usedTreadmill || treadmill.state === 'disconnected') {
      // Modo manual: estimación a partir de la velocidad que declara el usuario
      if (this.speed > 0) { this.usedManual = true; this.distance += this.speed / 3.6 * dt; this.simDistance += this.speed / 3.6 * dt; this.base = null; }
    }
    const t = Math.round(this.duration);
    if (t % 5 === 0 && this.samples.at(-1)?.t_s !== t)
      this.samples.push({ t_s: t, speed_kmh: round(this.speed), incline_pct: round(this.incline), distance_m: round(this.distance, 1) });
    this.#emit();
  }
  /** Distancia que proviene realmente de la caminadora (para el mapa). */
  get treadmillDistance() { return this.usedTreadmill ? this.distance - this.simDistance : 0; }

  setManual(kind, value) { this[kind] = Math.max(0, Math.min(kind === 'speed' ? 22 : 15, round(value, 1))); this.#emit(); }
  pause() { if (this.status === 'running') { this.tick(); this.status = 'paused'; this.#emit(); } }
  resume() { if (this.status === 'paused') { this.tick(); this.status = 'running'; this.#emit(); } }
  discard() { clearInterval(this.#timer); this.reset(); this.#emit(); }

  /** Termina y guarda. Si falla la red, queda en cola local y se reintenta al volver a abrir. */
  async finish(weightKg) {
    this.tick();
    clearInterval(this.#timer);
    const s = this.samples.length ? this.samples : [{ t_s: Math.round(this.duration), speed_kmh: this.speed, incline_pct: this.incline, distance_m: round(this.distance, 1) }];
    const duration = Math.round(this.duration);
    const row = {
      id: crypto.randomUUID(), user_id: this.userId, workout_id: this.workout?.id ?? null,
      title: this.workout?.title ?? 'Entrenamiento manual',
      started_at: this.startedAt.toISOString(), ended_at: new Date().toISOString(),
      duration_s: duration, paused_s: Math.round(this.paused), distance_m: round(this.distance, 1),
      avg_speed: duration ? round(this.distance / duration * 3.6) : 0,
      max_speed: Math.max(0, ...s.map(x => x.speed_kmh || 0)),
      avg_incline: round(s.reduce((a, x) => a + (x.incline_pct || 0), 0) / s.length),
      max_incline: Math.max(...s.map(x => x.incline_pct || 0)),
      calories_est: estimateCalories(weightKg, this.distance, duration, s),
      source: this.usedTreadmill ? (this.usedManual ? 'mixed' : 'treadmill') : 'manual'
    };
    const record = { row, metrics: s.map(x => ({ ...x, history_id: row.id, user_id: row.user_id })) };
    this.reset(); this.#emit();
    let saved = true;
    try { await save(record); } catch (e) { console.error(e); saved = false; store.set([...store.get(), record]); }
    return { ...record, saved };
  }
  async flushPending(userId) {
    const rest = [];
    for (const r of store.get()) {
      if (r.row.user_id !== userId) { rest.push(r); continue; }
      try { await save(r); } catch { rest.push(r); }
    }
    store.set(rest);
  }
  #emit() { this.dispatchEvent(new Event('tick')); }
}

async function save({ row, metrics }) {
  const { error } = await supabase.from('workout_history').insert(row);
  if (error && error.code !== '23505') throw error; // 23505: ya se había guardado
  await q(supabase.from('workout_metrics').upsert(metrics, { onConflict: 'history_id,t_s', ignoreDuplicates: true }));
}
const round = (v, d = 2) => Math.round((v || 0) * 10 ** d) / 10 ** d;

/** Estimación orientativa (ecuaciones ACSM). Solo si el usuario indica su peso. */
export function estimateCalories(kg, distance, duration, samples) {
  if (!kg || !duration || !distance) return null;
  const v = distance / duration * 60; // m/min
  const grade = Math.max(0, samples.reduce((a, x) => a + (x.incline_pct || 0), 0) / samples.length / 100);
  const vo2 = v < 134 ? 0.1 * v + 1.8 * v * grade + 3.5 : 0.2 * v + 0.9 * v * grade + 3.5;
  return Math.round(vo2 * kg / 1000 * 5 * duration / 60);
}
export const session = new Session();
