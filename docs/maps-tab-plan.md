# Maps tab — GPS track over satellite imagery

Status: **implemented 2026-11-12** — all seven gates passed (unit suite 305/15, 375/29, 96/6; map E2E 22/22 and chart E2E 61/61 on pages produced by the native binary). Kept as the record of the design.

## 1. Goal

Add a working **Maps** tab to the generated chart HTML: a satellite basemap with the
flight's GPS track drawn as colour-coded segments, the detected events pinned, and the
swoop path available but off by default.

Non-goals: offline maps, 3-D/tilted view, terrain/topo layers, editing tracks.

## 2. Decisions already taken

| Topic | Decision |
|---|---|
| Library | **Leaflet 1.9.4**, vendored as a classpath resource, inlined into the page |
| Renderer | `preferCanvas: true` — all polylines and markers on one canvas layer |
| Imagery | **Esri World Imagery** (`server.arcgisonline.com/.../World_Imagery/MapServer/tile/{z}/{y}/{x}`) |
| Streets/roads | **Esri `Reference/World_Boundaries_and_Places`** overlay (labels + roads, transparent), toggleable |
| Keys | none — no API key, so generated HTML files carry no secret |
| Init | lazy, on the first open of the Maps tab |
| Track source | `lat`/`lon` from `FlysightReader[A]` while folding the chart state |

Attribution (mandatory, bottom-right, both layers):
`Imagery © Esri, Maxar, Earthstar Geographics | Labels © Esri`

## 3. Segment model

Jump segments (drawn on by default):

| # | Segment | Colour |
|---|---|---|
| 1 | start → Takeoff | `#7f7f7f` grey |
| 2 | Takeoff → Exit | `#2ca02c` green |
| 3 | Exit → Canopy | `#d62728` red |
| 4 | Canopy → Landing | `#1f77b4` blue |

Swoop segments (off by default, drawn on top of segment 4):

| # | Segment | Colour |
|---|---|---|
| 5 | Pattern entry → Dive point | `#ff7f0e` |
| 6 | Dive point → Turn initiation | `#e377c2` |
| 7 | Turn initiation → Rollout start | `#9467bd` |
| 8 | Rollout start → Bottom of turn | `#17becf` |
| 9 | Bottom of turn → Stop | `#8c564b` |

Rules:

- Cut at exact event timestamps (no blending): samples are 0.2 s apart, so a join is at
  most one sample long and reads as a clean colour break.
- A segment whose start or end event was not detected is skipped; the track keeps drawing
  through, taking the nearest preceding segment's colour.
- Swoop overlays segment 4 (canopy stays visible either side of the swoop window).
- Event pins reuse the chart's marker colours and symbols (`circleMarker` + `divIcon`
  label; no PNG assets, so the Leaflet CSS image references are never requested).

## 4. Payload

One gzipped JSON blob embedded next to the existing `optionGz`, decoded with the same
`DecompressionStream('gzip')` bootstrap:

```json
{
  "track": [[46.123456, 7.123456]],
  "cuts": [0, 1234, 2890, 4102, 5100, 5880],
  "swoop": [5487, 5795, 5787, 5961, 5984, 6000],
  "events": [{ "n": "Takeoff", "i": 125, "c": "#2ca02c" }]
}
```

- Indices rather than repeated coordinates: cuts and events are tiny, the track is sent once.
- Size estimate: ~110 KB raw for 6 k points, ~25–30 KB after gzip, roughly 2 % of the
  current page.
- Rounded to 6 dp (about 0.11 m), well below GPS noise.
- Points with `lat == 0 && lon == 0` (pre-lock fixes) are dropped at build time.

## 5. Code changes

