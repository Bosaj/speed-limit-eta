# Speed-Limit ETA

> Estimate journey time from the speed limits along a route, for roads where navigation apps have poor data.

**Status:** live at **[speed-limit-eta.vercel.app](https://speed-limit-eta.vercel.app)** (v0.7): a web calculator and a speed limit map on top of the engine in `src/speed_limit_eta`. Speed limits checked against Decree n° 2-10-420 on 2026-12-14. **Feasibility rating:** 3/10 — navigation apps already estimate ETAs; only useful where their data is weak.
**Idea:** #06 in the owner's ideas backlog. **Author:** Oussama Elhadji (`@Bosaj`) <oussousselhadji@gmail.com>.

---

## Problem

On some Moroccan rural and regional roads, ETAs are unreliable and speed-limit data is incomplete.

## Why build it (gap analysis)

Google Maps and Waze use live traffic, so a standalone tool needs a clear advantage: transparency (show the limit of each segment), a "legal-speed" ETA for fleets and driving schools, and community-added speed-limit signs where OSM is missing data.

## Prior art & open bases to fork

- [OSM Key:maxspeed](https://wiki.openstreetmap.org/wiki/Key:maxspeed) — How speed limits are tagged in OpenStreetMap.
- [Project-OSRM/osrm-backend](https://github.com/Project-OSRM/osrm-backend) — Fast routing engine on OSM data.
- [valhalla/valhalla](https://github.com/valhalla/valhalla) — Routing engine with costing models.
- [graphhopper/graphhopper](https://github.com/graphhopper/graphhopper) — Routing engine, Java.

## Proposed architecture

1. Route: OSRM or Valhalla on Morocco OSM extract.
2. Segment speeds: OSM maxspeed, else Moroccan default limits by road class, else community reports.
3. ETA: sum of segment length / speed, with a per-segment breakdown and a confidence score.
4. Contribute: photo of a speed sign, location and value, reviewed before export to OSM.

## Tech stack (proposed)

- Valhalla or OSRM (Docker)
- MapLibre GL web map
- PostGIS for community reports

## Roadmap

- v0.1 — Route + segment speed table for Morocco.
- v0.2 — ETA with confidence and breakdown.
- v0.3 — Community speed-sign reports.
- v0.4 — Fleet / driving-school mode.

---

## For LLM agents & contributors continuing this project

The engine and a public web calculator exist (see "Use it" below). If you are an AI agent asked to "continue developing", read this section first.

- Moroccan default limits by road class must come from the official Code de la route; cite it in code.
- Do not compete with live traffic ETAs; position as transparent "legal-speed" ETA.

**Ground rules:** keep this README in sync with reality as you build; prefer forking/reusing the bases above over greenfield code; write tests for anything correctness-critical; never commit secrets (see `.gitignore`); follow Conventional Commits (see `CONTRIBUTING.md`).

## Use it

Open **https://speed-limit-eta.vercel.app** (Arabic, French or English; Arabic is right to left, and the browser remembers the choice). Pick the vehicle, add each section of the trip (road type, length, and the posted limit if a sign differs), optionally grades, surface, stops, lights, roundabouts and tolls. The page shows the time at legal speeds, a range, and which limit each section used and why. The trip is kept in the link, so it can be shared. The calculator sends nothing to a server and does no routing: you enter the sections.

### Speed limit map

**https://speed-limit-eta.vercel.app/map.html** shows the limits on a map (Leaflet with OpenStreetMap tiles). When you zoom in to a neighbourhood, the page asks the free Overpass API for the roads in view and colours each one:

- **Solid line:** a `maxspeed` that OpenStreetMap volunteers added from the real sign (or `MA:urban` / `MA:rural` / `MA:motorway`).
- **Dashed line:** no sign mapped yet, so the legal default from the decree. Roads that can run through towns or open country show both values (60 km/h in town, the open-road limit outside), because OSM tags don't say which stretch is which.

Click a road to see its limit and where it comes from, add it to a trip and open the trip in the calculator. The community part is OpenStreetMap itself: a missing or wrong sign is fixed there with a free account (the page links to the right spot), and it shows on the map after the next data update. Please add only signs you have seen yourself. The map follows the [OSM tile](https://operations.osmfoundation.org/policies/tiles/) and Overpass usage rules: roads load only from zoom 14, requests wait until you stop moving, and answers are cached. Helpers: `web/osm.js`, tested in `tests/web_osm.test.mjs`.

## Speed limits and sources

Checked on 2026-12-14 against **Decree n° 2-10-420 of 29 September 2010** (application of Law n° 52-05, Code de la route), articles 15 to 23, read from the reproduced text at [maroctl.com](https://maroctl.com/routier/code-de-la-route/decret-n-2-10-420-regles-de-la-circulation-routiere/) and cross-checked with [Wikipedia](https://en.wikipedia.org/wiki/Speed_limits_in_Morocco) for the car limits. The ministry's PDF of the decree could not be opened from the build environment.

| Vehicle | Built-up area (art. 15) | Outside built-up areas (art. 17) | Autoroute (art. 18) |
| --- | --- | --- | --- |
| Car, motorcycle, vehicle ≤ 3.5 t, taxi cat. 1-2 | 60 | 100 | 120 |
| Probationary-period driver (art. 16) | 60 | 90 | 90 |
| Goods vehicle 3.5–12 t | 60 | 90 | 100 |
| Goods vehicle 12–19 t | 60 | 80 | 90 |
| Goods vehicle over 19 t | 60 | 70 | 80 |
| Bus or coach 3.5–10 t | 60 | 90 | 100 |

Other rules used: an order may raise the urban limit to 80 km/h on some roads (art. 15, enter it as a posted limit); unpaved roads and signed residential zones 30 km/h (art. 23); minimum 60 km/h on autoroutes in normal traffic (art. 18). School zones have no figure in the decree (art. 12), so 30 km/h is the usual posted value and must be checked on site. Not modelled: mopeds (art. 19), tow trucks, vehicles wider than 2.60 m (art. 21), and buses over 10 t outside built-up areas (art. 17 lists buses only up to 10 t). The `driving_school` and `fleet_van` profiles add caps chosen by an operator, not by law (`policy_only=True`).

## Getting started

```bash
PYTHONPATH=src python -m unittest discover -s tests -p "test_*.py" -v
npm test                                       # web engine vs Python fixtures
PYTHONPATH=src python scripts/export_web_data.py   # after changing limits or profiles
python scripts/make_eta_fixtures.py               # refresh the parity fixtures
```

Preview the site locally: `npx serve web`.

### Implemented Modules (`src/speed_limit_eta/core.py`)
- `MoroccoRegulatoryPresets` — Code de la route (Loi n° 52-05 & Decree n° 2-10-420) speed limits by road class and vehicle category, with the article behind each value in `ROAD_CLASS_LEGAL_BASIS` and `VehicleProfile.legal_basis`.
- `KinematicsCalculator` & `TurnPenaltyEstimator` — Acceleration/deceleration profiles, uphill grade resistance, heavy-vehicle mountain descent engine-braking caps, stop/traffic-light/toll delays, and roundabout traversal times.
- `LegalSpeedEtaEngine` & `CommunitySpeedSignRegistry` — Transparent legal-speed ETA breakdown with confidence bands, probationary, goods-vehicle (by weight band), bus and operator-policy profiles, and crowd-sourced speed-sign moderation + OSM `maxspeed` export.
- `GPXSpeedVisualizer` — GPX 1.1 XML and Leaflet/Mapbox color-coded GeoJSON FeatureCollection export.

## 📄 License
**Proprietary & Commercial Software License** — All Rights Reserved © 2026 Oussama Elhadji (`@Bosaj`) <[oussousselhadji@gmail.com](mailto:oussousselhadji@gmail.com)>.

Unauthorized copying, distribution, resale, or reverse engineering is strictly prohibited. See [LICENSE](LICENSE) for full legal terms.
