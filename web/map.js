// Speed limit map: roads from OpenStreetMap (Overpass API) drawn with Leaflet, coloured
// by their signed limit, or by the legal default when no sign has been mapped yet.
// Nothing about the visitor is stored except the trip list and language, in this browser.
import { encodeRoute } from './engine.js';
import { CITIES, KEY, LANGS, MAP_UI, initialLang } from './map-i18n.js';
import { LEGEND, MIN_ZOOM, OVERPASS_URL, bboxKey, colorFor, editUrl, overpassQuery, roadsFromOverpass, segmentFor, snappedBbox, wayUrl } from './osm.js';

const L = window.L;
const $ = (id) => document.getElementById(id);
const store = (() => { try { return window.localStorage; } catch { return null; } })();
const TRIP_KEY = 'sle-map-trip';
let lang = initialLang(store, navigator.language);
const t = () => MAP_UI[lang];
let statusKey = null;
let statusArgs = [];

const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.append(...kids);
  return n;
};

function setStatus(key, ...args) {
  statusKey = key;
  statusArgs = args;
  const v = key ? t()[key] : '';
  $('map-status').textContent = typeof v === 'function' ? v(...args) : v;
}

let trip = [];
try { trip = JSON.parse(store?.getItem(TRIP_KEY) || '[]').filter((s) => s && s.c && Number(s.k) > 0); } catch { trip = []; }
const saveTrip = () => { try { store?.setItem(TRIP_KEY, JSON.stringify(trip)); } catch { /* not saved */ } };

const map = L.map('map', { zoomControl: true }).setView(CITIES.oujda, 15);
// OpenStreetMap's tile policy asks for attribution and a referrer that names the site.
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  referrerPolicy: 'strict-origin-when-cross-origin',
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" rel="noopener noreferrer" target="_blank">OpenStreetMap</a>',
}).addTo(map);
const roadsLayer = L.layerGroup().addTo(map);

const cache = new Map();
let inflight = null;
let timer = null;

function roadLabel(r) {
  return r.names[lang] || r.name || (r.ref ? r.ref : t().unnamed);
}

function popupFor(road) {
  const L2 = t();
  const lim = road.limit;
  const big = lim.kmh != null ? `${lim.kmh} ${L2.kmh}` : L2.range(lim.range[0], lim.range[1]);
  const source = lim.source === 'sign' ? L2.sourceSign : lim.source === 'implicit' ? L2.sourceImplicit : L2.sourceDefault;
  const add = el('button', { type: 'button', class: 'primary small' }, L2.addRoute);
  const note = el('p', { class: 'hint', role: 'status' });
  add.addEventListener('click', () => {
    trip.push(segmentFor(road));
    saveTrip();
    renderTrip();
    note.textContent = t().added;
  });
  return el('div', { class: 'popup', dir: lang === 'ar' ? 'rtl' : 'ltr' },
    el('strong', {}, roadLabel(road)),
    el('p', { class: 'popup-limit' }, `${L2.limit}: ${big}`),
    el('p', { class: 'hint' }, source),
    el('p', { class: 'hint' }, L2.length(road.km)),
    add, note,
    el('p', {}, el('a', { href: wayUrl(road.id), rel: 'noopener noreferrer', target: '_blank' }, L2.viewOsm)));
}

function draw(roads) {
  roadsLayer.clearLayers();
  for (const r of roads) {
    const lim = r.limit;
    const shown = lim.kmh != null ? lim.kmh : null;
    const line = L.polyline(r.points, {
      color: colorFor(shown),
      weight: lim.source === 'default' ? 4 : 5,
      opacity: 0.9,
      dashArray: lim.source === 'default' ? '6 7' : null,
    });
    line.bindPopup(() => popupFor(r));
    roadsLayer.addLayer(line);
  }
  setStatus('loaded', roads.length, roads.filter((r) => r.limit.source !== 'default').length);
}

