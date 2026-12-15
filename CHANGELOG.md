# Changelog

All notable changes to this project are documented here. Format: [Keep a Changelog](https://keepachangelog.com/), versioning: [SemVer](https://semver.org/).

## [Unreleased]
### Added
- Browser tab icon and logo: a speed-limit sign (`web/favicon.svg`, `favicon.ico`, `apple-touch-icon.png`, `icon-192/512.png`) on both the calculator and the map, a web app manifest, and the logo beside the page title. `tests/web_icons.test.mjs` checks the links and files.

## [0.7.0] - 2026-12-15
### Added
- Speed limit map (`web/map.html`): roads from OpenStreetMap through the Overpass API, drawn with Leaflet 1.9.4 (vendored, BSD-2) on OSM tiles. Solid lines are signed `maxspeed` values; dashed lines are the decree's defaults where no sign is mapped. Click a road to see the limit and its source, add it to a trip and open the trip in the calculator. Links to edit the area on OpenStreetMap so people can add missing signs. Arabic, French and English, with the language shared with the calculator.
- `web/osm.js` (maxspeed parsing, OSM road type to decree class, defaults, Overpass query, lengths) with `tests/web_osm.test.mjs`.
- Content-Security-Policy now allows OSM tiles and the Overpass API; geolocation only on this site.

## [0.6.0] - 2026-12-15
### Added
- Arabic (right to left) beside French and English: page texts, vehicle names, legal-basis notes, durations and units. On a first visit the page follows the browser's language. A test fails if a language is missing a text.

### Fixed
- The "Sign (km/h)" field label showed the word "sign" because two texts shared one key.

## [0.5.0] - 2026-12-14
### Fixed
- Speed limits checked against Decree n° 2-10-420 (art. 15-23):
  - Goods vehicles now follow the decree's weight bands: 3.5–12 t 90/100, 12–19 t 80/90, over 19 t 70/80 km/h (outside built-up areas / autoroute). The old `heavy_truck_over_10t` profile (80/90, 50 in towns) matched no band and is removed.
  - Voies express use the outside-built-up caps (art. 17), not the autoroute caps.
  - Unpaved tracks (`piste_rural`) are 30 km/h (art. 23), not 40.
  - Vehicles no longer cut a posted urban limit of 80 km/h (art. 15 allows it); vehicle caps in towns only apply where the decree or an operator sets one.
  - Driving-school and fleet-van caps are marked as operator policy (`policy_only`), not law.
### Added
- Web calculator (live at https://speed-limit-eta.vercel.app), French and English: vehicle, sections with posted limits, grades, surface and junctions; total time, range, per-section limit and its source; shareable trip link; table of the limits with their articles.
- Profiles `goods_3_5_to_12t`, `goods_12_to_19t`, `goods_over_19t`, `bus_3_5_to_10t`; `ROAD_CLASS_LEGAL_BASIS`; `VehicleProfile.legal_basis` and `policy_only`.
- `scripts/export_web_data.py` (web data generated from Python, checked by a test), `scripts/make_eta_fixtures.py` and Node tests that hold the web engine to the Python results; CI job for them; `vercel.json`.

## [0.1.0] - 2026-10-18
### Added
- Initial repository scaffold: README (with architecture, roadmap and an LLM-handoff section), LICENSE, .gitignore, CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, issue/PR templates, and wiki pages.
