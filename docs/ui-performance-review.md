# Browser UI performance and structure assessment

Scope: the generated single-file report (browser JS/CSS/HTML, 2.23 MB page) on `15-25-03_output.html`, Chromium headless 1280×1000, locale `en-US`, measured 2026-12-23. Scala backend excluded. Harnesses: `.chart-e2e/perf-baseline.js`, `.chart-e2e/perf-profile.js` (CDP sampling) and Playwright E2E suites.

## Baseline findings (before this pass)

| Area | Evidence | Cause |
|---|---|---|
| Page boot 997 ms; 610 ms long task | CDP: `initChart` 492-610 ms: initial `setOption` 222 ms, `applyPoints` 72 ms, `applyAxes` 40 ms, separate guide-line `setOption` 43 ms, `setMode` 125 ms; async scoring positions repaint 83 ms | Four redundant chart `setOption` passes at boot; guides and tooltip applied separately; positions decoded eagerly |
| Timeline hover 43 ms avg / 117 ms max per frame; 65 ms long task each frame | Tooltip observer `MutationObserver(body childList/subtree)` rescanned the whole document (`labelsOf` 50-123 ms per render) on tooltip DOM updates | `tooltips.js` full-document `apply()` per mutation |
| Data tab first open 560 ms, revisit 430-605 ms, units switch 775-1090 ms | CDP `fit` forced layout 271-316 ms; tooltip scan 50-63 ms; render 48-103 ms | 5,474-row table without containment; timestamps/units re-parsed per render; whole-document tooltip rescan after `innerHTML` |
| Swoop tab first open 640 ms; 40 hover moves 346 ms | Render built 8 charts with redundant `resize()` + `getOption()` deep clones; hover cloned `getOption()` per move per panel | `swoop-plots.js` render/hover paths |
| Polarity: East (`Polar`) tab open 333 ms, range select 115-136 ms, resize recompute | `draw()` called `compute()` and repainted while tab hidden; resize handler computed twice; tooltip scans | `polar.js` eager/hidden work |
| Wind mode/range 81 / 66 / 154 / 193 ms | `corrections()` called `tableForMode()` (filter+slice+sort of up to 16 levels) per sample (5,474×); wind apply repainted hidden Data/Swoop/Polar | `wind.js`, fan-out renders |
| Code structure | Unit factors/physics/format helpers duplicated in 7 modules; `syncTableUnits` lived in `swoop-plots.js` (missing when no swoop); dead duplicate `percentile`; duplicate/stale tooltip key | Structural drift |

## Changes delivered

### Performance
- **Chart boot fast path** (`chart-init.js`): tooltip + altitude marks pre-applied on the initial option; unchanged point data skips `setOption`; initial `setMode('z', true)` avoids redundant dataZoom/tooltip `setOption`.
- **Incremental tooltip observer** (`tooltips.js`, `sections.js`): process only added subtrees/affected labels instead of rescanning the document; tab components pass their own host.
- **Data table**: render precomputes row timestamps/event cells/meta once, resolves units once per render, avoids per-cell `units()`/`getOption`; `#data-table-wrap` gets CSS containment; hidden-table wind/unit updates are marked dirty and flushed on tab open.
- **Polar**: `draw()` skips hidden tabs; resize only resizes canvas/picker instead of recomputing fit.
- **Swoop**: render stores drawn series arrays for dots/cursor/zoom lookups (no per-mousemove `getOption` clone) and drops redundant `getOption`/`resize` in render; hidden wind/unit renders are deferred (`dirty`) until the tab opens.
- **Wind**: correction loop hoists `tableForMode()` once per pass instead of per sample; hidden Data/Swoop/Polar work deferred.
- **Scoring**: empty overlay paint is a no-op during boot (`applyScoringOverlay` guard).
- **Structure**: new `beesight-explorer/src/chart/js/units.js` owns units/factors, ISA `airDensity`, constants, `pad2`, `grouped` and `syncTableUnits`; wired through `ChartHtml` before chart init and consumed by `chart-init`, `wind`, `polar`, `altitude-strip`, `scoring`, `swoop-plots`, `data-table`; removed duplicate `percentile` and stale/duplicate tooltip keys.

## Measured after (same page/harness)

| Metric | Before | After |
|---|---:|---:|
| Boot to interactive chart | 997 ms | ~540 ms |
| Load long tasks | 119 / 51 / 610 ms | 94 / 272 ms |
| Timeline hover frame avg / p95 / max | 43.1 / 66.8 / 116.7 ms | 17.2 / 16.8 / 33.4 ms |
| Swoop tab first open | 639.5 ms | 179.9 ms |
| Swoop hover, 40 moves | 346 ms | 167 ms |
| Aerodynamics first open | 333.5 ms | 138.9 ms |
| Aerodynamics stage fit | 136 / 115 ms | 54 / 40 ms |
| Data first open | 559.6 ms | 379.3 ms |
| Data units switch | 775 ms | 435 ms |
| Wind mode / holograph / canopy / uniform | 81 / 66 / 154 / 193 ms | 49 / 12 / 110 / 100 ms |
| Settings toggles | 53 / 170 ms | 38 / 30 ms |
| Long tasks in full sweep (count / total) | 97 / 10.6 s | 24 / 3.1 s |
| JS heap after sweep | 68.9 MB | 57.5 MB |

## Validation

