const POINT_FIELD_LABELS = {
  subscriberName: 'Nombre del suscriptor',
  address: 'Dirección',
  meterNumber: '# del contador',
  meterDiameter: 'Diámetro del contador',
  routeOrder: 'Orden de ruta',
};

// Funciones puras: distancias y texto de envío.
const Geo = {
  fmt: (p) => `${p[0].toFixed(6)}, ${p[1].toFixed(6)}`,

  // Haversine, en metros.
  distance(a, b) {
    const r = Math.PI / 180;
    const h = Math.sin((b[0] - a[0]) * r / 2) ** 2 +
      Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin((b[1] - a[1]) * r / 2) ** 2;
    return 2 * 6371008.8 * Math.asin(Math.sqrt(h));
  },

  length(coords) {
    return coords.slice(1).reduce((sum, p, i) => sum + Geo.distance(coords[i], p), 0);
  },

  fmtLength: (m) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`),

  report(features, detailsForPoint = () => ({})) {
    const out = ['Latitud, longitud (WGS84)'];
    for (const f of features) {
      out.push('', f.type === 'point' ? `📍 ${f.name}` : `📏 ${f.name} (${Geo.fmtLength(Geo.length(f.coords))})`);
      const details = f.type === 'point' ? detailsForPoint(f.id) : {};
      for (const [name, label] of Object.entries(POINT_FIELD_LABELS)) {
        if (details[name]) out.push(`${label}: ${details[name]}`);
      }
      if (f.note) out.push(f.note);
      if (f.type === 'point') {
        out.push(Geo.fmt(f.coords[0]), `https://maps.google.com/?q=${f.coords[0][0].toFixed(6)},${f.coords[0][1].toFixed(6)}`);
      }
    }
    return out.join('\n');
  },
};
