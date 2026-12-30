// Recorrido virtual: un circuito circular anclado al punto inicial. No es GPS ni sigue calles.
const STYLES = {
  'Calles': ['https://tile.openstreetmap.org/{z}/{x}/{y}.png', '© OpenStreetMap'],
  'Humanitario': ['https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png', '© OpenStreetMap, HOT'],
  'Relieve': ['https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', '© OpenStreetMap, OpenTopoMap (CC-BY-SA)']
};

/** Punto a `meters` de recorrido sobre un círculo de longitud `lap` que pasa por `origin`. */
export function pointAt(origin, meters, lap = 1000) {
  const r = lap / (2 * Math.PI), a = (meters % lap) / lap * 2 * Math.PI - Math.PI / 2;
  const dNorth = r * Math.sin(a) + r, dEast = r * Math.cos(a);
  return [origin[0] + dNorth / 111320, origin[1] + dEast / (111320 * Math.cos(origin[0] * Math.PI / 180))];
}

export function createRoute(el, lap = 1000) {
  const L = window.L;
  if (!L) return null;
  const map = L.map(el, { zoomControl: false }).setView([0, 0], 2);
  L.control.zoom({ zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(map);
  const layers = Object.fromEntries(Object.entries(STYLES).map(([n, [url, attribution]]) => [n, L.tileLayer(url, { attribution, maxZoom: 18 })]));
  layers.Calles.addTo(map);
  L.control.layers(layers).addTo(map);
  let origin = null, marker, done, meters = 0;
  const api = {
    get hasOrigin() { return !!origin; },
    locate: () => new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error('Este navegador no ofrece ubicación.'));
      navigator.geolocation.getCurrentPosition(p => {
        origin = [p.coords.latitude, p.coords.longitude];
        const all = Array.from({ length: 101 }, (_, i) => pointAt(origin, i === 100 ? lap - 0.01 : i * lap / 100, lap));
        L.polyline(all, { color: '#43A5FF', weight: 4, dashArray: '6 8' }).addTo(map);
        L.circleMarker(origin, { radius: 5, color: '#20C997' }).addTo(map).bindTooltip('Inicio');
        done = L.polyline([], { color: '#147BFF', weight: 7 }).addTo(map);
        marker = L.circleMarker(origin, { radius: 9, color: '#fff', weight: 3, fillColor: '#147BFF', fillOpacity: 1 }).addTo(map);
        map.fitBounds(L.latLngBounds(all).pad(0.2));
        api.update(meters); resolve();
      }, e => reject(new Error(e.code === 1 ? 'Permiso de ubicación denegado.' : 'No se pudo obtener la ubicación.')), { enableHighAccuracy: true, timeout: 12000 });
    }),
    update(m) {
      meters = m;
      if (!origin) return;
      const pos = pointAt(origin, m, lap), part = Math.min(m, lap - 0.01);
      marker.setLatLng(pos);
      done.setLatLngs(m >= lap ? Array.from({ length: 101 }, (_, i) => pointAt(origin, Math.min(i * lap / 100, lap - 0.01), lap))
        : Array.from({ length: 60 }, (_, i) => pointAt(origin, part * i / 59, lap)));
    },
    center() { if (origin) map.setView(marker.getLatLng(), 17); },
    destroy() { map.remove(); }
  };
  setTimeout(() => map.invalidateSize(), 100);
  return api;
}
