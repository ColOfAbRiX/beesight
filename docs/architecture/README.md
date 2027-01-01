# Architecture tooling

The architecture is documented in layers, each answering a different question.
The Structurizr checks are manual (no CI yet). Run them after every edit.

- **Model (C4)** — source: `workspace.dsl` (this directory). Update when a part,
  external system, data store, flow or deployment node is added, removed or
  re-wired.
  Commands: `structurizr validate -workspace docs/architecture/workspace.dsl`, then
  `structurizr export -workspace docs/architecture/workspace.dsl -format mermaid -output
  docs/architecture/export` and `structurizr export -workspace docs/architecture/workspace.dsl
  -format static -output docs/architecture/export/static`.
  Verify: `validate` exits 0; both exports regenerated; every rendered view inspected.
- **Narrative** — source: `overview.md` and `parts/` (this directory). Update
  when processing, data flow, features or invariants change. Verify: page shape
  holds (see "Narrative pages" below); prose audit passes.
- **ADRs** — source: `../adr/`. Update when a decision is made, reversed or
  superseded. Verify: record and linked page agree; `../adr/README.md` updated.

## Coverage table (the no-miss invariant)

Every project item has exactly one status. Scope: the runtime architecture the
Phase 0 survey derives from the code — modules, subsystems, entry points, stores,
externals, flows and cross-cutting concerns. Repo-level tooling and meta files
are excluded (see the table). Reconcile: items = modelled + narrated + excluded.
Counts: **45 items = 35 modelled + 2 narrated + 8 excluded.**

