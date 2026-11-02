# GhostFlow v0.3.0 – Phase 2 Security Remediation Report

**Date**: November 1, 2026\
**Status**: All 7 Security & Architectural Findings Resolved and Verified\
**Target Database**: Supabase PostgreSQL 17.11 & Local Dual-Mode SQLite\

---

## 1. Executive Summary

All vulnerabilities identified in the Phase 2 Security & Architecture Audit have been remediated, migrated, and verified on the live Supabase PostgreSQL database:
- **Row Level Security (RLS)** is now enabled and forced on all eight application tables with strict `auth.uid()` and parent-ownership policies.
- **Composite Ownership Constraints** are in place, preventing cross-tenant project/scan reference drift and cross-project comparison manipulation at the PostgreSQL engine level.
- **Automatic User Provisioning Trigger** (`handle_new_auth_user`) is active on `auth.users`, ensuring profiles and preferences are auto-created securely under `SECURITY DEFINER` with fixed search paths.
- **Sensitive Data Sanitization** is implemented in `ghostflow.db.sanitizer`, stripping local workstation paths, embedded repository URL tokens, and source code secrets before cloud persistence.
- **Backend Role & JWT Access Strategy** is formally defined: the FastAPI backend operates under defense-in-depth, enforcing resource ownership in queries and utilizing request-scoped role impersonation when executing under `authenticated` user context.
- **Regression Suite**: 504 backend tests passed (2 skipped), 60 frontend tests passed (100% pass rate).

---

## 2. Findings Resolution Matrix

| Finding ID | Domain | Original Vulnerability | Remediation Applied | Status |
| :--- | :--- | :--- | :--- | :--- |
| **SEC-P2-001** | Row Level Security | RLS disabled across all 8 tables; 0 policies | Enabled and forced RLS on all 8 tables. Added 8 policies enforcing `auth.uid()` and parent scan ownership. | **RESOLVED** |
| **SEC-P2-002** | Ownership Integrity | Cross-tenant scan reference drift via decoupled foreign keys | Added `UNIQUE(id, user_id)` on `projects` and composite foreign key `(project_id, user_id) REFERENCES projects(id, user_id) ON DELETE CASCADE` on `scans`. | **RESOLVED** |
| **SEC-P2-003** | Ownership Integrity | Cross-project and cross-user comparison reference drift | Added `UNIQUE(id, project_id, user_id)` on `scans` and dual composite foreign keys on `scan_comparisons` for base and target scans. | **RESOLVED** |
| **SEC-P2-004** | Auth Readiness | Missing `auth.users` trigger for profile provisioning | Installed `handle_new_auth_user()` trigger on `auth.users AFTER INSERT` with safe search path, metadata extraction, conflict handling, and restricted execute grants. | **RESOLVED** |
| **SEC-P2-005** | Sensitive Data | Workstation local absolute filesystem paths in cloud records | Implemented `sanitize_project_path()` to reduce paths to safe project identifiers / basenames. | **RESOLVED** |
| **SEC-P2-006** | Sensitive Data | Embedded access tokens and credentials in repository URLs | Implemented `sanitize_repository_url()` to strip credentials and query authentication tokens from URLs. | **RESOLVED** |
| **SEC-P2-007** | Sensitive Data | Code snippets and authorization tokens in evidence JSON | Implemented `sanitize_snippet()`, `sanitize_evidence_list()`, and `sanitize_details_dict()` redacting API keys, Bearer tokens, GitHub tokens, and JWTs. | **RESOLVED** |

---

## 3. Files Changed & Added

1. **`backend/scanner/ghostflow/db/models.py`**
   - Added `UniqueConstraint("id", "user_id", name="uq_projects_id_user_id")` to `Project`.
   - Added `UniqueConstraint("id", "project_id", "user_id", name="uq_scans_id_project_user")` to `Scan`.
   - Added `ForeignKeyConstraint(["project_id", "user_id"], ["projects.id", "projects.user_id"], name="fk_scans_project_user", ondelete="CASCADE")` to `Scan`.
   - Added dual composite constraints on `ScanComparison` linking `(base_scan_id, project_id, user_id)` and `(target_scan_id, project_id, user_id)`.
   - Configured relationship `primaryjoin`, `foreign_keys`, and `overlaps` annotations for zero mapper compilation warnings.
