# Changelog

All notable changes to GhostFlow are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [0.4.0] - 2026-11-02

### Added
- **GitHub Actions PR Intelligence Composite Action (`action.yml`)**:
  - Cloud CI workflow integration analyzing pull request head vs base branch differences.
  - Configurable quality gates: `report` (advisory), `warn` (warning annotations), and `enforce` (fails check on qualifying confirmed defects).
  - Anti-spam comment engine: searches pull request comments for `<!-- ghostflow-pr-report -->` and updates in-place via GitHub REST API `PATCH`.
  - Non-blocking candidate impact guarantee: candidate change impact pathways never fail quality gates alone.
  - Security hardening: token masking (`ghp_***`, `github_pat_***`), strictly minimal permissions (`contents: read`, `pull-requests: write`), and pure read-only static scanning.
- **Python 3.11 Cross-Runtime Compatibility**:
  - Pre-normalized diff file paths in `repair.py` to prevent PEP 701 backslash f-string syntax errors on Python 3.11 cloud runners.
  - Automated AST regression test validating zero backslashes in f-string expressions across the entire scanner package.
- **Interactive 3D WebGL Architecture Visualization**:
  - Optional 3D Orbit Space alongside the default 2D flow graph.
  - Tiered spatial grouping: Frontend (Y: 42), Backend (Y: 6), Database (Y: -32), and Root Causes (Y: 68).
  - Distinguishable relationship lines: solid for confirmed contracts, dashed (`LineDashedMaterial`) for candidate/inferred connections.
  - Shared Node Inspector Drawer accessible in both 2D and 3D views.
  - Reduced-motion OS detection to automatically pause auto-rotation.
- **Platform Usability & Scorecard Enhancements**:
  - Release Readiness Scorecard modal with objective quality percentage and gate criteria.
  - Shareable Diagnostic Reports in GitHub-flavored Markdown, JSON, and plain text.
  - Historical Project Health Timeline visualizing defect trends across saved scans.
  - Recommended Test Selection with 1-click terminal execution command copying.
  - Plain-English beginner explanation breakdowns on all diagnostic finding cards.
  - 5 theme presets (Obsidian Dark, Clean Light, System, Calm Neutral, Deep Blue) with 6 accent colors.

### Changed
- Promoted scanner package and dashboard versions to `0.4.0`.
- Refined unified diff generator to produce standard forward-slash headers (`a/...`, `b/...`) across all operating systems.

---

## [0.3.0] - 2026-11-02

### Added
- **Multi-Root Monorepo Discovery Engine**:
  - Automatically identifies and analyzes multi-package repositories (`apps/*`, `services/*`, `packages/*`).
  - Supports polyglot application discovery (multiple React frontends, multiple FastAPI and Express backend services).
  - Cross-package boundary analysis with zero duplicate file indexing.
- **TypeScript Path Alias Resolution**:
  - Full AST resolution of `tsconfig.json` `compilerOptions.paths` and `baseUrl`.
  - Supports wildcard path alias mappings (e.g. `@api/*`, `@components/*`, `@contracts/*`).
  - Implements recursive `extends` inheritance for shared base configurations.
- **Database Schema Intelligence (DB001 – DB007)**:
  - Pure static AST inspection of SQLAlchemy Declarative models and Alembic migration scripts.
  - `DB001`: Model table missing in Alembic migrations.
  - `DB002`: Model column missing in Alembic migration table.
  - `DB003`: Column type discrepancy between model definition and migration schema.
  - `DB004`: Column nullability or default value conflict.
  - `DB005`: Foreign key definition targets nonexistent table or column.
  - `DB006`: Foreign key column lacks an index in both model and migration.
  - `DB007`: Broken or orphaned Alembic migration revision chain.
  - Zero execution of arbitrary project code; zero live database connection requirements during local static analysis.
- **Git-Aware Change Impact Analysis**:
  - Working tree Git inspection via `/api/impact` mapping modified files to architectural roles (`database`, `backend`, `frontend`, `config`, `test`).
  - Risk level scoring (`HIGH`, `MEDIUM`, `LOW`) with downstream caller propagation pathways.
  - Prominent UI disclaimer distinguishing potential change impact from statically confirmed defects.
- **Independent Verification Engine**:
  - Transition comparison via `/api/verify` evaluating before-and-after scans deterministically.
  - Categorizes findings into `resolved_findings`, `remaining_findings`, and `regressions_introduced`.
  - Emits objective status verdicts (`IMPROVED`, `REGRESSED`, `UNCHANGED`).
- **Cloud Workspace & Authentication (Hybrid Local/Cloud)**:
  - Supabase OAuth integration (Google & GitHub) with PKCE callback exchange and token persistence.
  - PostgreSQL cloud persistence with strict Row-Level Security (RLS) user isolation.
  - Complete unauthenticated local scanning workflow retained without restrictions.
  - Remote GitHub repository scanning with strict read-only enforcement (HTTP 403 on patch requests).
- **Modern Workspace UI/UX Implementation**:
  - Clean, distraction-free developer workspace with theme support (Dark, Light, System).
  - Root-cause graph visualization, finding triage, and symptom collapse controls.
  - Safe repair assistant with unified diff preview, explicit approval requirements, and 1-click rollback.

### Changed
- Expanded deterministic rule engine from 34 to 41 rules across 8 categories.
- Enhanced `README.md` with complete installation, configuration, CLI, and troubleshooting documentation.
- Streamlined frontend layout by removing orphaned legacy components (`AppShell.tsx`, `CanvasPanel.tsx`, `InspectorPanel.tsx`, `TriageRail.tsx`).

### Security & Safety
- **Strict Autofix Boundary Preserved**: `SAFE_AUTOFIX_RULES = frozenset({"API002", "API003", "API004"})`. Database schema diagnostics (`DB001`–`DB007`) are strictly advisory and require human-authored migrations.
- Fail-closed security posture for unauthenticated cloud endpoints (HTTP 401).
- Path traversal defense preventing escapes outside `GHOSTFLOW_ALLOWED_ROOTS`.
