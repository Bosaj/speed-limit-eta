// Speed Limit ETA web calculator. Runs in the browser; the route can be shared
// as a link (#r=…). No map or routing service: the user enters road sections.
import {
  ROAD_BASIS,
  ROAD_CLASSES,
  ROAD_LIMITS,
  VEHICLES,
  calculateEta,
  decodeRoute,
  encodeRoute,
  formatDuration,
} from './engine.js';

const UI = {
  fr: {
    tagline: 'Combien de temps dure un trajet au Maroc en respectant les limitations de vitesse ?',
    mapLink: 'Voir les limitations sur la carte →',
    language: 'Langue',
    vehicleTitle: 'Véhicule',
    traffic: 'Circulation aux carrefours',
    trafficLight: 'Fluide', trafficNormal: 'Normale', trafficHeavy: 'Dense',
    routeTitle: 'Itinéraire, tronçon par tronçon',
    routeHint: 'Ajoutez chaque partie du trajet avec sa longueur. Si un panneau indique une autre limite, saisissez-la : elle remplace la valeur par défaut.',
    example: 'Exemple', addSegment: 'Ajouter un tronçon',
    name: 'Nom (facultatif)', roadType: 'Type de route', km: 'Longueur (km)', posted: 'Panneau (km/h)', grade: 'Pente (%)', surface: 'Revêtement',
    surfGood: 'Bon', surfFair: 'Moyen', surfPoor: 'Mauvais',
    junctions: 'Carrefours et péages', stops: 'Stops', lights: 'Feux', roundabouts: 'Ronds-points', tolls: 'Péages',
    remove: 'Supprimer ce tronçon',
    resultTitle: 'Temps estimé',
    noRoute: 'Ajoutez au moins un tronçon avec une longueur.',
    range: (a, b) => `entre ${a} et ${b}`,
    distance: 'Distance', avg: 'Moyenne',
    colSection: 'Tronçon', colLimit: 'Limite appliquée', colSpeed: 'Vitesse retenue', colTime: 'Temps', colWhy: 'Source',
    postedTag: 'panneau', cappedBy: 'limitée pour ce véhicule',
    copyLink: 'Copier le lien du trajet', copied: 'Lien copié.', copyFail: 'Copie impossible : copiez l’adresse de la page.',
    lawTitle: 'Limitations de vitesse utilisées (km/h)',
    lawNote: 'Les panneaux priment toujours. Dans les agglomérations, la limite de 60 km/h peut être portée à 80 km/h sur certains axes (art. 15). Les profils « auto-école » et « limiteur 110 » ajoutent des plafonds choisis par l’opérateur, pas par la loi. Ce calcul est une estimation, pas un avis juridique.',
    lawSource: 'Source : décret n° 2-10-420 du 29 septembre 2010 (loi 52-05), articles 15 à 23, texte consulté le 14/12/2026 :',
    colVehicle: 'Véhicule', colTown: 'Agglomération', colOutside: 'Hors agglomération', colAutoroute: 'Autoroute', colBasis: 'Base',
    policy: 'choix de l’opérateur',
    footer: 'Speed Limit ETA · estimation aux vitesses légales, sans compte et sans envoi de données',
    road: {
      autoroute_adm: 'Autoroute', voie_express: 'Voie express', route_nationale: 'Route nationale', route_regionale: 'Route régionale',
      route_provinciale: 'Route provinciale', urban_arterial: 'Agglomération', urban_school_zone: 'Zone scolaire (panneau)', piste_rural: 'Piste non revêtue',
    },
    ex: ['Sortie de ville', 'Autoroute', 'Route nationale', 'Arrivée'],
    kmh: 'km/h', kmUnit: 'km',
  },
  en: {
    tagline: 'How long does a trip in Morocco take at the legal speed limits?',
    mapLink: 'See the speed limits on a map →',
    language: 'Language',
    vehicleTitle: 'Vehicle',
    traffic: 'Traffic at junctions',
    trafficLight: 'Light', trafficNormal: 'Normal', trafficHeavy: 'Heavy',
    routeTitle: 'Route, section by section',
    routeHint: 'Add each part of the trip with its length. If a sign shows a different limit, enter it: it replaces the default.',
    example: 'Example', addSegment: 'Add a section',
    name: 'Name (optional)', roadType: 'Road type', km: 'Length (km)', posted: 'Sign (km/h)', grade: 'Grade (%)', surface: 'Surface',
    surfGood: 'Good', surfFair: 'Fair', surfPoor: 'Poor',
    junctions: 'Junctions and tolls', stops: 'Stop signs', lights: 'Traffic lights', roundabouts: 'Roundabouts', tolls: 'Toll plazas',
    remove: 'Remove this section',
    resultTitle: 'Estimated time',
    noRoute: 'Add at least one section with a length.',
    range: (a, b) => `between ${a} and ${b}`,
    distance: 'Distance', avg: 'Average',
    colSection: 'Section', colLimit: 'Limit used', colSpeed: 'Speed used', colTime: 'Time', colWhy: 'Source',
    postedTag: 'sign', cappedBy: 'capped for this vehicle',
    copyLink: 'Copy trip link', copied: 'Link copied.', copyFail: 'Copy is blocked here: copy the page address instead.',
    lawTitle: 'Speed limits used (km/h)',
    lawNote: 'Signs always win. In towns the 60 km/h limit can be raised to 80 km/h on some roads (art. 15). The driving-school and 110 limiter profiles add caps chosen by the operator, not the law. This is an estimate, not legal advice.',
    lawSource: 'Source: Decree n° 2-10-420 of 29 September 2010 (Law 52-05), articles 15 to 23, text read on 14 Dec 2026:',
    colVehicle: 'Vehicle', colTown: 'Built-up area', colOutside: 'Outside built-up areas', colAutoroute: 'Autoroute', colBasis: 'Basis',
    policy: 'operator choice',
    footer: 'Speed Limit ETA · legal-speed estimate, no account, nothing sent anywhere',
    road: {
      autoroute_adm: 'Autoroute', voie_express: 'Expressway (voie express)', route_nationale: 'National road', route_regionale: 'Regional road',
      route_provinciale: 'Provincial road', urban_arterial: 'Built-up area', urban_school_zone: 'School zone (signed)', piste_rural: 'Unpaved track',
    },
    ex: ['Leaving town', 'Autoroute', 'National road', 'Arrival'],
    kmh: 'km/h', kmUnit: 'km',
  },
  ar: {
    tagline: 'كم يستغرق مشوار في المغرب مع احترام حدود السرعة القانونية؟',
    mapLink: 'شاهد حدود السرعة على الخريطة ←',
    language: 'اللغة',
    vehicleTitle: 'المركبة',
    traffic: 'حركة المرور عند التقاطعات',
    trafficLight: 'خفيفة', trafficNormal: 'عادية', trafficHeavy: 'كثيفة',
    routeTitle: 'المسار، جزءًا بجزء',
    routeHint: 'أضف كل جزء من الرحلة مع طوله. إذا أظهرت لافتة حدًا مختلفًا للسرعة فأدخله: سيحل محل القيمة الافتراضية.',
    example: 'مثال', addSegment: 'إضافة جزء',
    name: 'الاسم (اختياري)', roadType: 'نوع الطريق', km: 'الطول (كم)', posted: 'اللافتة (كم/س)', grade: 'الانحدار (٪)', surface: 'حالة الطريق',
    surfGood: 'جيدة', surfFair: 'متوسطة', surfPoor: 'سيئة',
    junctions: 'التقاطعات والأداء', stops: 'علامات قف', lights: 'إشارات ضوئية', roundabouts: 'دوّارات', tolls: 'محطات الأداء',
    remove: 'حذف هذا الجزء',
    resultTitle: 'المدة التقديرية',
    noRoute: 'أضف جزءًا واحدًا على الأقل مع طوله.',
    range: (a, b) => `بين ${a} و${b}`,
    distance: 'المسافة', avg: 'المتوسط',
    colSection: 'الجزء', colLimit: 'الحد المطبّق', colSpeed: 'السرعة المعتمدة', colTime: 'المدة', colWhy: 'المصدر',
    postedTag: 'لافتة', cappedBy: 'محدودة لهذه المركبة',
    copyLink: 'نسخ رابط المسار', copied: 'تم نسخ الرابط.', copyFail: 'النسخ غير ممكن هنا: انسخ عنوان الصفحة.',
    lawTitle: 'حدود السرعة المستعملة (كم/س)',
    lawNote: 'اللافتات لها الأولوية دائمًا. داخل التجمعات العمرانية يمكن رفع حد 60 كم/س إلى 80 كم/س في بعض المحاور (المادة 15). ملفا «مدرسة تعليم السياقة» و«محدِّد 110» يضيفان سقوفًا يختارها المشغّل وليس القانون. هذا الحساب تقدير وليس استشارة قانونية.',
    lawSource: 'المصدر: المرسوم رقم 2-10-420 الصادر في 29 شتنبر 2010 (القانون 52-05)، المواد من 15 إلى 23، نص اطُّلع عليه في 14/12/2026:',
    colVehicle: 'المركبة', colTown: 'داخل التجمعات', colOutside: 'خارج التجمعات', colAutoroute: 'الطريق السيار', colBasis: 'السند',
    policy: 'اختيار المشغّل',
    footer: 'Speed Limit ETA · تقدير بالسرعات القانونية، بدون حساب وبدون إرسال أي بيانات',
    road: {
      autoroute_adm: 'طريق سيار', voie_express: 'طريق سريع', route_nationale: 'طريق وطنية', route_regionale: 'طريق جهوية',
      route_provinciale: 'طريق إقليمية', urban_arterial: 'داخل تجمع عمراني', urban_school_zone: 'منطقة مدرسية (بلافتة)', piste_rural: 'مسلك غير معبّد',
    },
    ex: ['الخروج من المدينة', 'الطريق السيار', 'الطريق الوطنية', 'الوصول'],
    kmh: 'كم/س', kmUnit: 'كم',
  },
};