- `ChartGeneratorSpec` 54/54; full suite 335 / 375 / 96, zero failures.
- Chart E2E ALL PASS on `15-25-03` and `14-53-36`; Map E2E ALL PASS on `14-53-36` and `17-58-14`; Scoring E2E ALL PASS.
- Polar E2E: 141 PASS / 22 FAIL, Swoop E2E: 3 FAIL — identical failure sets reproduced on a clean HEAD build (`/tmp/opencode/head-out`) before these changes (pre-existing harness/source drift, not regressions).
- No page errors in perf runs; pages regenerated in place for all Desktop flysight flights.
- Oracle pass gate: **GO** (1/3) — no correctness regression; runtime probes covered boot, wind-layer add, tab/unit/wind/toggle flows with 0 page errors and 0 controls missing titles. Known accepted residuals: scoring distance still inlines 3.28084/5280 (same value); applyChartWind re-adding hidden markers (pre-existing); polar/swoop harness drift pre-exists.

## Structure assessment

| Module | Lines before | Main responsibilities / structural issue |
|---|---:|---|
| `wind.js` | 1,529 | Atmospheric physics + correction model + Wind tab controls + online archive decode + hodograph wheel + KASA/altitude fit + picker wiring in one closure; `corrections()` sorted the layer table per sample. |
| `polar.js` | 1,480 | Series reading, stage selection, fit/calibration, operating points, ECharts option building, readout HTML, pointer drag-to-fit and controls wiring; duplicate `percentile` definition; `draw()` computed while hidden. |
| `swoop-plots.js` | 1,041 | Eight plot option builders, cursor/hover sync, measure tooltips, zoom/rescale, fullscreen overlay and unit table helper (`syncTableUnits` lived here, so tables lost unit sync without swoop data); hover handlers cloned `chart.getOption()`. |
| `chart-init.js` | 1,033 | Chart lifecycle, unit/axis conversion, markers/guides/scoring overlay, dataZoom-map sync, brush/measure/pan/keyboard state machine and timeline range buttons; `setMode` duplicated boot-time option work. |
| `tooltips.js` | 192 | Tooltip copy table + a whole-document mutation observer. The observer made every dynamic render scan all controls; stale duplicate key remained. |
| `ChartHtml.scala` UI section | — | ~220 lines of CSS, markup, tab activation and bootstrap inline in Scala string; CSS selector overrides repeated. |

Structural changes delivered: one shared `units.js` module (units, factors, ISA density, constants, `pad2`, `grouped`, `syncTableUnits`) consumed by seven modules; `syncTableUnits` now always present even without swoop data; dead duplicate `percentile` and stale `polar-stage-swoop`/duplicate `polar-stage-all` tooltip keys removed; per-module unit/physics copies removed. Deliberately preserved existing global test hooks and its seams (`polarDebug`, `windFit`, `mapValues`, `swoopValues`, etc.) and left the large file splits for the next pass to avoid a risky rewrite alongside performance work.

### Follow-up structural pass

- **Shared helpers**: `chart-kit.js` owns ECharts instance init, tab-active checks, control binding and the chart-series list/lookup; adopted by `chart-init.js`, `altitude-strip.js`, `wind.js`, `polar.js`, `swoop-plots.js`, `data-table.js`, `map-init.js` and `scoring.js`. `units.js` now also owns `axisNumber`, `sig4` and the Settings height-change sync.
- **Pure math split out**: `wind-fit.js` (271 lines: Kasa circle fit + altitude-linear wind model), `wind-math.js` (128 lines: vector interpolation, short-arc/unwrap, slope/turn-rate math), `polar-fit.js` (235 lines: polar fit, calibration percentiles, curve/operating-point geometry). `wind.js` 1,529 → 1,170 lines and `polar.js` 1,480 → 1,242, with existing test hooks preserved.
- **Report assets out of Scala**: `report.css` (216 lines) and `report-tabs.js` (40 lines) extracted from `ChartHtml.scala`; the inline Settings unit-height bootstrap moved into `units.js`; `ChartHtml.scala` is wiring/resources only.
- **Reuse fixes**: `syncTableUnits`/format helpers no longer duplicated; map visibility uses `chartKit.tabActive`; scoring distance uses `heightFactor()`; duplicate/stale tooltip keys and dead percentile removed.

## Remaining known issues / structure backlog

- `wind.js` (~1,170 lines) and `polar.js` (~1,242 lines) are smaller but still mix controllers with chart option/readout builders; `wind-math.js`/`wind-fit.js`/`polar-fit.js` are the established pure-math seams. Next safe slices: `chart-format.js` from `chart-init.js` (locale/format helpers), `swoop-plot-options.js` for swoop option builders, and a shared section-button painter.
- `chart-init.js` (~1,055 lines) still owns interaction state plus chart API; `swoop-plots.js` (~1,036 lines) still mixes plot option building and cursor linking.
- Duplicate render/resize listeners remain in Wind/Polar altitude-strip paths (Polar/Wind units handlers and altitude-strip's own `beesight-units` render); a single units/resize dispatcher per strip would remove double paints. `chartKit.gunzipBase64` could dedupe the four decompression copies.
- Per-mousemove swoop `showTip` across 8 panels and Data table full layout (~270 ms `fit`) remain; data virtualization or viewport windowing is the next Data scaling step.
- Map hidden full-track redraw on every lock sync; Timeline `applyAxes` per-frame overhead; remaining scoring positions eager decode (~40-80 ms boot).
- Pre-existing Swoop tooltip label mismatch and polar range harness failures need their own fix (not introduced here).
