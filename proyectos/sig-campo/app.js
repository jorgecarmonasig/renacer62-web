const STORE = 'sig-campo-v1';
const POINT_STORE_PREFIX = `${STORE}-punto-`;
const POINT_STYLE = { color: '#102a33', weight: 3, fillColor: '#ffd400', fillOpacity: 1 };
const SELECTED_POINT_STYLE = { color: '#fff', weight: 4, fillColor: '#b3261e' };
const $ = (id) => document.getElementById(id);
const pointFields = [...$('pointFields').querySelectorAll('input')];
const pendingPointDetails = new Map();
const mapSelection = new Set();

let features = load();
let mode = null;      // null | 'point' | 'line' | 'delete'
let draft = [];
let position = null;  // última posición GPS [lat, lng]

const map = L.map('map', { zoomControl: false, doubleClickZoom: false }).setView([4.6, -74.1], 6);
map.attributionControl.setPrefix(false);
new SavedLayer({ attribution: 'Zonas guardadas: EOxCloudless by EOX, CC BY 4.0', maxNativeZoom: SENTINEL.maxZoom, maxZoom: 21, zIndex: 1 }).addTo(map);
L.tileLayer(ESRI.url, {
  attribution: ESRI.attribution,
  maxNativeZoom: 18,
  maxZoom: 21,
  zIndex: 2,
  crossOrigin: 'anonymous', // necesario para poder generar la imagen
}).addTo(map);
const drawn = L.layerGroup().addTo(map);
const draftLayer = L.layerGroup().addTo(map);
const gpsLayer = L.layerGroup().addTo(map);

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(STORE));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function save(nextFeatures = features, removed = []) {
  let saved = false;
  try {
    localStorage.setItem(STORE, JSON.stringify(nextFeatures));
    features = nextFeatures;
    saved = true;
    for (const f of removed) {
      if (f.type === 'point') pendingPointDetails.set(f.id, {});
    }
    for (const [id, details] of pendingPointDetails) {
      const key = POINT_STORE_PREFIX + id;
      if (Object.keys(details).length) localStorage.setItem(key, JSON.stringify(details));
      else localStorage.removeItem(key);
      pendingPointDetails.delete(id);
    }
  } catch {
    say('No se pudo guardar en este celular. Envía tus datos antes de cerrar.');
  }
  return saved;
}

function pointDetails(id) {
  if (pendingPointDetails.has(id)) return pendingPointDetails.get(id);
  try {
    return JSON.parse(localStorage.getItem(POINT_STORE_PREFIX + id)) || {};
  } catch {
    return {};
  }
}

let sayTimer;
function say(text, ms = 4000) {
  clearTimeout(sayTimer);
  $('status').textContent = text;
  if (ms) sayTimer = setTimeout(() => { $('status').textContent = ''; }, ms);
}

function render() {
  const deleting = mode === 'delete';
  const lineStyle = { color: '#ffd400', weight: deleting ? 20 : 6 };
  $('btnMapSelect').hidden = !features.length;
  drawn.clearLayers();
  for (const f of features) {
    const isPoint = f.type === 'point';
    const layer = isPoint
      ? L.circleMarker(f.coords[0], { ...POINT_STYLE, radius: deleting ? 22 : 10 })
      : L.polyline(f.coords, lineStyle);
    const label = document.createElement('span');
    label.textContent = f.name;
    layer.bindTooltip(label, { direction: 'top', permanent: true });
    layer.on('click', (e) => {
      if (mode === 'delete') {
        const marked = !mapSelection.delete(f);
        if (marked) mapSelection.add(f);
        if (isPoint) layer.setStyle(marked ? SELECTED_POINT_STYLE : POINT_STYLE);
        else layer.setStyle(marked ? { color: '#b3261e' } : lineStyle);
        label.textContent = marked ? `✓ ${f.name}` : f.name;
        updateMapSelection();
        return;
      }
      if (mode) { addVertex(e.latlng); return; }
      edit(f);
    });
    layer.addTo(drawn);
    if (deleting && !isPoint) layer.bringToBack();
  }
}

// ---------- Dibujo ----------
function setMode(next) {
  const wasDeleting = mode === 'delete';
  mode = next;
  const deleting = mode === 'delete';
  draft = [];
  $('mainBar').hidden = !!mode;
  $('drawBar').hidden = !mode || deleting;
  $('deleteBar').hidden = !deleting;
  $('sideBar').hidden = deleting;
  $('btnUndo').hidden = $('btnDone').hidden = mode !== 'line';
  renderDraft();
  if (wasDeleting || deleting) {
    mapSelection.clear();
    updateMapSelection();
    render();
  }
  if (mode === 'point') say('Toca el mapa para poner el punto', 0);
  else if (mode === 'line') say('Toca el mapa en cada vértice de la línea', 0);
  else if (deleting) say('Toca los puntos o las líneas que quieres borrar', 0);
  else say('', 0);
}