const VEHICLE_LABELS = {
  fr: {
    passenger: 'Voiture, moto ou véhicule ≤ 3,5 t (taxis cat. 1-2)',
    probationary_90: 'Conducteur en période probatoire (90 km/h max)',
    goods_3_5_to_12t: 'Marchandises 3,5 à 12 t',
    goods_12_to_19t: 'Marchandises 12 à 19 t',
    goods_over_19t: 'Marchandises plus de 19 t',
    bus_3_5_to_10t: 'Autocar ou bus 3,5 à 10 t',
    driving_school: 'Leçon d’auto-école (plafonds du moniteur)',
    fleet_van: 'Utilitaire ≤ 3,5 t avec limiteur 110 km/h',
  },
  ar: {
    passenger: 'سيارة أو دراجة نارية أو مركبة حتى 3,5 طن (سيارات الأجرة صنف 1 و2)',
    probationary_90: 'سائق في فترة الاختبار (90 كم/س كحد أقصى)',
    goods_3_5_to_12t: 'نقل البضائع من 3,5 إلى 12 طن',
    goods_12_to_19t: 'نقل البضائع من 12 إلى 19 طن',
    goods_over_19t: 'نقل البضائع أكثر من 19 طن',
    bus_3_5_to_10t: 'حافلة أو حافلة سياحية من 3,5 إلى 10 طن',
    driving_school: 'درس في مدرسة تعليم السياقة (سقوف المدرّب)',
    fleet_van: 'مركبة نفعية حتى 3,5 طن بمحدِّد سرعة 110 كم/س',
  },
};

