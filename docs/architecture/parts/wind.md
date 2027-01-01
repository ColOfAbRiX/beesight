# Winds aloft lookup

Read this page before changing the winds-aloft lookup or its storage.

## Purpose

Wind correction in the report needs a wind profile through the altitude band of
the jump. This part obtains that profile once, at processing time, from a public
historical weather archive, and stores it so the generated report can carry it
without any network access.

## Inputs

The stream of decoded points (to locate the first usable GPS fix and its time),
the cached wind profile from the metadata sidecar when one exists, and the
Open-Meteo historical forecast archive reached over HTTPS.

## Processing

If the metadata sidecar already carries a wind profile, it is returned as is. If
not, the first point with non-zero latitude and longitude supplies the position
and time. The lookup queries the archive for the whole UTC day of the jump,
asking for wind speed, wind direction and geopotential height at ten pressure
levels from the surface up to about 5.8 km. It tries the resolved best-match
model first and falls back to the seamless GFS archive. The response is reduced
to the hour closest to the jump, the levels are ordered from lowest to highest,
and directions are kept in the meteorological "from" convention. The lookup can
be disabled in tests through a system property so the suite never reaches the
network.

## Outputs

An optional wind profile keyed by pressure level, stored in the metadata
sidecar and carried into the generated report for the page to use offline.

## Failure modes

Any network or timeout failure, non-success response, malformed body or missing
hour results in no wind profile. The lookup is silent about failures; the run
continues and the report opens without stored winds. A track with no usable GPS
fix skips the lookup.

## Invariants

- The archive is contacted at most once per processing run where no profile is
  cached, and never during page rendering when a stored profile exists.
- A failed lookup is indistinguishable from "no wind available" to the pipeline;
  it never changes the data outputs.
- Wind is user-independent input: the produced CSV and swoop JSON remain ground
  data, while all wind correction stays in the page.

## How to verify

- Run `sbt test`; `OpenMeteoWindSpec` covers the lookup. The suite disables network access, so
  it never reaches the archive.