function renderDraft() {
  draftLayer.clearLayers();
  if (draft.length > 1) L.polyline(draft, { color: '#fff', weight: 4, dashArray: '8 8', interactive: false }).addTo(draftLayer);
  for (const p of draft) L.circleMarker(p, { radius: 6, color: '#102a33', fillColor: '#fff', fillOpacity: 1, interactive: false }).addTo(draftLayer);
  $('btnUndo').disabled = !draft.length;
  $('btnDone').disabled = draft.length < 2;
  if (mode === 'line' && draft.length > 1) say(`Longitud: ${Geo.fmtLength(Geo.length(draft))}`, 0);
}

function addVertex(latlng) {
  const { lat, lng } = latlng.wrap ? latlng.wrap() : latlng;
  if (mode === 'point') {
    finish('point', [[lat, lng]]);
  } else if (mode === 'line') {
    draft.push([lat, lng]);
    renderDraft();
  }
}

function finish(type, coords) {
  const n = features.filter((f) => f.type === type).length + 1;
  const f = { id: Date.now(), type, coords, name: `${type === 'point' ? 'Punto' : 'Línea'} ${n}`, note: '' };
  features.push(f);
  save();
  setMode(null);
  render();
  edit(f);
}

function edit(f) {
  const isPoint = f.type === 'point';
  $('editTitle').textContent = isPoint ? 'Punto' : 'Línea';
  $('editName').value = f.name;
  $('editName').enterKeyHint = isPoint ? 'next' : 'done';
  $('pointFields').hidden = !isPoint;
  const details = isPoint ? pointDetails(f.id) : {};
  for (const input of pointFields) input.value = details[input.name] || '';
  $('editNote').value = f.note;
  $('editInfo').textContent = isPoint
    ? Geo.fmt(f.coords[0])
    : `${f.coords.length} vértices, ${Geo.fmtLength(Geo.length(f.coords))}`;
  const dialog = $('editDialog');
  dialog.returnValue = '';
  dialog.onclose = () => {
    if (dialog.returnValue === 'delete') {
      if (confirm(`¿Borrar "${f.name}"?`) && deleteItems([f])) render();
      return;
    }
    // Guardar, Enter o cerrar con "atrás": conserva lo escrito.
    f.name = $('editName').value.trim() || f.name;
    f.note = $('editNote').value.trim();
    if (isPoint) {
      const entries = pointFields.map((input) => [input.name, input.value.trim()]);
      if (entries.some(([name, value]) => value !== (details[name] || ''))) {
        pendingPointDetails.set(f.id, Object.fromEntries(entries.filter(([, value]) => value)));
      }
    }
    save();
    render();
    if (dialog.returnValue === 'send') sendItems([f]);
  };
  dialog.showModal();
}
// Enter avanza por la ficha del punto y guarda el nombre de una línea.
$('editDialog').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing || e.target.tagName !== 'INPUT') return;
  e.preventDefault();
  if (e.target.enterKeyHint === 'next') {
    const next = pointFields[pointFields.indexOf(e.target) + 1] || $('editNote');
    next.focus();
  } else {
    $('editDialog').close('save');
  }
});

map.on('click', (e) => addVertex(e.latlng));
$('btnPoint').onclick = () => setMode('point');
$('btnLine').onclick = () => setMode('line');
$('btnCancel').onclick = () => setMode(null);
$('btnUndo').onclick = () => { draft.pop(); renderDraft(); };
$('btnDone').onclick = () => { if (draft.length > 1) finish('line', draft.slice()); };
$('btnHere').onclick = () => {
  if (!position) { say('Aún no hay señal GPS. Activa "Mi ubicación" y espera.'); locate(); return; }
  map.panTo(position);
  addVertex(L.latLng(position));
};

// ---------- Borrado ----------
function deleteItems(items) {
  const removed = new Set(items);
  if (save(features.filter((f) => !removed.has(f)), items)) return true;
  const message = 'No se pudo borrar. Intenta de nuevo.';
  if ($('listDialog').open) $('listStatus').textContent = message;
  else say(message);
  return false;
}

function selectionDescription(items) {
  const points = items.filter((f) => f.type === 'point').length;
  const lines = items.length - points;
  const counts = [];
  if (points) counts.push(points === 1 ? '1 punto' : `${points} puntos`);
  if (lines) counts.push(lines === 1 ? '1 línea' : `${lines} líneas`);
  return counts.join(' y ');
}