const SURFACE = { good: 1, fair: 0.85, poor: 0.7 };
const $ = (s) => document.querySelector(s);
let locale = null;
try { locale = localStorage.getItem('sle-locale'); } catch { locale = null; }
if (!UI[locale]) {
  // First visit: follow the browser's language when we have it, else French.
  const nav = ((typeof navigator !== 'undefined' && navigator.language) || 'fr').slice(0, 2).toLowerCase();
  locale = UI[nav] ? nav : 'fr';
}
const t = (k) => UI[locale][k];
// Legal-basis strings come from the Python engine in English.
const basisText = (b) => {
  if (locale === 'fr') {
    return b.replace('Decree', 'Décret').replace('Operator policy', 'Choix de l’opérateur')
      .replace('company limiter', 'limiteur de l’entreprise')
      .replace('Posted limit (usual value; check the signs)', 'Panneau (valeur usuelle, à vérifier)');
  }
  if (locale === 'ar') {
    return b.replace('Posted limit (usual value; check the signs)', 'اللافتة (قيمة معتادة، تحقّق من اللافتات)')
      .replace('Operator policy', 'اختيار المشغّل')
      .replace('company limiter', 'محدِّد سرعة الشركة')
      .replace(/Decree 2-10-420, art\. ([\d, ]+)/, (_, arts) => `المرسوم 2-10-420، ${arts.includes(',') ? 'المواد' : 'المادة'} ${arts.trim()}`);
  }
  return b;
};
// Durations and units in the chosen language (the engine formats in Latin units).
const dur = (sec) => (locale === 'ar' ? formatDuration(sec).replace(' h ', ' س ').replace(' min', ' د') : formatDuration(sec));
const vLabel = (id) => VEHICLE_LABELS[locale]?.[id] || VEHICLES[id].label;

