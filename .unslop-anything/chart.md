# Chart

Stack: Plain generated HTML/CSS/JS — Scala 3 (circe) emits one self-contained offline file per flight; ECharts 5.6 (canvas) and Leaflet 1.9.4 vendored and inlined; gzip+base64 payloads decoded in-page
Platforms: Web only — desktop-first offline files opened via file:// at 1280–1920; no mobile target (narrow-window captures are not device emulation)
Visits: on

## Top tasks
1. Read a jump's timeline and events — Flight Data tab, the screen that opens first (default traces Altitude + Vertical speed, jump/swoop markers ticked on)
2. Inspect the swoop pattern — Swoop tab, eight landing-frame plots
3. Look up exact sample values — Data tab table (raw full-precision twin of the chart)

## Users and context
The owner at a desk in a desktop browser, reviewing flights after a session. Phone/375-wide use is rare or never: narrow-width findings rank low by default, and zoom-200/1920 findings rank normally.

## Brand
- Color: no brand constraints (owner, 2026-12-02) — palette and theme are all mutable for treatment. Currently in use: matplotlib tab10 trace colours, blue #1f77b4 accent, light-only page.
- Type: system/default sans (no web font).
- Keep: nothing declared — no tell is protected by brand.
- Style: none

## Accepted
- Full float precision in the Data table: the raw-data table is the spec (owner, 2026-11-22; re-confirmed 2026-12-02) — not a slop tell.
- Light-only page, no prefers-color-scheme handling: deliberate single-purpose artifact (2026-12-02); contrast is judged in light only.
- `welcome-back` hit on `src/main/resources/chart/leaflet.js`: vendored minified library, no greeting exists in it (2026-12-02) — do not re-flag; vendored assets are in config.json `ignorePaths`.

## Off limits
- Wind tab (`ChartHtml.scala` placeholder "No wind content yet."): owned by a future feature; placeholder is intentional (2026-12-02).
- `beesight-detection` module: frozen detection library — never changed for UI reasons.
- Maps "Swoop area" button label and its span: pending the owner's Canopy-area decision (label + turn-initiation→stop vs canopy leg) — do not change or re-litigate until decided (2026-12-02).