function deleteSelection(items) {
  if (!items.length) return false;
  let description = selectionDescription(items);
  if (items.length === 1) {
    const [item] = items;
    const type = item.type === 'point' ? 'el punto' : 'la línea';
    description = `${type} "${item.name}"`;
  }
  return confirm(`¿Borrar ${description}?`) && deleteItems(items);
}

function deletionMessage(items) {
  const verb = items.length === 1 ? 'Se borró' : 'Se borraron';
  return `${verb} ${selectionDescription(items)}.`;
}

function updateMapSelection() {
  const n = mapSelection.size;
  $('btnMapDelete').disabled = !n;
  $('btnMapDelete').textContent = n ? `Borrar (${n})` : 'Borrar';
}

function endMapSelection() {
  setMode(null);
  const button = $('btnMapSelect').hidden ? $('btnPoint') : $('btnMapSelect');
  button.focus({ preventScroll: true });
}

$('btnMapSelect').onclick = () => {
  setMode('delete');
  $('btnCancelDelete').focus({ preventScroll: true });
};
$('btnCancelDelete').onclick = endMapSelection;
$('btnMapDelete').onclick = () => {
  const items = [...mapSelection];
  if (!deleteSelection(items)) return;
  endMapSelection();
  say(deletionMessage(items));
};

// ---------- Ubicación ----------
let watching = false;
let follow = false;
function locate() {
  follow = true;
  if (position) map.setView(position, Math.max(map.getZoom(), 17));
  if (watching) return;
  if (!window.isSecureContext) { say('La ubicación solo funciona con una dirección https.'); return; }
  watching = true;
  say('Buscando tu ubicación…', 0);
  map.locate({ watch: true, enableHighAccuracy: true, timeout: 20000 });
}
map.on('locationfound', (e) => {
  const first = !position;
  position = [e.latlng.lat, e.latlng.lng];
  gpsLayer.clearLayers();
  L.circle(position, { radius: e.accuracy, color: '#4aa8ff', weight: 1, interactive: false }).addTo(gpsLayer);
  L.circleMarker(position, { radius: 8, color: '#fff', weight: 3, fillColor: '#1673e6', fillOpacity: 1, interactive: false }).addTo(gpsLayer);
  if (first) say(`Ubicación encontrada (precisión ±${Math.round(e.accuracy)} m)`);
  if (follow) { map.setView(position, Math.max(map.getZoom(), 17)); follow = false; }
});
map.on('locationerror', (e) => {
  if (e.code === 1) {
    map.stopLocate();
    watching = false;
    say('Permiso de ubicación negado. Actívalo en los ajustes del navegador.', 7000);
  } else {
    say('No hay señal GPS todavía. Sal a cielo abierto y espera.', 7000);
  }
});
$('btnLocate').onclick = locate;

// ---------- Lista ----------
const selected = () => {
  const ids = [...$('list').querySelectorAll('input:checked')].map((c) => Number(c.value));
  return features.filter((f) => ids.includes(f.id));
};
// El id de cada dato es el momento en que se creó: de ahí sale el día (hora del celular).
const dayOf = (f) => new Date(f.id).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

function updateSelection() {
  const items = selected();
  const n = items.length;
  const boxes = $('list').querySelectorAll('input');
  $('btnAll').textContent = boxes.length && n === boxes.length ? 'Quitar marcas' : 'Marcar todos';
  $('btnSendSelected').disabled = !n;
  $('btnSendSelected').textContent = n ? `Enviar seleccionados (${n})` : 'Marca lo que quieres enviar';
  $('btnGoToPoint').disabled = n !== 1 || items[0].type !== 'point';
  $('btnListDelete').disabled = !n;
  $('btnListDelete').textContent = n ? `Borrar (${n})` : 'Borrar';
  $('btnListDelete').setAttribute('aria-label', n ? `Borrar ${selectionDescription(items)}` : 'Borrar selección');
}
// Muestra los datos del día elegido ('' = todos), los más recientes primero.
function fillList() {
  const list = $('list');
  list.replaceChildren();
  $('listStatus').textContent = '';
  const day = $('day').value;
  const items = features.filter((f) => !day || dayOf(f) === day).sort((a, b) => b.id - a.id);
  let heading = '';
  for (const f of items) {
    if (dayOf(f) !== heading) {
      heading = dayOf(f);
      const title = document.createElement('li');
      title.className = 'day';
      title.textContent = heading;
      list.append(title);
    }
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.value = f.id;
    check.onchange = updateSelection;
    check.setAttribute('aria-label', `Seleccionar ${f.name}`);
    const label = document.createElement('label');
    label.className = 'check';
    label.append(check);
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `${f.type === 'point' ? '📍' : '📏'} ${f.name}`;
    button.onclick = () => {
      $('listDialog').close();
      map.fitBounds(L.latLngBounds(f.coords), { maxZoom: 18, padding: [40, 40] });
      edit(f);
    };
    const li = document.createElement('li');
    li.append(label, button);
    list.append(li);
  }
  if (!features.length) list.textContent = 'Todavía no hay datos. Usa "Punto" o "Línea".';
  $('filters').hidden = $('listButtons').hidden = !features.length;
  updateSelection();
}