let state = { v: 'passenger', d: 0.5, s: [] };

function example() {
  return {
    v: 'passenger', d: 0.5,
    s: [
      { n: t('ex')[0], c: 'urban_arterial', k: 6, tl: 4, ra: 2 },
      { n: t('ex')[1], c: 'autoroute_adm', k: 150, tp: 2 },
      { n: t('ex')[2], c: 'route_nationale', k: 40, g: 4, ra: 1 },
      { n: t('ex')[3], c: 'urban_arterial', k: 3, tl: 2 },
    ],
  };
}

function toSegments() {
  const density = Number(state.d) || 0.5;
  return state.s
    .filter((s) => Number(s.k) > 0)
    .map((s) => {
      const ints = [];
      const add = (kind, count) => {
        if (Number(count) > 0) ints.push({ kind, count: Math.round(Number(count)), trafficDensity: density });
      };
      add('stop_sign', s.st);
      add('traffic_light', s.tl);
      add('roundabout', s.ra);
      add('toll_plaza', s.tp);
      return {
        name: s.n || '',
        roadClass: s.c,
        lengthKm: Number(s.k),
        postedLimitKmh: Number(s.p) > 0 ? Number(s.p) : undefined,
        gradePct: Math.max(-15, Math.min(15, Number(s.g) || 0)),
        surfaceQuality: SURFACE[s.q || 'good'] ?? 1,
        intersections: ints,
      };
    });
}

function field(labelKey, input) {
  const l = document.createElement('label');
  const sp = document.createElement('span');
  sp.textContent = t(labelKey);
  l.append(sp, input);
  return l;
}

function numInput(value, attrs, onInput) {
  const i = document.createElement('input');
  i.type = 'number';
  i.inputMode = 'decimal';
  Object.assign(i, attrs);
  i.value = value ?? '';
  i.addEventListener('input', () => onInput(i.value));
  return i;
}