| Item | Status | Where |
|------|--------|-------|
| CLI entry and dispatch (`Main.scala`, `FlightFileRunner.scala`) | modelled as `cliApp` | Component view; `parts/cli.md`; dynamic views |
| Configuration and effect context (`config/*.scala`, `package.scala`, `cliutils/*`, `reference.conf`) | modelled as `config` | Component view; `parts/cli.md`, `parts/operations.md` |
| Input discovery and CSV reading (`input/FileOps.scala`, `CsvFileReader.scala`) | modelled as `input` | Component view; `parts/cli.md` |
| Paths and wind model (`model/WorkingPaths.scala`, `Wind.scala`) | modelled as `model` | Component view; `parts/cli.md`, `parts/pipeline.md` |
| Stage pipeline (`pipeline/*.scala`) | modelled as `pipeline` | Component view; `parts/pipeline.md`; dynamic views |
| Wind lookup (`wind/OpenMeteoWind.scala`, `OpenMeteoJson.scala`) | modelled as `wind` | Component view; `parts/wind.md` |
| Output writers (`output/*.scala`) | modelled as `outputs` | Component view; `parts/pipeline.md` |
| Report builder (`output/explorer/*.scala`) | modelled as `reportBuilder` | Component view; `parts/report.md` |
| Metadata cache (`metadata/*.scala`) | modelled as `metadata` | Component view; `parts/pipeline.md` |
| Format adapters (`beesight-formats/src/main/scala/.../formats/*`) | modelled as `formats` | Component view; `parts/detection.md` |
| Detection library facade (`detection/Beesight.scala`) | modelled as `detectionApi` | Component view; `parts/detection.md` |
| Detection domain model (`detection/model/*.scala`) | modelled as `detectionModel` | Component view; `parts/detection.md` |
| Detection configuration (`detection/config/*.scala`) | modelled as `detectionConfig` | Component view; `parts/detection.md`, `parts/cli.md` |
| Point reader typeclasses (`detection/readers/*.scala`) | modelled as `pointReaders` | Component view; `parts/detection.md` |
| Jump-event detection (`detection/jumpevents/**`) | modelled as `jumpEvents` | Component view; `parts/detection.md` |
| Flight metrics (`detection/metrics/**`) | modelled as `metrics` | Component view; `parts/detection.md` |
| Swoop analysis (`detection/swoop/**`) | modelled as `swoop` | Component view; `parts/detection.md` |
| Math and windowing (`detection/math/*`, `collections/*`, `utils/*`) | modelled as `math` | Component view; `parts/detection.md` |
| Shared page core (`js/core/*`, `js/layout/*`) | modelled as `reportCore` | Component view; `parts/report.md` |
| Page templates, styles and vendored libraries (`templates/flight-view.html`, `map.html`, `no-map.html`, `swoop-plots.html`, `swoop-table.html`, `swoop-empty.html`; `styles/core/base.css`, `card.css`, `layout.css`, `pills.css`; `styles/data/data.css`; `styles/map/map.css`; `styles/polar/polar.css`; `styles/scoring/scoring.css`; `styles/stats/settings.css`, `stats.css`; `styles/swoop/swoop.css`; `styles/timeline/chart.css`, `timeline.css`; `styles/wind/range-picker.css`, `wind.css`; `vendor/*`; `assets/logo.svg`) | modelled as `reportAssets` | Component view; `parts/report.md` |
| Timeline and measure tools (`js/timeline/*`) | modelled as `reportTimeline` | Component view; `parts/report.md` |
| Numeric data table (`js/data/*`) | modelled as `reportData` | Component view; `parts/report.md` |
| Track map (`js/map/*`) | modelled as `reportMap` | Component view; `parts/report.md` |
| Swoop plots (`js/swoop/*`) | modelled as `reportSwoop` | Component view; `parts/report.md` |
| Wind correction (`js/wind/*`) | modelled as `reportWind` | Component view; `parts/report.md`, `parts/wind.md` |
| Aerodynamics and polar (`js/polar/*`) | modelled as `reportPolar` | Component view; `parts/report.md` |
| Scoring overlay (`js/scoring/*`) | modelled as `reportScoring` | Component view; `parts/report.md` |
| Flight data files (input CSV/ZIP) | modelled as `flightData` | Container view; `parts/cli.md` |
| Metadata files (`.meta` sidecar) | modelled as `metadataStore` | Container view; `parts/pipeline.md` |
| Output files (processed/FlySight/metrics CSV, swoop JSON) | modelled as `outputsStore` | Container view; `parts/pipeline.md` |
| Open-Meteo Historical Forecast API | modelled as `openMeteo` | System context, container and component views; `parts/wind.md` |
| Esri ArcGIS World Imagery | modelled as `esri` | System context, container and component views; `parts/report.md` |
| GraalVM native-image | modelled as `graalvm` | System context and container views; `parts/operations.md` |
| Command-line user | modelled as `user` | System context, container and deployment views; `overview.md` |
| Runtime command flows (analyse, jumpevents, cut, metrics, swoop, charts, convert, open report) | modelled as dynamic views | Dynamic views `flowAnalyse`, `flowEvents`, `flowCut`, `flowMetrics`, `flowSwoop`, `flowCharts`, `flowConvert`, `openReport`; `overview.md` |
| Native-image metadata resources (`META-INF/native-image/jni-config.json`, `proxy-config.json`, `reflect-config.json`, `resource-config.json`, `serialization-config.json`) | narrated in `parts/operations.md` | `src/main/resources/META-INF/native-image/` |
| Cross-cutting behaviour (configuration resolution, error/exit model, caching, concurrency, packaging) | narrated in `parts/operations.md` | `overview.md`; `parts/operations.md` |
| Scala test suites (`src/test/`, `beesight-detection/src/test/`, `beesight-formats/src/test/`) | excluded — test tooling | rule: test tooling |
| Explorer Playwright suite, fixtures, generator script and tooling config (`beesight-explorer/tests/`, `scripts/`, `package.json`, `playwright.config.js`, `eslint.config.js`, `.generated/`) | excluded — test tooling | rule: test tooling |
| `beesight-benchmarks` JMH module | excluded — traffic generation | rule: traffic generation |
| Build files and plugins (`build.sbt`, `project/`, `.dixtra.conf`, `.scalafix.conf`, `.gitattributes`, `.gitignore`) | excluded — build machinery | rule: build machinery |
| IDE and tooling state (`.bloop`, `.metals`, `.bsp`, `.history`, `.vscode`, `.slim`, `.unslop-anything`) | excluded — build machinery | rule: build machinery |
| Generated output (`target/`, `dist/`, `docs/architecture/export/`, `docs/architecture/workspace.json`) | excluded — generated output | rule: generated output |
| Documentation (`README.md`, `detection_algorithm.md`, `TODO.md`, `docs/**`, `docs/adr/**`) | excluded — documentation | rule: documentation |
| `gswoop/` reverse-engineering scripts, decompiled notes and transcripts | excluded — research tooling | rule: research tooling |

