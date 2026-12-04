// Satélite: Esri con señal. Para ir sin señal se guarda Sentinel-2 2016 de EOX (CC BY 4.0),
// que queda debajo y se ve cuando Esri no carga. Las teselas de Esri no se guardan.
const ESRI = {
  url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  attribution: 'Powered by Esri | Esri, Vantor, Earthstar Geographics, GIS User Community',
};
const SENTINEL = {
  url: 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg',
  attribution: 'Sin señal: EOxCloudless by EOX (Copernicus Sentinel 2016 & 2017), CC BY 4.0',
  maxZoom: 14,
};
const ZONE_CACHE = 'sig-zonas';
const MAX_TILES = 600;

// Capa que solo lee lo guardado: no pide nada a la red.
const SavedLayer = L.GridLayer.extend({
  createTile(coords, done) {
    const img = document.createElement('img');
    img.alt = '';
    const url = L.Util.template(SENTINEL.url, coords);
    globalThis.caches?.open(ZONE_CACHE)
      .then((c) => c.match(url))
      .then(async (res) => {
        if (!res) { done(null, img); return; }
        const local = URL.createObjectURL(await res.blob());
        img.onload = () => { URL.revokeObjectURL(local); done(null, img); };
        img.src = local;
      })
      .catch((err) => done(err, img));
    if (!globalThis.caches) setTimeout(() => done(null, img));
    return img;
  },
});

// Números de tesela (Web Mercator) que cubren unos límites.
function tileList(bounds, minZoom, maxZoom) {
  const list = [];
  for (let z = minZoom; z <= maxZoom; z++) {
    const n = 2 ** z;
    const x = (lng) => Math.min(n - 1, Math.max(0, Math.floor((lng + 180) / 360 * n)));
    const y = (lat) => {
      const r = Math.max(-85, Math.min(85, lat)) * Math.PI / 180;
      return Math.min(n - 1, Math.max(0, Math.floor((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * n)));
    };
    for (let i = x(bounds.getWest()); i <= x(bounds.getEast()); i++) {
      for (let j = y(bounds.getNorth()); j <= y(bounds.getSouth()); j++) list.push({ z, x: i, y: j });
    }
  }
  return list;
}

async function saveZone(bounds, zoom, progress) {
  const list = tileList(bounds, Math.max(0, Math.min(zoom, 10)), SENTINEL.maxZoom);
  if (list.length > MAX_TILES) throw new Error('La zona es muy grande. Acerca más el mapa y vuelve a tocar.');
  const cache = await caches.open(ZONE_CACHE);
  let done = 0;
  for (let i = 0; i < list.length; i += 4) {
    await Promise.all(list.slice(i, i + 4).map(async (t) => {
      const url = L.Util.template(SENTINEL.url, t);
      if (!(await cache.match(url))) {
        const res = await fetch(url, { mode: 'cors' }).catch(() => null);
        if (!res?.ok) throw new Error('No se pudo guardar. Revisa el internet y vuelve a tocar.');
        await cache.put(url, res);
      }
      progress(++done, list.length);
    }));
  }
  navigator.storage?.persist?.();
}