function renderSegments() {
  const box = $('#segments');
  box.replaceChildren();
  state.s.forEach((s, idx) => {
    const row = document.createElement('div');
    row.className = 'seg';
    const num = document.createElement('div');
    num.className = 'num';
    num.textContent = String(idx + 1);

    const name = document.createElement('input');
    name.type = 'text';
    name.maxLength = 40;
    name.value = s.n || '';
    name.addEventListener('input', () => { s.n = name.value; update(); });

    const road = document.createElement('select');
    for (const c of ROAD_CLASSES) {
      const o = document.createElement('option');
      o.value = c;
      o.textContent = `${t('road')[c]} · ${ROAD_LIMITS[c]}`;
      road.append(o);
    }
    road.value = s.c;
    road.addEventListener('change', () => { s.c = road.value; update(); });

    const surf = document.createElement('select');
    [['good', 'surfGood'], ['fair', 'surfFair'], ['poor', 'surfPoor']].forEach(([v, k]) => {
      const o = document.createElement('option');
      o.value = v;
      o.textContent = t(k);
      surf.append(o);
    });
    surf.value = s.q || 'good';
    surf.addEventListener('change', () => { s.q = surf.value; update(); });

    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'remove';
    rm.textContent = '✕';
    rm.title = t('remove');
    rm.setAttribute('aria-label', t('remove'));
    rm.addEventListener('click', () => { state.s.splice(idx, 1); renderSegments(); update(); });

    const det = document.createElement('details');
    if (s.st || s.tl || s.ra || s.tp) det.open = true;
    const sum = document.createElement('summary');
    sum.textContent = t('junctions');
    const j = document.createElement('div');
    j.className = 'junctions';
    [['st', 'stops'], ['tl', 'lights'], ['ra', 'roundabouts'], ['tp', 'tolls']].forEach(([key, lab]) => {
      j.append(field(lab, numInput(s[key], { min: 0, max: 200, step: 1 }, (v) => { s[key] = v; update(); })));
    });
    det.append(sum, j);

    row.append(
      num,
      field('name', name),
      field('roadType', road),
      field('km', numInput(s.k, { min: 0.1, max: 3000, step: 0.1 }, (v) => { s.k = v; update(); })),
      field('posted', numInput(s.p, { min: 10, max: 140, step: 10 }, (v) => { s.p = v; update(); })),
      field('grade', numInput(s.g, { min: -15, max: 15, step: 0.5 }, (v) => { s.g = v; update(); })),
      field('surface', surf),
      rm,
      det,
    );
    box.append(row);
  });
}

function cell(text, cls) {
  const td = document.createElement('td');
  if (cls) td.className = cls;
  td.textContent = text;
  return td;
}

function headRow(keys) {
  const tr = document.createElement('tr');
  keys.forEach((k) => {
    const th = document.createElement('th');
    th.textContent = t(k);
    tr.append(th);
  });
  return tr;
}

function renderResult() {
  const out = $('#result');
  const segs = toSegments();
  const msg = (text, cls) => {
    const p = document.createElement('p');
    p.className = cls;
    p.textContent = text;
    out.replaceChildren(p);
  };
  if (!segs.length) return msg(t('noRoute'), 'hint');
  let eta;
  try {
    eta = calculateEta(segs, state.v);
  } catch (e) {
    return msg(e.message, 'error');
  }
  const big = document.createElement('div');
  big.className = 'big';
  const time = document.createElement('div');
  time.className = 'time';
  time.textContent = dur(eta.totalSec);
  const sub = document.createElement('div');
  sub.className = 'sub';
  sub.textContent = `${t('range')(dur(eta.optimisticSec), dur(eta.conservativeSec))} · ${t('distance')} ${eta.totalDistanceKm.toFixed(1)} ${t('kmUnit')} · ${t('avg')} ${Math.round(eta.averageKmh)} ${t('kmh')}`;
  big.append(time, sub);

  const table = document.createElement('table');
  table.append(headRow(['colSection', 'colLimit', 'colSpeed', 'colTime', 'colWhy']));
  eta.segments.forEach((d, i) => {
    const tr = document.createElement('tr');
    tr.append(
      cell(`${i + 1}. ${d.name || t('road')[d.roadClass]} · ${d.lengthKm} ${t('kmUnit')}`),
      cell(`${d.legalLimitKmh} ${t('kmh')}`, 'num'),
      cell(`${Math.round(d.effectiveTargetKmh)} ${t('kmh')}`, 'num'),
      cell(dur(d.totalSec), 'num'),
    );
    const why = document.createElement('td');
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = d.limitSource === 'posted' ? t('postedTag') : basisText(d.basis);
    why.append(tag);
    if (d.cappedByVehicle) {
      const c = document.createElement('span');
      c.className = 'tag capped';
      c.textContent = t('cappedBy');
      why.append(' ', c);
    }
    tr.append(why);
    table.append(tr);
  });
  const wrap = document.createElement('div');
  wrap.className = 'scroll';
  wrap.append(table);
  out.replaceChildren(big, wrap);
  return undefined;
}