function refreshList(day = '') {
  const counts = new Map();
  for (const f of [...features].sort((a, b) => b.id - a.id)) counts.set(dayOf(f), (counts.get(dayOf(f)) || 0) + 1);
  $('day').replaceChildren(
    new Option(`Todos los días (${features.length})`, ''),
    ...[...counts].map(([day, n]) => new Option(`${day} (${n})`, day)),
  );
  if (counts.has(day)) $('day').value = day;
  fillList();
}

$('btnList').onclick = () => {
  refreshList();
  $('listDialog').showModal();
};
$('day').onchange = fillList;
$('btnAll').onclick = () => {
  const boxes = [...$('list').querySelectorAll('input')];
  const mark = !boxes.every((b) => b.checked);
  boxes.forEach((b) => { b.checked = mark; });
  updateSelection();
};
$('btnSendSelected').onclick = () => {
  const items = selected();
  $('listDialog').close();
  sendItems(items);
};
$('btnGoToPoint').onclick = () => {
  const items = selected();
  if (items.length !== 1 || items[0].type !== 'point') return;
  $('listDialog').close();
  follow = false;
  map.setView(items[0].coords[0], Math.max(map.getZoom(), 18), { animate: false });
};
$('btnListDelete').onclick = () => {
  const items = selected();
  if (!deleteSelection(items)) return;
  render();
  refreshList($('day').value);
  $('listStatus').textContent = deletionMessage(items);
};

// ---------- Envío ----------
// La imagen se compone en un canvas con las teselas visibles y los dibujos.
function snapshot(visible) {
  const size = map.getSize();
  // Debajo del mapa se escriben las coordenadas, para que viajen dentro de la imagen.
  const lines = Geo.report(visible).split('\n').filter((l) => l && !l.startsWith('https:'));
  const shown = lines.length > 40 ? [...lines.slice(0, 39), '… (faltan datos: envía menos a la vez)'] : lines;
  const canvas = document.createElement('canvas');
  canvas.width = size.x;
  canvas.height = size.y + shown.length * 26 + 20;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#33474f';
  ctx.fillRect(0, 0, size.x, size.y);
  const base = map.getContainer().getBoundingClientRect();
  let count = 0;
  let offline = false;
  // Primero lo guardado (debajo) y encima Esri.
  const layers = [...map.getPane('tilePane').children].sort((a, b) => a.style.zIndex - b.style.zIndex);
  for (const layer of layers) {
    for (const img of layer.querySelectorAll('img')) {
      if (!img.complete || !img.naturalWidth) continue;
      const r = img.getBoundingClientRect();
      ctx.drawImage(img, r.left - base.left, r.top - base.top, r.width, r.height);
      count++;
      if (layer.style.zIndex === '1') offline = true;
    }
  }
  const px = (p) => map.latLngToContainerPoint(p);
  const label = (text, at) => {
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#102a33';
    ctx.strokeText(text, at.x + 12, at.y - 8);
    ctx.fillStyle = '#fff';
    ctx.fillText(text, at.x + 12, at.y - 8);
  };
  ctx.lineJoin = ctx.lineCap = 'round';
  for (const f of visible) {
    const pts = f.coords.map(px);
    if (f.type === 'line') {
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.strokeStyle = '#ffd400';
      ctx.lineWidth = 6;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, 9, 0, 2 * Math.PI);
      ctx.fillStyle = '#ffd400';
      ctx.fill();
      ctx.strokeStyle = '#102a33';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    label(f.name, pts[0]);
  }
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  ctx.fillRect(0, size.y - 18, size.x, 18);
  ctx.fillStyle = '#102a33';
  ctx.font = '10px system-ui, sans-serif';
  ctx.fillText(offline ? `${ESRI.attribution} · ${SENTINEL.attribution}` : ESRI.attribution, 4, size.y - 6, size.x - 8);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, size.y, size.x, canvas.height - size.y);
  ctx.fillStyle = '#102a33';
  ctx.font = '19px system-ui, sans-serif';
  shown.forEach((line, i) => ctx.fillText(line, 8, size.y + 28 + i * 26, size.x - 16));
  return { canvas, count };
}

