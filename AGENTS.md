# Project instructions

## Architecture documentation — what to keep in sync, and how

Architecture docs live in `docs/` (index: [`docs/README.md`](docs/README.md)): a
C4 model (`docs/architecture/workspace.dsl`), a narrative
(`docs/architecture/overview.md` + `docs/architecture/parts/`), a coverage table
(`docs/architecture/README.md`), and ADRs (`docs/adr/`). Generated output is
gitignored: regenerate, never hand-edit or commit.

Before changing an area, read its page first — each part page states what a
change must preserve and how to verify it:

| Area (change keywords) | Read first |
|------------------------|------------|
| CLI options, command-to-stage resolution, input discovery, dispatch | `docs/architecture/parts/cli.md` |
| format adapters, detection, metrics, swoop analysis | `docs/architecture/parts/detection.md` |
| pipeline stages, metadata cache, output writers | `docs/architecture/parts/pipeline.md` |
| winds aloft lookup, Open-Meteo | `docs/architecture/parts/wind.md` |
| HTML report, page assets, JavaScript modules | `docs/architecture/parts/report.md` |
| build, configuration, packaging, tests | `docs/architecture/parts/operations.md` |

Keep every part up to date. When your change fires a trigger, do the action and
the verify:

| Trigger | Action | Verify |
| --- | --- | --- |
| Code adds/removes/rewires a subsystem, endpoint, external call, store or deployable | Update `docs/architecture/workspace.dsl` and the affected `docs/architecture/parts/` page | `structurizr validate` exits 0; exports regenerated and inspected; coverage table in `docs/architecture/README.md` reconciles |
| A runtime flow changes (command, trigger, stage order) | Update the matching dynamic view and the flow narrative | Every flow has a dynamic view; prose stage order matches the code |
| A decision is made, reversed or superseded | Add or update an ADR in `docs/adr/`; fix the linked narrative page first | Record and page agree; `docs/adr/README.md` index updated |
| A module appears or disappears | Re-run the survey; update the coverage table | No empty cells |
| Config/exit/error policy changes | Update the cross-cutting section in `docs/architecture/overview.md` and `docs/architecture/parts/operations.md` | Prose audit passes |
| First code lands in a formerly empty project | Re-run the survey against the code; flip `planned` to built | Table reconciles |

Commands (from the repo root):

```
structurizr validate -workspace docs/architecture/workspace.dsl
structurizr export  -workspace docs/architecture/workspace.dsl -format mermaid -output docs/architecture/export
structurizr export  -workspace docs/architecture/workspace.dsl -format static  -output docs/architecture/export/static
```

How to write the narrative (purpose → inputs → processing → outputs → failures →
invariants → how to verify; never code-level narration) and the prose-audit rule
are in the "Narrative pages" section of `docs/architecture/README.md`.

### Rules

- Generated outputs (`docs/architecture/export/`) are gitignored and reproducible
  from their sources — never hand-edit or commit them.
- The narrative pages are hand-edited sources; keep the coverage table in
  `docs/architecture/README.md` reconciled after any module or flow change.
- Layout: tooling docs and files under `docs/architecture/`; `AGENTS.md` stays at
  the repo root.
