# GhostFlow v0.3.0 – Phase 2 Security and Architecture Audit

**Target System**: GhostFlow Persistence Foundation (Supabase PostgreSQL 17.11 & Dual-Mode SQLite)\
**Date**: November 1, 2026\
**Audit Scope**: Database Ownership Integrity, Row Level Security (RLS), Sensitive Data Handling, Authentication Readiness, Migration Safety, and Regression Integrity.\
**Mode**: Read-Only Audit (No schema or code modifications performed)

---

## Executive Summary

Phase 2 successfully implemented the SQLAlchemy models and initial Alembic migration for all 8 application entities, achieving 100% test pass rates (496 backend, 60 frontend). However, an architectural security review reveals **critical and high-priority isolation gaps** that must be addressed before exposing cloud endpoints or connecting client applications:

1. **Row Level Security (RLS) is currently completely disabled** on all 8 application tables in PostgreSQL. Without RLS, direct Supabase client queries (via Supabase JS / PostgREST) would allow any authenticated or anonymous user to read/modify any user's projects, scans, and findings.
2. **Ownership Integrity lacks composite foreign keys**: A scan can technically be created with `user_id = User_A` and `project_id = Project_B` because `scans` currently lacks a composite foreign key constraint `(project_id, user_id) REFERENCES projects(id, user_id)`. Similar vulnerabilities exist on `scan_comparisons`.
3. **Automated User Profile Provisioning is missing**: Supabase Auth creates users in `auth.users`, but there is no database trigger to automatically provision corresponding rows in `public.profiles` and `public.user_preferences`.
4. **Local Host Paths & Potential Secrets in JSON**: `scans.project_path` persists absolute host filesystem paths (e.g., `C:\Users\<username>\...`), and unredacted source evidence could expose secrets.

---

## Audit Findings Matrix

| Finding ID | Domain | Vulnerability / Issue | Severity | Status |
| :--- | :--- | :--- | :--- | :--- |
| **SEC-P2-001** | Row Level Security | RLS disabled across all 8 application tables | **CRITICAL** | Pending Fix |
| **SEC-P2-002** | Ownership Integrity | Cross-tenant reference drift via decoupled foreign keys | **HIGH** | Pending Fix |
| **SEC-P2-003** | Ownership Integrity | Cross-project and cross-user comparison reference drift | **HIGH** | Pending Fix |
| **SEC-P2-004** | Auth Readiness | Missing `auth.users` post-signup trigger for profile creation | **MEDIUM** | Pending Fix |
| **SEC-P2-005** | Sensitive Data | Leakage of local machine paths into cloud database records | **MEDIUM** | Pending Fix |
| **SEC-P2-006** | Sensitive Data | Lack of credential and token scrubbing in repository URLs | **MEDIUM** | Pending Fix |
| **SEC-P2-007** | Sensitive Data | Raw code snippet exposure in finding evidence JSON | **LOW** | Pending Fix |
| **SEC-P2-008** | Migration Safety | Downward migrations lack pre-flight safeguard checks | **LOW** | Verified Safe |

---

## Detailed Findings & Technical Evidence

### 1. Database Ownership Integrity

#### Finding SEC-P2-002: Cross-Tenant Scan Reference via Decoupled Foreign Keys
- **Severity**: **HIGH**
- **File & Line Evidence**:
  - `backend/scanner/ghostflow/db/models.py#L182-L195`
  - `alembic/versions/657e89d41037_create_initial_schema.py#L66-L85`
- **Detailed Finding**:
  In the `scans` table, `project_id` and `user_id` are defined as independent single-column foreign keys:
  ```python
  project_id = Column(Uuid(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
  user_id = Column(Uuid(as_uuid=True), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False)
  ```
  The database enforces that `project_id` exists in `projects` and `user_id` exists in `profiles`, but does **not** enforce that the referenced project actually belongs to the specified `user_id`. A malicious or bug-driven insert could associate User A's scan with User B's project.