function renderLaw() {
  const table = document.createElement('table');
  table.append(headRow(['colVehicle', 'colTown', 'colOutside', 'colAutoroute', 'colBasis']));
  for (const [id, v] of Object.entries(VEHICLES)) {
    const tr = document.createElement('tr');
    tr.append(
      cell(vLabel(id)),
      cell(String(Math.min(ROAD_LIMITS.urban_arterial, v.urban_cap_kmh)), 'num'),
      cell(String(Math.min(ROAD_LIMITS.route_nationale, v.rural_cap_kmh, v.max_legal_speed_kmh)), 'num'),
      cell(String(Math.min(ROAD_LIMITS.autoroute_adm, v.autoroute_cap_kmh, v.max_legal_speed_kmh)), 'num'),
      cell(v.policy_only ? `${basisText(v.legal_basis)} (${t('policy')})` : basisText(v.legal_basis)),
    );
    table.append(tr);
  }
  const roads = document.createElement('p');
  roads.className = 'hint';
  roads.textContent = ROAD_CLASSES.map((c) => `${t('road')[c]}: ${ROAD_LIMITS[c]} (${basisText(ROAD_BASIS[c])})`).join(' · ');
  const wrap = document.createElement('div');
  wrap.className = 'scroll';
  wrap.append(table);
  $('#law').replaceChildren(wrap, roads);
}

function renderVehicles() {
  const sel = $('#vehicle');
  sel.replaceChildren(
    ...Object.keys(VEHICLES).map((id) => {
      const o = document.createElement('option');
      o.value = id;
      o.textContent = vLabel(id);
      return o;
    }),
  );
  sel.value = state.v;
  const v = VEHICLES[state.v];
  $('#vehicle-basis').textContent = v.policy_only ? `${basisText(v.legal_basis)} (${t('policy')})` : basisText(v.legal_basis);
}

function applyLocale() {
  document.documentElement.lang = locale;
  document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
  $('#locale').value = locale;
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  renderVehicles();
  renderSegments();
  renderLaw();
  renderResult();
}

function update() {
  renderResult();
  history.replaceState(null, '', `#r=${encodeRoute(state)}`);
}

function load() {
  const m = /^#r=(.+)$/.exec(location.hash);
  if (m) {
    try {
      const r = decodeRoute(m[1]);
      if (r && Array.isArray(r.s) && VEHICLES[r.v]) {
        state = { v: r.v, d: Number(r.d) || 0.5, s: r.s.filter((s) => s && ROAD_CLASSES.includes(s.c)) };
        return;
      }
    } catch {
      /* broken link: fall back to the example */
    }
  }
  state = example();
}

$('#locale').addEventListener('change', (e) => {
  locale = e.target.value;
  try { localStorage.setItem('sle-locale', locale); } catch { /* private mode */ }
  applyLocale();
});
$('#vehicle').addEventListener('change', (e) => { state.v = e.target.value; renderVehicles(); update(); });
$('#traffic').addEventListener('change', (e) => { state.d = Number(e.target.value); update(); });
$('#add-btn').addEventListener('click', () => {
  state.s.push({ c: 'route_nationale', k: '' });
  renderSegments();
  update();
});
$('#example-btn').addEventListener('click', () => { state = example(); $('#traffic').value = '0.5'; applyLocale(); update(); });
$('#copy-btn').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    $('#copy-status').textContent = t('copied');
  } catch {
    $('#copy-status').textContent = t('copyFail');
  }
});

load();
$('#traffic').value = String(state.d);
applyLocale();
update();