async function load() {
  updateEditLink();
  if (map.getZoom() < MIN_ZOOM) {
    roadsLayer.clearLayers();
    setStatus('zoomIn');
    return;
  }
  const b = map.getBounds();
  const box = snappedBbox({ south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() });
  const key = bboxKey(box);
  if (cache.has(key)) { draw(cache.get(key)); return; }
  if (inflight) inflight.abort();
  inflight = new AbortController();
  setStatus('loading');
  try {
    const res = await fetch(OVERPASS_URL, {
      method: 'POST',
      body: new URLSearchParams({ data: overpassQuery(box) }),
      signal: inflight.signal,
      referrerPolicy: 'strict-origin-when-cross-origin',
    });
    if (!res.ok) throw new Error(String(res.status));
    const roads = roadsFromOverpass(await res.json());
    cache.set(key, roads);
    if (cache.size > 30) cache.delete(cache.keys().next().value);
    draw(roads);
  } catch (e) {
    if (e.name !== 'AbortError') setStatus('error');
  }
}

function updateEditLink() {
  const c = map.getCenter();
  $('edit-here').href = editUrl(c.lat, c.lng, Math.max(map.getZoom(), 16));
}

function renderTrip() {
  const L2 = t();
  const km = Math.round(trip.reduce((a, s) => a + Number(s.k), 0) * 10) / 10;
  $('trip-summary').textContent = trip.length ? L2.tripKm(trip.length, km) : L2.tripEmpty;
  $('trip').replaceChildren(...trip.map((s) => el('li', {}, `${s.n || L2.unnamed} · ${s.k} km${s.p ? ` · ${s.p} ${L2.kmh}` : ''}`)));
  $('open-calc').href = trip.length ? `index.html#r=${encodeRoute({ v: 'passenger', d: 0.5, s: trip })}` : 'index.html';
  $('clear-trip').disabled = !trip.length;
}

function renderLegend() {
  const L2 = t();
  const swatch = (color, dashed) => el('span', { class: `swatch${dashed ? ' dashed' : ''}` }, el('span', {}));
  const items = LEGEND.map((v) => {
    const s = swatch();
    s.firstChild.style.background = colorFor(v);
    return el('span', { class: 'legend-item' }, s, `${v} ${L2.kmh}`);
  });
  const def = swatch(null, true);
  def.firstChild.style.background = colorFor(null);
  $('legend').replaceChildren(el('strong', {}, `${L2.legend}: `), ...items,
    el('span', { class: 'legend-item' }, el('span', { class: 'swatch' }, el('span', { class: 'solid' })), L2.sign),
    el('span', { class: 'legend-item' }, def, L2.def));
}

function applyLang() {
  const L2 = t();
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.title = L2.docTitle;
  $('locale').value = lang;
  document.querySelectorAll('[data-t]').forEach((n) => { n.textContent = L2[n.dataset.t]; });
  $('city').replaceChildren(el('option', { value: '' }, '—'), ...Object.keys(CITIES).map((k) => el('option', { value: k }, L2.cities[k])));
  renderLegend();
  renderTrip();
  setStatus(statusKey, ...statusArgs);
  map.closePopup();
}

$('locale').addEventListener('change', (e) => {
  if (!LANGS.includes(e.target.value)) return;
  lang = e.target.value;
  try { store?.setItem(KEY, lang); } catch { /* not saved */ }
  applyLang();
});
$('city').addEventListener('change', (e) => { if (CITIES[e.target.value]) map.setView(CITIES[e.target.value], 15); });
$('locate').addEventListener('click', () => {
  if (!navigator.geolocation) { setStatus('locateFail'); return; }
  navigator.geolocation.getCurrentPosition(
    (p) => map.setView([p.coords.latitude, p.coords.longitude], 16),
    () => setStatus('locateFail'),
    { enableHighAccuracy: false, timeout: 10000 });
});
$('clear-trip').addEventListener('click', () => { trip = []; saveTrip(); renderTrip(); });
map.on('moveend', () => { clearTimeout(timer); timer = setTimeout(load, 700); });

applyLang();
load();
