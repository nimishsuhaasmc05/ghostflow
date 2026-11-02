# GhostFlow GitHub Action Setup Guide (v0.4.0)

GhostFlow PR Intelligence brings evidence-backed API contract, database schema drift, and change impact intelligence directly into your GitHub Pull Request workflow.

---

## Quickstart

Add `.github/workflows/ghostflow-pr.yml` to your repository:

```yaml
name: GhostFlow PR Intelligence

on:
  pull_request:
    types: [opened, synchronize, reopened]

permissions:
  contents: read
  pull-requests: write

jobs:
  contract-intelligence:
    name: GhostFlow Contract & Schema Audit
    runs-on: ubuntu-latest
    steps:
      - name: Checkout Repository
        uses: actions/checkout@v4
        with:
          # Full history is recommended so GhostFlow can compare base and head revisions
          fetch-depth: 0

      - name: Run GhostFlow PR Intelligence
        uses: ./ # Or use 'your-org/ghostflow@v0.4.0' when published
        with:
          project-path: '.'
          base-ref: ${{ github.base_ref }}
          head-ref: ${{ github.head_ref }}
          mode: 'report' # 'report', 'warn', or 'enforce'
          fail-on: 'high'
          only-new: 'true'
          post-comment: 'true'
          github-token: ${{ secrets.GITHUB_TOKEN }}
```

---

## Action Inputs & Configuration

| Input | Default | Description |
| :--- | :---: | :--- |
| `project-path` | `.` | Target directory containing your frontend and backend code. |
| `base-ref` | `${{ github.base_ref }}` | Base branch or revision (e.g. `main` or `origin/main`). |
| `head-ref` | `${{ github.head_ref }}` | Head branch or revision. |
| `mode` | `report` | Quality gate mode: `report`, `warn`, or `enforce`. |
| `fail-on` | `high` | Severity threshold (`high`, `medium`, `low`) or comma-separated rule list (e.g. `API001,DB001,DB007`). |
| `only-new` | `true` | Only fail quality gate on newly introduced findings in this PR, ignoring pre-existing technical debt. |
| `post-comment` | `true` | Whether to publish or update the report comment on the Pull Request. |
| `github-token` | `${{ github.token }}` | GitHub token used to post/update the PR comment. |
| `openapi-path` | *(empty)* | Optional path to an explicit OpenAPI JSON/YAML specification file. |

---

## Quality Gate Modes

GhostFlow supports three distinct operational modes to match your team's workflow:

### 1. `mode: 'report'` (Default / Advisory)
- **Behavior:** Runs full diagnostics, generates the PR comment and job summary, but **never blocks the PR** (exits with code 0).
- **Ideal for:** Initial onboarding, monitoring, and advisory insights without disrupting developer velocity.

### 2. `mode: 'warn'` (Non-blocking Warnings)
- **Behavior:** Emits GitHub Actions warning annotations (`::warning::`) and marks the quality gate as `WARNING` in the comment, but **does not block merge** (exits with code 0).
- **Ideal for:** Teams transitioning toward strict contract enforcement who want high visibility on introduced issues.

### 3. `mode: 'enforce'` (Quality Gate Enforcement)
- **Behavior:** Blocks the PR check (exits with code 1) and emits error annotations (`::error::`) if any **confirmed defect** matching `fail-on` is introduced.
- **Critical Safety Guarantee:** GhostFlow **never blocks a PR solely due to candidate change impact predictions**. Only confirmed static contract and schema defects (e.g. missing route `API001`, unmigrated model column `DB002`, broken migration chain `DB007`) can fail the gate.
- **Ideal for:** Production repositories requiring zero contract regression guarantees before merge.

---

## Minimal Permissions

GhostFlow requires strictly minimal GitHub permissions:

```yaml
permissions:
  contents: read        # Required to inspect checked-out source code
  pull-requests: write  # Required to post/update the PR report comment
```

If you do not want GhostFlow to post comments on your Pull Requests and only want GitHub Actions Job Summaries, you can drop `pull-requests: write` and pass `post-comment: 'false'`:

```yaml
permissions:
  contents: read

# ... in step:
with:
  post-comment: 'false'
```

---

## Anti-Spam Duplicate Comment Prevention

