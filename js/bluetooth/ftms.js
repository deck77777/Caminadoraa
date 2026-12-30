// FTMS (Fitness Machine Service): protocolo ESTÁNDAR del Bluetooth SIG. Funciones puras.
export const FTMS = {
  service: 0x1826, treadmillData: 0x2acd, controlPoint: 0x2ad9, status: 0x2ada,
  speedRange: 0x2ad4, inclineRange: 0x2ad5
};

/** Decodifica Treadmill Data (0x2ACD). Solo devuelve los campos que la máquina envía. */
export function parseTreadmillData(view) {
  const flags = view.getUint16(0, true), has = bit => flags & (1 << bit), out = {};
  let o = 2;
  const u16 = () => { const v = view.getUint16(o, true); o += 2; return v; };
  const s16 = () => { const v = view.getInt16(o, true); o += 2; return v; };
  if (!has(0)) out.speed = u16() / 100;                 // km/h
  if (has(1)) o += 2;                                   // velocidad media
  if (has(2)) { out.distance = view.getUint16(o, true) + (view.getUint8(o + 2) << 16); o += 3; } // m
  if (has(3)) { const i = s16(); o += 2; if (i !== 0x7fff) out.incline = i / 10; }
  if (has(4)) o += 4;                                   // desnivel
  // El ritmo ocupa 1 o 2 bytes según la revisión del estándar: se deduce de la longitud.
  const tail = (has(7) ? 5 : 0) + (has(8) ? 1 : 0) + (has(9) ? 1 : 0) + (has(10) ? 2 : 0) + (has(11) ? 2 : 0) + (has(12) ? 4 : 0);
  const paces = (has(5) ? 1 : 0) + (has(6) ? 1 : 0);
  if (paces) o += view.byteLength - o - tail;
  if (has(7)) o += 5;
  if (has(8)) o += 1;
  if (has(9)) o += 1;
  if (has(10) && o + 2 <= view.byteLength) out.elapsed = u16();
  return out;
}

export function parseRange(view, scale, signed) {
  const get = o => (signed ? view.getInt16(o, true) : view.getUint16(o, true)) / scale;
  return { min: get(0), max: get(2), step: view.getUint16(4, true) / scale };
}

const cmd = (op, ...bytes) => new Uint8Array([op, ...bytes]);
const le16 = v => [v & 0xff, (v >> 8) & 0xff];
export const commands = {
  requestControl: () => cmd(0x00),
  speed: kmh => cmd(0x02, ...le16(Math.round(kmh * 100))),
  incline: pct => cmd(0x03, ...le16(Math.round(pct * 10))),
  resume: () => cmd(0x07),
  pause: () => cmd(0x08, 0x02)
};
