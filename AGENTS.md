# AGENTS.md — PITCHFLOW

## Project mission
Read `PROJECT_SPEC.md` in full before making changes. Build a reproducible baseball tracking data engineering portfolio with KBO as the primary target and existing MLB Statcast as the retained secondary source. This is an independent project, not an official service of any team. Do not imply access to private KBO data.

## Development priorities
1. Inspect existing work; preserve the current MLB implementation and PostgreSQL environment. Never reinitialize an existing repository or database.
2. Audit KBO sources and permissions before collection; start with one permitted real game/day or an authorized CSV. Keep the existing MLB collection path and test it. Inspect schema, types, row counts and missingness.
3. Design relational schemas for players, games, pitches, tracking measurements and batted balls, with migrations, constraints and indexes.
4. Implement date-based ETL, raw Parquet preservation, standard units, validation, rejected-record isolation, run logs, retries and idempotent upserts.
5. Implement FastAPI endpoints for player, game, pitch and pipeline queries; include pagination and validation.
6. Build React/Plotly pages for overview, player analysis, game analysis, tracking and pipeline monitoring.
7. Test, measure and document reproducible execution. AWS and Airflow are optional after the core works.

## Engineering rules
- Use Python, pandas, PyArrow, PostgreSQL, SQLAlchemy, Alembic, FastAPI, Pydantic, React, Plotly, Docker Compose and pytest as specified in the project document.
- Verify KBO data access, collection, storage and redistribution rights separately; historical scrapers are not authorization. Do not bypass access controls or use prohibited automation. Verify MLB schema and terms against Baseball Savant documentation. Preserve source provenance and original units. Distinguish legitimate missing tracking values from errors; no batted-ball measurement is expected on many pitches.
- Namespace external identifiers by league and source; retain internal game/player keys and use `(game_id, at_bat_number, pitch_number)` only when verified. Preserve existing MLB rows with non-destructive migrations. Maintain referential integrity and deterministic re-runs.
- Do not fabricate real data, player names, pipeline runs, quality statistics, benchmarks or deployment results. Synthetic fixtures must be labeled and kept separate.
- Store credentials in environment variables; provide `.env.example`, ignore `.env`, local data, caches and generated artifacts. Do not commit raw datasets until redistribution terms are verified.
- Never overwrite unrelated user changes. Keep changes small, explain decisions and preserve reproducibility.
- Prefer working ETL and database quality over decorative UI. Avoid unnecessary AI/LLM features.

## Verification and reporting
- Run relevant tests after every implementation phase. Include unit and real PostgreSQL integration tests where possible.
- Test duplicates, missing identifiers, invalid types, legitimate nulls, schema drift, retries, unit conversion and idempotent reprocessing.
- Report actual collected/accepted/rejected counts, commands executed, test outcomes, blockers and next steps. Do not report unexecuted checks as passing.
- Targets: 100,000 real pitches across leagues, report counts per league, at least 10 quality rules and 10 APIs. These are targets, not achieved results.
- Maintain README setup instructions, architecture, data dictionary, and measured results. Document deviations from the specification.

## First task
Inspect git status, current implementation and tests; document the migration plan. Do not reset, discard or overwrite the ongoing MLB work. Audit KBO sources, then introduce a common adapter interface and authorized KBO CSV import. Verify observed schema before migrations; test MLB regressions. If network or Docker access is unavailable, report the limitation and provide exact commands for local execution; do not silently replace real data with mock data.

## Two-person collaboration
- Read the team ownership and Git workflow in PROJECT_SPEC.md. Check the current branch and existing changes before coding. Work only within the assigned issue scope.
- Agree on the API contract before parallel frontend/backend implementation. Use clearly labeled fixtures only for development and tests.
- Do not push, merge, publish raw data, change visibility, or overwrite another contributor's work without authorization. Include test evidence and blockers in each PR summary.
- Prioritize P0 end-to-end MVP, then measured P1 targets, then optional P2 tasks.

## KBO-first transition (overrides earlier MLB-only plans)
- Read revised PROJECT_SPEC.md sections 3, 6, 7 and 15 first. Preserve in-progress work and stop at a safe checkpoint; do not run destructive git or database commands.
- Implement league/source metadata, adapter contracts and non-destructive migrations incrementally. Existing API clients must remain compatible. UI defaults to KBO with an explicit MLB switch and empty state if KBO is unavailable.
- Record verified permissions and available fields in docs/source_audit.md. Until permission is verified, only implement an import path for authorized files; do not run a KBO scraper. Never infer physical coordinates from unknown pixel units.
- Unsupported fields remain NULL/N/A. Never invent KBO tracking data or relabel MLB data. Report actual KBO/MLB counts separately. If KBO is blocked, preserve the working MLB MVP and document the blocker.