GhostFlow automatically manages comments on your Pull Requests:
1. When a PR is opened, GhostFlow posts an initial report comment tagged with `<!-- ghostflow-pr-report -->`.
2. When developers push additional commits (`pull_request: synchronize`), GhostFlow searches for its existing comment and **updates it in place** via GitHub's REST API `PATCH` endpoint.
3. Your Pull Request conversation remains clean and uncluttered without multiple repeated bot comments.

---

## Standalone Terminal & Pre-commit Usage

GhostFlow PR Intelligence can also be run locally on developer workstations without GitHub Actions:

```bash
# Compare working branch against main branch in report mode
ghostflow pr . --base main --mode report

# Enforce zero high-severity defects before submitting a PR
ghostflow pr . --base main --mode enforce --fail-on high

# Export JSON analysis for custom reporting
ghostflow pr . --base main --json-output pr-analysis.json
```

---

## Example Pull Request Reports

### Example 1: Quality Gate PASSED (Clean PR)

```markdown
<!-- ghostflow-pr-report -->

### ✅ GhostFlow Quality Gate: PASSED
> **Evaluation Mode:** `ENFORCE` | **Scanned Files:** 14 | **API Endpoints:** 8 routes, 6 calls
> Base: `a1b2c3d` (main) • Head: `e4f5a6b` (feature-checkout)

| Metric | Count | Status / Notes |
| :--- | :---: | :--- |
| **Newly Introduced Defects** | **0** | 🟢 None introduced |
| **Resolved Defects** | **1** | 🎉 Fixed in this PR |
| **Pre-existing Baseline Issues** | **0** | — |
| **Database Schema Issues** | **0** | 🟢 Schema aligned |
| **Candidate Change Risk** | **LOW** | 2 frontend files modified |

**Status:** Quality gate passed with 0 confirmed defect violations.

### 🟢 Zero New Findings Introduced
This Pull Request introduces no new contract mismatches or schema defects.

### 🎉 Resolved Findings (1)
The following pre-existing defects were resolved by changes in this Pull Request:
- **[API002]** HTTP method mismatch on /api/users (`frontend/src/client.ts:14`)
```

### Example 2: Quality Gate FAILED (Enforce Mode Blocking on Confirmed Defect)

```markdown
<!-- ghostflow-pr-report -->

### ❌ GhostFlow Quality Gate: FAILED
> **Evaluation Mode:** `ENFORCE` | **Scanned Files:** 22 | **API Endpoints:** 12 routes, 14 calls
> Base: `c7d8e9f` (main) • Head: `b1a2c3d` (add-order-status)

| Metric | Count | Status / Notes |
| :--- | :---: | :--- |
| **Newly Introduced Defects** | **2** | 🔴 Action Required |
| **Resolved Defects** | **0** | — |
| **Pre-existing Baseline Issues** | **1** | ℹ️ Unchanged from base |
| **Database Schema Issues** | **1** | ⚠️ Model/migration drift |
| **Candidate Change Risk** | **HIGH** | Database model modified without migration |

**🚨 Pull Request Blocked:** Enforcement mode active: 2 confirmed defect(s) detected matching criteria ('high'). Quality gate failed.

Please address the **2 confirmed defect(s)** detailed below before merging.

### 🚨 New Findings Introduced in this PR

#### 1. [API001] No matching backend route — 🔴 **HIGH**
No backend route was found for POST /api/orders/checkout.

**Evidence Locations:**
  - `apps/storefront/src/api/orders.ts:18` (frontend): `fetch('/api/orders/checkout', { method: 'POST' })`

💡 **Recommendation:** Confirm the URL and method, account for any router prefix, or implement the missing backend endpoint.

---

#### 2. [DB002] Model column missing from migration — 🔴 **HIGH**
Column 'tracking_number' defined on SQLAlchemy model 'Order' is missing from Alembic migration '0003_orders.py'.

**Evidence Locations:**
  - `services/orders/models.py:42` (backend): `tracking_number = Column(String(50))`

💡 **Recommendation:** Run 'alembic revision --autogenerate' to generate a matching migration revision for model changes.

### 🔄 Git-Aware Change Impact Analysis
> [!NOTE]
> **Candidate Impact vs. Confirmed Defect Guarantee:**
> Potential change impact maps propagation pathways statically based on Git diffs.
> Candidate risks indicate recommended testing areas and **never block the quality gate** by themselves.

**Changed Files (3):**
- **Database**: `services/orders/models.py` (modified)
- **Frontend**: `apps/storefront/src/api/orders.ts` (modified), `apps/storefront/src/components/CheckoutButton.tsx` (modified)
```