- **Required Fix**:
  1. Add a unique constraint to `projects`: `UNIQUE (id, user_id)`.
  2. Add a composite foreign key to `scans`:
     ```sql
     ALTER TABLE scans
     ADD CONSTRAINT fk_scans_project_user
     FOREIGN KEY (project_id, user_id) REFERENCES projects(id, user_id) ON DELETE CASCADE;
     ```

---

#### Finding SEC-P2-003: Cross-Project and Cross-User Comparison Reference Drift
- **Severity**: **HIGH**
- **File & Line Evidence**:
  - `backend/scanner/ghostflow/db/models.py#L328-L365`
  - `alembic/versions/657e89d41037_create_initial_schema.py#L146-L160`
- **Detailed Finding**:
  `scan_comparisons` references `base_scan_id`, `target_scan_id`, `project_id`, and `user_id` via individual foreign keys. A comparison could legitimately reference a `base_scan_id` from Project X and a `target_scan_id` from Project Y, or scans owned by different users, producing corrupted diffs and crossing boundary isolation.
- **Required Fix**:
  1. Add a unique constraint to `scans`: `UNIQUE (id, project_id, user_id)`.
  2. Update `scan_comparisons` with composite foreign keys:
     ```sql
     ALTER TABLE scan_comparisons
     ADD CONSTRAINT fk_comparisons_base_scan_project_user
     FOREIGN KEY (base_scan_id, project_id, user_id) REFERENCES scans(id, project_id, user_id) ON DELETE CASCADE;

     ALTER TABLE scan_comparisons
     ADD CONSTRAINT fk_comparisons_target_scan_project_user
     FOREIGN KEY (target_scan_id, project_id, user_id) REFERENCES scans(id, project_id, user_id) ON DELETE CASCADE;
     ```

---

#### Child Resource Cascading Verification
- **Evidence**:
  - `findings.scan_id REFERENCES scans(id) ON DELETE CASCADE`
  - `root_causes.scan_id REFERENCES scans(id) ON DELETE CASCADE`
  - `scan_graphs.scan_id REFERENCES scans(id) ON DELETE CASCADE`
- **Result**: **PASS**. Deletion of a parent scan or user cleanly cascades down to all findings, root causes, graphs, and comparisons.

---

### 2. PostgreSQL Row Level Security (RLS)

#### Finding SEC-P2-001: RLS Disabled Across All Application Tables
- **Severity**: **CRITICAL**
- **Database Query Evidence** (`pg_class` & `pg_policies`):
  ```
  profiles: RLS enabled = False, force RLS = False
  user_preferences: RLS enabled = False, force RLS = False
  projects: RLS enabled = False, force RLS = False
  scans: RLS enabled = False, force RLS = False
  findings: RLS enabled = False, force RLS = False
  root_causes: RLS enabled = False, force RLS = False
  scan_graphs: RLS enabled = False, force RLS = False
  scan_comparisons: RLS enabled = False, force RLS = False
  Total existing RLS policies: 0
  ```
- **Detailed Finding**:
  Alembic generated standard DDL tables without issuing `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`. In Supabase, if the client connects using the default `anon` or `authenticated` roles through PostgREST (Supabase Client SDK), tables without RLS are exposed to all clients according to default public grants.
- **Required Fix**:
  1. Create a migration enabling and forcing RLS on all tables:
     ```sql
     ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
     ALTER TABLE user_preferences ENABLE ROW LEVEL SECURITY;
     ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
     ALTER TABLE scans ENABLE ROW LEVEL SECURITY;
     ALTER TABLE findings ENABLE ROW LEVEL SECURITY;
     ALTER TABLE root_causes ENABLE ROW LEVEL SECURITY;
     ALTER TABLE scan_graphs ENABLE ROW LEVEL SECURITY;
     ALTER TABLE scan_comparisons ENABLE ROW LEVEL SECURITY;
     ```
  2. Implement strict row policies:
     - For direct user tables (`profiles`, `user_preferences`, `projects`, `scans`, `scan_comparisons`):
       ```sql
       CREATE POLICY "Users can only access own records" ON profiles
       FOR ALL TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());

       CREATE POLICY "Users can only access own projects" ON projects
       FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

       CREATE POLICY "Users can only access own scans" ON scans
       FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
       ```
     - For scan-child tables (`findings`, `root_causes`, `scan_graphs`):
       ```sql
       CREATE POLICY "Users can only access findings of their scans" ON findings
       FOR ALL TO authenticated USING (
         EXISTS (SELECT 1 FROM scans WHERE scans.id = findings.scan_id AND scans.user_id = auth.uid())
       ) WITH CHECK (
         EXISTS (SELECT 1 FROM scans WHERE scans.id = findings.scan_id AND scans.user_id = auth.uid())
       );
       ```