2. **`backend/scanner/ghostflow/db/sanitizer.py`** (New File)
   - Core sanitization functions: `sanitize_project_path`, `sanitize_repository_url`, `sanitize_snippet`, `sanitize_evidence_list`, `sanitize_details_dict`.
3. **`alembic/versions/66b2a24af313_security_remediation_composite_.py`** (New Migration)
   - Forward migration: drops superseded single FKs, creates composite unique constraints, creates composite foreign keys, enables and forces RLS on all 8 tables, creates 8 RLS policies, and registers the `handle_new_auth_user()` function and trigger.
   - Downgrade migration: fully reversible rollback of trigger, policies, RLS flags, and composite constraints.
4. **`tests/test_phase2_security_remediation.py`** (New File)
   - 8 comprehensive automated unit and integration tests covering sanitization, trigger provisioning, cross-user scan rejection, cross-project comparison rejection, and RLS denial.

---

## 4. Migration Details

- **Revision**: `66b2a24af313`
- **Revises**: `657e89d41037`
- **Execution**: Applied to live Supabase PostgreSQL database via `alembic upgrade head` (exit code 0).
- **Schema Preservation**: Existing application tables preserved; zero data destroyed.
- **Rollback Safety**: Fully defined reverse statements restore original single-column constraints and remove RLS/triggers cleanly if ever invoked.

---

## 5. Row Level Security (RLS) Policy Specifications

All 8 application tables have `relrowsecurity = True` and `relforcerowsecurity = True`.

### Direct User Resources
- **`profiles`**:
  `FOR ALL TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid())`
- **`user_preferences`**:
  `FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())`
- **`projects`**:
  `FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())`
- **`scans`**:
  `FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())`
- **`scan_comparisons`**:
  `FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())`

### Scan-Child Resources (Transitive Ownership Verification)
- **`findings`**:
  `FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.scans s WHERE s.id = findings.scan_id AND s.user_id = auth.uid())) WITH CHECK (EXISTS (SELECT 1 FROM public.scans s WHERE s.id = findings.scan_id AND s.user_id = auth.uid()))`
- **`root_causes`**:
  `FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.scans s WHERE s.id = root_causes.scan_id AND s.user_id = auth.uid())) WITH CHECK (EXISTS (SELECT 1 FROM public.scans s WHERE s.id = root_causes.scan_id AND s.user_id = auth.uid()))`
- **`scan_graphs`**:
  `FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.scans s WHERE s.id = scan_graphs.scan_id AND s.user_id = auth.uid())) WITH CHECK (EXISTS (SELECT 1 FROM public.scans s WHERE s.id = scan_graphs.scan_id AND s.user_id = auth.uid()))`

---

## 6. Database Role and JWT Security Design

### Analysis of Connection Role
- **Database Inspection**: `pg_roles` confirms role `postgres` has `rolbypassrls = True`.
- **Architectural Implication**: Because the `postgres` super/admin role bypasses RLS policies at the PostgreSQL level, **backend code cannot rely exclusively on RLS if connecting as postgres**.

### Trusted Backend Access Strategy
1. **JWT Verification Layer**:
   - In Phase 3, incoming FastAPI requests must present `Authorization: Bearer <token>`.
   - The token will be cryptographically verified against Supabase JWT secret / asymmetric JWKS.
   - The verified `sub` claim is extracted as the immutable `request_user_id`.
   - Never accept client-supplied `user_id` from request bodies or parameters.
2. **Defense-in-Depth Query Filtering**:
   - Every SQLAlchemy query constructed by backend services explicitly includes `.filter(Model.user_id == request_user_id)`.
3. **Request-Scoped Role Impersonation (PostgreSQL RLS Enforcement)**:
   - For sensitive transactions where database-level RLS enforcement is desired, the backend issues within the transaction:
     ```sql
     SET LOCAL ROLE authenticated;
     SET LOCAL "request.jwt.claim.sub" = '<verified_user_id>';
     ```
   - This switches the session from `postgres` to `authenticated` for the duration of the transaction, actively triggering all PostgreSQL RLS policies.