| File | Change |
|---|---|
| `output/chart/ChartState.scala` | add `lats`, `lons`; `ChartState.track` helper filtering empty fixes |
| `output/chart/ChartGenerator.scala` | `chartPipe[A: FlysightReader]`, fill the new fields |
| `output/StageOutputs.scala` | widen bounds to `FlysightReader` |
| `pipeline/StagesRunner.scala` | widen `run[A]` bounds (`FileProcessor` already supplies it) |
| `output/chart/ChartMap.scala` (new) | builds the map payload: track, cuts, swoop indices, events |
| `output/chart/ChartHtml.scala` | `#map` panel, Leaflet CSS/JS inlined, payload + init call, map-local toggles |
| `resources/chart/leaflet.js`, `leaflet.css` | vendored 1.9.4 (148 KB / 15 KB) |
| `resources/chart/chart-init.js` | `initTrackMap(payload)`: lazy map, layers, toggles, fit bounds |

A previous partial attempt at items 1–4 sits in `stash@{0}`
("WIP maps tab (paused, not requested)"): restore as a starting point, review, do not
apply blind.

## 6. Page behaviour

- Tab opened the first time: build map, `fitBounds(track, {padding: [24, 24]})`, then
  `invalidateSize()` (Leaflet needs a laid-out container).
- Reopening the tab: `invalidateSize()` only, no rebuild.
- No GPS track in the file: the panel shows `No GPS track in this file.` and Leaflet is
  not loaded at all, keeping those pages small.
- Offline or tiles blocked: track and pins still render on the grey canvas with the notice
  `Satellite tiles unavailable (offline).`; the rest of the page is unaffected.

## 7. Gates

No step starts until the previous gate passes.

**G1 — Leaflet resource is embedded in the native image**
Build the native binary, load a page produced by it.
Pass: page contains `L.version = "1.9.4"` and no CDN or file reference to Leaflet.
The `build.sbt` resource glob is `chart/.*`, so this should already hold; prove it.

**G2 — lat/lon plumbing is correct**
Spec: `ChartState.track` drops zero fixes; a fixture with known coordinates yields exactly
those coordinates, in order, on the cut stream.
Pass: new unit tests green plus the full suite (currently 294/15, 375/29, 96/6).

**G3 — payload round-trips**
Spec: gunzip the embedded `mapGz`, whole-value compare against the expected JSON (track
length, cut indices, swoop indices, event list); assert size under 60 KB.
Pass: spec green and the payload decodes in a browser (G4).

**G4 — segments and colours**
E2E: on a real jump, 4 polylines, one per stage, each with the documented colour, each
ending where the next begins (shared boundary vertex, no gap), vertex count sums to
track length − 1; no request for `images/marker-*`.

**G5 — toggles**
E2E: swoop off on load (0 swoop polylines); ticking Swoop draws 5 more in their colours on
top of the canopy segment; unticking removes them. Streets/roads overlay toggles
independently of the track toggles.

**G6 — tiles, performance, offline**
E2E: allow only `server.arcgisonline.com` (abort everything else), at least 8 tiles load
and the map is visible; first open under 1 s on the Desktop data; then block all network
and assert the fallback notice appears while track and pins still render.

**G7 — real data on the binary**
Rebuild the native image once, run over `/mnt/c/Users/Fabrizio/Desktop/flysight`, re-run
the full E2E against the binary's own pages (3 jumps).

## 8. Risks

- **Esri terms**: free with attribution, fair use; fine for a personal tool, not for a
  product backend. If beesight is ever distributed commercially, swap the layer URL for
  MapTiler (key) or EOX (own licence); it is isolated in one constant.
- **Tile count**: a fresh viewport costs about 20 tiles; a plain `L.tileLayer` avoids
  another dependency (`esri-leaflet` not needed).
- **Leaflet CSS image references** (`marker-icon.png`): avoided by using `circleMarker` and
  `divIcon`; a stray `L.marker` default icon would show a broken image, hence the G4 check.
- **Page weight**: +160 KB inlined; if that becomes annoying, gzip-embed Leaflet like the
  chart option (deferred).

## 9. Out of scope (follow-ups)

- 3-D tilted view or altitude-coloured track.
- Per-segment distance and time readouts (km, seconds) on hover.
- Multi-jump overview map for a folder of flights.
- Offline tile caches (these need licensed imagery).