---

### 3. Sensitive Data Handling

#### Finding SEC-P2-005: Local Machine Filesystem Path Exposure in Cloud Scans
- **Severity**: **MEDIUM**
- **File & Line Evidence**:
  - `backend/scanner/ghostflow/db/models.py#L198`: `project_path = Column(String(1024), nullable=False)`
- **Detailed Finding**:
  In local workstation scans, `project_path` records absolute local paths such as `C:\Users\nimis\Downloads\my-project` or `/home/developer/src/repo`. When persisting to a centralized Supabase database, this exposes local operating system directory layouts and host usernames to the cloud.
- **Required Fix**:
  For cloud persistence, normalize `project_path` to a project display name, sanitized relative path, or repository identifier (e.g. `owner/repo` for remote projects or basename for local projects).

---

#### Finding SEC-P2-006: Lack of Embedded Credential Stripping in Repository URLs
- **Severity**: **MEDIUM**
- **File & Line Evidence**:
  - `backend/scanner/ghostflow/db/models.py#L137`: `repository_url = Column(String(1024), nullable=True)`
- **Detailed Finding**:
  Users connecting private repositories could supply URLs containing inline basic authentication or personal access tokens (e.g., `https://x-access-token:ghp_1234567890@github.com/org/repo`). Persisting raw repository URLs without parsing and sanitizing would store access tokens in plaintext in `projects.repository_url`.
- **Required Fix**:
  Introduce URL normalization using `urllib.parse.urlsplit` to strip credentials (`netloc = host[:port]`) before persisting `repository_url`.

---

#### Finding SEC-P2-007: Source Code & Secret Leakage in Findings Evidence JSON
- **Severity**: **LOW**
- **File & Line Evidence**:
  - `backend/scanner/ghostflow/db/models.py#L254`: `evidence_json = Column(JSON, nullable=False, default=list)`
- **Detailed Finding**:
  `evidence_json` stores raw code line snippets extracted during scanning (`source`). If a scanned file contains hardcoded tokens, secret keys, or `.env` entries near an endpoint, those secrets will be serialized directly into `evidence_json`.
- **Required Fix**:
  Run an evidence sanitizer on snippets before database serialization to mask high-entropy strings, authorization headers, and password literals.

---

### 4. Authentication Readiness

#### Finding SEC-P2-004: Missing Supabase Auth Automated User Provisioning Trigger
- **Severity**: **MEDIUM**
- **Database Trigger Evidence** (`pg_trigger` on `auth.users`):
  - 22 foreign key constraint triggers exist on `auth.users`.
  - **Zero** application triggers exist to sync new users to `public.profiles`.
- **Detailed Finding**:
  Because `profiles.id` has a foreign key to `auth.users(id)`, when a new user signs up via Supabase Auth, no corresponding row exists in `public.profiles` or `public.user_preferences`. Any frontend action attempting to create projects or save preferences will fail with a foreign key violation until an application-level profile is explicitly created.
- **Required Fix**:
  Add a PostgreSQL trigger on `auth.users` (`AFTER INSERT`):
  ```sql
  CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
  RETURNS TRIGGER AS $$
  BEGIN
    INSERT INTO public.profiles (id, email, full_name, avatar_url)
    VALUES (
      NEW.id,
      NEW.email,
      NEW.raw_user_meta_data->>'full_name',
      NEW.raw_user_meta_data->>'avatar_url'
    );
    INSERT INTO public.user_preferences (user_id)
    VALUES (NEW.id);
    RETURN NEW;
  END;
  $$ LANGUAGE plpgsql SECURITY DEFINER;

  CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();
  ```

