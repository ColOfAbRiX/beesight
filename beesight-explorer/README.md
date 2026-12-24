# Beesight Explorer

The source of the self-contained flight view and its Playwright checks. It is separate from the sbt Scala suites.

## Run

From this directory:

```sh
npm install
npm test
```

`npm test` generates a current flight view from `../src/test/resources/trimmed_16-33-08.CSV` into `.generated/flight-view.html` under this directory, then runs the browser tests against it. It needs `sbt` on `PATH` and a Playwright Chromium browser (`npx playwright install chromium` once on a fresh machine).

To test an existing generated page without running sbt:

```sh
BEESIGHT_FLIGHT_VIEW=/absolute/path/15-25-03_output.html npm run test:existing
```

## Checks

```sh
npm run lint
npm run format:check
```

`npm run format` rewrites the frontend source with Prettier. ESLint and Prettier ignore vendored ECharts and Leaflet files.

The tests block all `http` and `https` requests, so the flight view is exercised as an offline file while map tiles remain unavailable.

## Files

- `src/chart/templates/` — page and fragment HTML templates.
- `src/chart/styles/` — page stylesheet.
- `src/chart/js/` — page scripts.
- `src/chart/vendor/` — vendored ECharts and Leaflet assets.
- `src/chart/assets/` — page images.
- `playwright.config.js` — Chromium, 1280×1000 viewport, one worker, trace on failure.
- `scripts/generate-flight-view.mjs` — builds `.generated/flight-view.html` from the committed sample CSV.
- `tests/flight-view.js` — opens the flight view, switches tabs and reads chart state.
- `tests/` — `chart`, `data`, `wind`, `wind-math`, `wind-tool`, `map`, `offline`, `polar`, `aerodynamics-math`, `aerodynamics-controls`, `consistency`, `scoring`, `settings`, `swoop`, `stats`, `timeline-workflow` specs.
  `wind-math` and `aerodynamics-math` check the pure formulas against independent closed-form calculations and synthetic wind/polar inputs.
- `tests/fixtures/` — committed metadata fixture used to generate the test flight view without network access.