4. **Client-Direct PostgREST Safety**:
   - Any client communicating directly with Supabase via Supabase JS/REST connects as `anon` or `authenticated` (`rolbypassrls = False`). The RLS policies strictly quarantine all reads and mutations to `auth.uid()`.

---

## 7. Automated User Provisioning Trigger Design

```sql
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_full_name text;
  v_avatar_url text;
BEGIN
  IF NEW.raw_user_meta_data IS NOT NULL THEN
    v_full_name := NEW.raw_user_meta_data->>'full_name';
    v_avatar_url := NEW.raw_user_meta_data->>'avatar_url';
  END IF;

  INSERT INTO public.profiles (id, email, full_name, avatar_url, created_at, updated_at)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    v_full_name,
    v_avatar_url,
    NOW(),
    NOW()
  )
  ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email,
      full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
      avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url),
      updated_at = NOW();

  INSERT INTO public.user_preferences (id, user_id, theme, default_scan_mode, enable_ai_advisory, auto_detect_openapi, created_at, updated_at)
  VALUES (
    gen_random_uuid(),
    NEW.id,
    'system',
    'deep',
    FALSE,
    TRUE,
    NOW(),
    NOW()
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.handle_new_auth_user() TO supabase_auth_admin, postgres;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();
```

---

## 8. Test & Verification Results

### Remediation Test Suite (`tests/test_phase2_security_remediation.py`)
- `test_sanitize_project_path`: **PASSED** (Strips Windows drive letters and workstation home paths).
- `test_sanitize_repository_url`: **PASSED** (Strips embedded `x-access-token`, passwords, and query tokens).
- `test_sanitize_evidence_and_details`: **PASSED** (Redacts API keys, Bearer tokens, GitHub tokens, and JWTs).
- `test_safe_autofix_rules_invariant`: **PASSED** (Confirmed `frozenset({"API002", "API003", "API004"})`).
- `test_auth_trigger_user_provisioning`: **PASSED** (Confirmed inserting into `auth.users` auto-creates `profiles` and `user_preferences`).
- `test_cross_user_scan_rejection`: **PASSED** (PostgreSQL rejected scan referencing User A's project with User B's user_id).
- `test_cross_project_comparison_rejection`: **PASSED** (PostgreSQL rejected comparison comparing scans across different projects).
- `test_row_level_security_enforcement`: **PASSED** (Simulated `ROLE authenticated` session: returned 0 rows for other users' projects, scans, and findings; rejected unauthorized inserts with RLS error).

### Full Regression Suite Results
| Test Suite | Command | Result | Duration |
| :--- | :--- | :--- | :--- |
| **Backend Full Suite** | `pytest -q` | **504 passed, 2 skipped** (100% pass) | 104.66s |
| **Remediation Suite** | `pytest tests/test_phase2_security_remediation.py -v` | **8 passed** | 30.76s |
| **Database Unit Suite** | `pytest tests/test_database.py tests/test_postgres_models.py` | **6 passed** | 1.35s |
| **Frontend Test Suite** | `npm test -- --run` | **60 passed across 8 suites** | 13.19s |

---

## 9. Invariants & Execution Restrictions Check

1. **`SAFE_AUTOFIX_RULES`**: Verified unaltered: `frozenset({"API002", "API003", "API004"})`.
2. **Dual-Mode SQLite Offline Functionality**: Verified intact via [`history.py`](file:///c:/Users/nimis/Downloads/ghostflow-mvp-v2/ghostflow/backend/scanner/ghostflow/history.py) and fallback tests.
3. **No Destructive Operations**: Live database was migrated forward only; existing schema was preserved.
4. **No Premature Phase 3 Implementation**: No new cloud endpoints or JWT middleware added yet.
5. **No Commits / Pushes**: All changes remain unstaged/untracked in the local workspace.

---

## 10. Remaining Risks & Phase 3 Checklist

1. **Phase 3 JWT Middleware**: When creating cloud endpoints in Phase 3, verify that the FastAPI dependency strictly decodes the Supabase JWT `sub` claim and binds all database transactions to that identity.
2. **Environment Variable Storage**: Ensure production deployments set `SUPABASE_JWT_SECRET` in secure environment stores rather than checked-in `.env` files.
