/** Fecha local YYYY-MM-DD (no usar toISOString: cambia de día según zona horaria). */
export const isoDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
