# ADR-0004: Wind is fetched once and corrected client-side

- **Status:** accepted
- **Date:** 2026-12-30
- **Decision:** A winds-aloft profile is fetched at processing time from the Open-Meteo historical archive (or reused from the metadata sidecar) and inlined into the report; all wind correction is computed in the page's JavaScript and is display-only.
- **Reasoning:** [Winds aloft lookup](../architecture/parts/wind.md) and [The offline flight report](../architecture/parts/report.md#processing)
- **Consequences:** The produced CSV and swoop JSON stay ground data, the page can correct any velocity-derived measure offline with a chosen wind, and a failed archive lookup degrades silently to no stored wind.