## Exclusion rules used

| Rule | Applies to |
|------|-----------|
| test tooling | test frameworks, fixtures, harnesses, generators |
| traffic generation | benchmarks, load drivers |
| build machinery | build plugins, codegen, CI glue, repo config and IDE state |
| generated output | exported diagrams, static sites, built artefacts |
| documentation | hand-written docs and design pages |
| research tooling | reverse-engineering scripts and notes not run by the product |

Not present in this project (no rule needed): docs site, client app (the report
page is a modelled container, not an exclusion).

## Narrative pages

Each part page under `parts/` answers, in order: **Purpose → Inputs → Processing
→ Outputs → Failure modes → Invariants → How to verify.** Invariants are stated
as what a change must not break, in imperative form. The overview tells the
system story and links the parts. Prose is architecture-level — data flow,
processing, features, state, invariants, failure behaviour — never an English
replica of the code (no class/method/file names as sentence subjects, no API
listings, no call-graph tracing).

**Prose audit (the verify):** sample each page; a paragraph fails when every noun
in it is an identifier from the codebase, when it lists signatures, or when it
traces calls without a transformation. Rewrite at the level of what the data does
and what must hold.

**The survey (re-run on module/flow changes):** a mechanical scan of the code —
build modules, main source directories, entry points, outbound calls,
stores/config, CI/release jobs, cross-cutting concerns, and test/bench/docs
candidates. Every item it finds must land in the coverage table above.

## Modeling conventions

- **One container = one deployable, one generated client page or one data store.**
  The CLI is the only deployable; the report page is the generated offline client
  app inlined into the HTML file; flight data, metadata and other outputs are
  stores.
- **A component = a distinct-role subsystem** under the main sources. Edge
  direction follows real wiring (imports/calls read from code).
- **Every relationship carries a purpose; boundary edges carry technology**
  (store, external, person-facing).
- **Required views:** system context, container (with data stores), component
  for each of the two application containers (`cli`, `reportPage`), dynamic per
  runtime flow (seven commands plus opening the report), deployment for the local
  user machine.
- Excluded: tests, benchmark module, build files, generated code, and startup
  wiring that is not a runtime interaction between parts.

## Dependency rules

- `beesight-detection` is the shared library (detection, metrics, swoop, math); it depends on no
  other module and knows nothing of the CLI, files or the page.
- `beesight-formats` depends on `beesight-detection` (`compile->compile;test->test`).
- The root `beesight` CLI depends on `beesight-formats` and `beesight-detection`; nothing depends
  on the CLI.
- `beesight-benchmarks` depends on `beesight-detection` (`compile->test`).
- `beesight-explorer/src` is mounted into the CLI build as an unmanaged resource directory.

Enforced by: review only — the module edges are set in `build.sbt`; no automated boundary check
exists.

## Files

- `workspace.dsl` — hand-edited model source (the truth).
- `overview.md`, `parts/` — hand-edited narrative (the truth).
- `export/`, `export/static/` — **generated, gitignored, never hand-edited.** Also
  gitignored: `workspace.json`, `.structurizr/`. Regenerate with the commands
  above.

## Layout

Tooling docs and files live under `docs/architecture/`; ADRs under `docs/adr/`;
top index under `docs/README.md`. `AGENTS.md` stays at the repo root.
