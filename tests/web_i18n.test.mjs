// The page must have the same texts in Arabic, French and English.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// app.js touches the DOM, so read its text tables without running it.
const src = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
const uiSrc = src.slice(src.indexOf('const UI = {'), src.indexOf('\nconst VEHICLE_LABELS'));
const vehSrc = src.slice(src.indexOf('const VEHICLE_LABELS = {'), src.indexOf('\nconst SURFACE'));
// eslint-disable-next-line no-new-func
const UI = new Function(`${uiSrc}; return UI;`)();
const VEHICLE_LABELS = new Function(`${vehSrc}; return VEHICLE_LABELS;`)();

function shape(obj, prefix = '') {
  return Object.entries(obj).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? shape(v, `${prefix}${k}.`) : [`${prefix}${k}`])).sort();
}

test('Arabic, French and English define the same page texts', () => {
  assert.deepEqual(Object.keys(UI).sort(), ['ar', 'en', 'fr']);
  for (const lang of ['ar', 'en']) assert.deepEqual(shape(UI[lang]), shape(UI.fr), lang);
  for (const lang of ['ar', 'fr', 'en']) assert.equal(UI[lang].ex.length, 4);
});

test('Arabic and French name every vehicle', () => {
  assert.deepEqual(Object.keys(VEHICLE_LABELS.ar).sort(), Object.keys(VEHICLE_LABELS.fr).sort());
});