---

#### Client-Supplied Identity & JWT Verification Readiness
- **Inspection of API Layer**:
  - `backend/api/main.py`: Currently operates in local scanner mode; no JWT extraction middleware is present.
- **Requirement for Phase 3**:
  All new cloud endpoints must receive authenticated user identity strictly through a verified JWT claim (`sub`), decoded against the Supabase JWT secret or public JWKS endpoint. Never accept or trust `user_id` passed in request query parameters or request bodies.

---

### 5. Migration Safety Audit

1. **Supabase Internal Schemas Protection**:
   - `alembic/env.py#L32-L37`:
     ```python
     def include_object(object, name, type_, reflected, compare_to):
         if type_ == "table" and getattr(object, "schema", None) == "auth":
             return False
         return True
     ```
   - Confirmed: Supabase internal schema `auth` is strictly protected. Alembic will never attempt to drop, alter, or recreate `auth.users` or other system tables.
2. **Downgrade Verification**:
   - Downgrade script was verified during Phase 2 testing. It cleanly drops all 8 public tables in exact reverse dependency order.
   - Per audit requirements, no downgrades were executed during this audit against the live Supabase database.
3. **Rollback Safety**:
   - Production migrations should follow additive, non-destructive migration principles.

---

### 6. Regression Integrity

1. **SQLite Local-First Fallback**:
   - Verified: `ghostflow/backend/scanner/ghostflow/history.py` functions independently when `DATABASE_URL` is omitted. Local history continues to store WAL-enabled SQLite records in `~/.ghostflow/history.db`.
2. **`SAFE_AUTOFIX_RULES` Whitelist**:
   - Verified: Strictly unaltered:
     ```python
     SAFE_AUTOFIX_RULES == frozenset({"API002", "API003", "API004"})
     ```
3. **Scanner Diagnostic Rule Catalog**:
   - All 34 diagnostic rules (12 API, 6 OAS, 3 BE, 4 FE, 4 CFG, 2 INT, 3 BLD) remain completely intact and active.
4. **Test Suite Integrity**:
   - Backend tests: **496 passed, 2 skipped**.
   - Frontend tests: **60 passed across 8 test suites**.

---

## Required Tests for Phase 3 Preparation

Prior to deploying Phase 3 endpoints, the following test cases must be added:

1. **`test_composite_ownership_isolation`**:
   - Attempt to insert a `Scan` referencing Project A (User A) with `user_id = User B`. Verify PostgreSQL rejects the insert with a composite foreign key constraint error.
   - Attempt to insert a `ScanComparison` referencing scans from two different projects. Verify rejection.
2. **`test_row_level_security_enforcement`**:
   - Connect to Supabase using an authenticated user client. Verify querying `scans` returns only scans matching `auth.uid()`.
   - Verify querying `findings` across scans owned by other users returns 0 rows.
3. **`test_auth_trigger_profile_provisioning`**:
   - Insert a row into `auth.users` via Supabase Auth or test client. Verify that `public.profiles` and `public.user_preferences` rows are automatically created.
4. **`test_evidence_and_url_sanitization`**:
   - Scan a mock project containing sensitive strings and verify that the cloud persistence mapper strips local directories and credentials before writing to PostgreSQL.

---

## Conclusion & Recommendations

The PostgreSQL schema implementation provides a solid structural foundation, but **must not be exposed to frontend or external clients until RLS policies and composite foreign key constraints are applied via a Phase 2.5 migration**.

**Recommended Action Plan Before Phase 3**:
1. Author a supplementary Alembic migration (`add_composite_constraints_and_rls`) to:
   - Add `UNIQUE(id, user_id)` to `projects` and `UNIQUE(id, project_id, user_id)` to `scans`.
   - Add composite foreign keys to `scans` and `scan_comparisons`.
   - Enable RLS on all 8 tables and add policies.
   - Install the `on_auth_user_created` trigger function.
2. Retain all existing code and database tables as-is during this review turn.