let shareData = null;
// Envía los datos elegidos: los centra, espera el satélite (máximo 4 s) y abre el envío.
async function sendItems(items) {
  map.fitBounds(L.latLngBounds(items.flatMap((f) => f.coords)), { maxZoom: 17, padding: [40, 40], animate: false });
  say('Preparando…', 0);
  const loading = [];
  map.eachLayer((l) => { if (l instanceof L.GridLayer && l.isLoading()) loading.push(new Promise((ok) => l.once('load', ok))); });
  await Promise.race([Promise.all(loading), new Promise((ok) => setTimeout(ok, 4000))]);
  await new Promise((ok) => setTimeout(ok, 300));
  say('', 0);
  openSend(items);
}
$('btnSend').onclick = () => {
  if (!features.length) { say('Primero marca un punto o una línea.'); return; }
  // Solo se envía lo que se ve en la imagen.
  const view = map.getBounds();
  const visible = features.filter((f) => view.intersects(L.latLngBounds(f.coords)));
  if (!visible.length) { say('No hay datos en esta parte del mapa. Muévelo hasta verlos.'); return; }

  openSend(visible);
};
function openSend(visible) {
  const text = Geo.report(visible, pointDetails);
  const { canvas, count } = snapshot(visible);
  shareData = null;
  $('sendText').textContent = text;
  $('sendHint').textContent = count ? '' : 'El satélite no cargó: la imagen lleva tus dibujos y las coordenadas.';
  $('lnkWhatsapp').href = `https://wa.me/?text=${encodeURIComponent(text)}`;
  $('lnkMail').href = `mailto:?subject=${encodeURIComponent('Ubicaciones de campo')}&body=${encodeURIComponent(text)}`;
  $('btnShare').hidden = false;
  $('btnShare').disabled = true;
  $('fallback').hidden = true;
  const url = canvas.toDataURL('image/jpeg', 0.9);
  $('preview').src = url;
  $('lnkImage').href = url;
  // El archivo se prepara antes de tocar "Enviar": el navegador exige compartir al instante del toque.
  canvas.toBlob((blob) => {
    const data = blob && { files: [new File([blob], 'mapa.jpg', { type: 'image/jpeg' })], text, title: 'Ubicaciones de campo' };
    if (data && navigator.canShare?.(data)) {
      shareData = data;
      $('btnShare').disabled = false;
    } else {
      showFallback();
    }
  }, 'image/jpeg', 0.9);
  $('sendDialog').showModal();
}
function showFallback() {
  $('btnShare').hidden = true;
  $('fallback').hidden = false;
}
async function copyText() {
  try {
    await navigator.clipboard.writeText($('sendText').textContent);
    return true;
  } catch {
    return false;
  }
}
$('btnCopy').onclick = async () => {
  $('sendHint').textContent = (await copyText())
    ? 'Datos copiados. Ya puedes pegarlos.'
    : 'Mantén el dedo sobre el texto para copiarlo.';
};
$('btnShare').onclick = async () => {
  // Quedan copiadas por si la app elegida solo recibe la imagen.
  copyText().then((ok) => { if (ok) $('sendHint').textContent = 'Si no llegan los datos en texto, pégalos en el mensaje.'; });
  try {
    await navigator.share(shareData);
  } catch (err) {
    if (err.name !== 'AbortError') showFallback();
  }
};

// ---------- Guardar zona para ir sin señal ----------
$('btnZone').onclick = async () => {
  if (!globalThis.caches) { say('Para guardar zonas se necesita una dirección https.'); return; }
  if (!confirm('¿Guardar la zona que ves para usarla sin señal?\nSe verá con menos detalle: ríos y vías grandes.')) return;
  $('btnZone').disabled = true;
  try {
    await saveZone(map.getBounds(), Math.round(map.getZoom()),
      (done, total) => say(`Guardando ${Math.round(done / total * 100)} %…`, 0));
    say('Zona guardada. Ya puedes ir sin señal.', 6000);
  } catch (err) {
    say(err.message, 7000);
  }
  $('btnZone').disabled = false;
};

// ---------- Inicio ----------
render();
if (features.length) map.fitBounds(L.latLngBounds(features.flatMap((f) => f.coords)), { maxZoom: 17, padding: [40, 40] });
window.addEventListener('offline', () => say('Sin señal: puedes seguir marcando puntos y líneas.', 7000));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
