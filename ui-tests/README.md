# UI tests

Playwright checks for the generated single-file report. They are separate from the sbt Scala suites.

## Run

From this directory:

```sh
npm install
npm test
```

`npm test` generates a current report from `src/test/resources/trimmed_16-33-08.CSV` into `.generated/report.html` under this directory, then runs the browser tests against it. It needs `sbt` on `PATH` and a Playwright Chromium browser (`npx playwright install chromium` once on a fresh machine).

To test an existing generated page without running sbt:

```sh
BEESIGHT_REPORT=/absolute/path/15-25-03_output.html npm run test:existing
```

The tests block all `http` and `https` requests, so the report is exercised as an offline file while map tiles remain unavailable.

## Files

- `playwright.config.js` — Chromium, 1280×1000 viewport, one worker, trace on failure.
- `generate-report.mjs` — builds `.generated/report.html` from the committed sample CSV.
- `report-page.js` — opens the report, switches tabs and reads chart state.
- `tests/` — `chart`, `data`, `wind`, `wind-math`, `map`, `offline`, `polar`, `aerodynamics-math`, `scoring`, `settings`, `swoop` specs.
  `wind-math` and `aerodynamics-math` check the pure formulas against independent closed-form calculations and synthetic wind/polar inputs.
