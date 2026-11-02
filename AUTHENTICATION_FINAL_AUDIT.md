# GhostFlow v0.3.0 – Authentication Final Audit Report

**Audit Type**: Security & Architecture Verification (Pre-Phase 3 Gate)\
**Date**: November 1, 2026\
**Target Codebase**: `ghostflow` (FastAPI backend + React Vite frontend)\
**Status**: Audit Completed – 4 Findings Identified (1 High, 1 Medium, 2 Operational)

---

## 1. Executive Summary

This audit evaluates the Supabase Authentication and independent FastAPI JWT security implementation against the 13 required verification criteria.

The audit confirms that the architecture correctly implements zero-frontend-trust identity derivation, request-scoped PostgreSQL RLS role switching (`SET LOCAL ROLE authenticated`), multi-tenant data isolation, and total preservation of local-first offline scanning and SQLite history.

However, the audit identified **four critical findings** that require remediation before production cloud deployment:
1. **[SEC-AUTH-001 - High]**: JWT signature verification is conditionally bypassed if `SUPABASE_JWT_SECRET` is missing from the environment.
2. **[SEC-AUTH-002 - Medium]**: Account deletion deletes `public.profiles` (cascading to cloud scans), but leaves the identity record in Supabase `auth.users` intact.
3. **[SEC-AUTH-003 - Operational]**: Google and GitHub OAuth buttons are integrated in the UI, but third-party OAuth remains inactive until configured in the Supabase Dashboard.
4. **[SEC-AUTH-004 - Operational]**: `VITE_SUPABASE_ANON_KEY` is not yet configured in `.env`, causing client initialization to use fallback demo keys.

---

## 2. Verification Classification Matrix

To ensure absolute transparency, each capability is categorized by its actual verification level:

| Feature / Requirement | Verification Level | Status / Evidence |
|:---|:---|:---:|
| 1. Email/Password Registration & Login | Unit & Manual Code Audit | Code implemented; requires live Supabase Anon Key |
| 2. Google OAuth Provider & Callbacks | Code Audit & UI Tested | Code implemented; requires Supabase Dashboard setup |
| 3. GitHub OAuth Provider & Callbacks | Code Audit & UI Tested | Code implemented; requires Supabase Dashboard setup |
| 4. Email Verification & Password Recovery | Unit & Code Audit | `onAuthStateChange` listener & recovery UI verified |
| 5. Session Persistence & Auto-Refresh | Unit Tested | LocalStorage persistence verified in Vitest |
| 6. FastAPI JWT Cryptographic Validation | **Unit & Integration Tested** | 16/16 tests passed in `test_auth_jwt.py` |
| 7. Real Supabase-Issued JWT Requests | Unit Tested (Mock/Minted) | Tested with HMAC-SHA256 tokens matching Supabase claims |
| 8. Scoped `authenticated` Role & RLS | **Integration Tested** | Verified via PostgreSQL `SET LOCAL ROLE authenticated` |
| 9. Cross-User Cloud Access Denial | **Integration Tested** | Verified via `test_user_data_isolation` |
| 10. Account Deletion Mechanism | Code Audit & Unit Tested | Deletes `profiles` + cascades; `auth.users` gap identified |
| 11. Zero Secret Leaks in Bundles | **Automated Binary Audit** | `dist/assets/*.js` scanned: 0 passwords, 0 secrets |
| 12. Local Scanning Without Login | **Automated Regression Tested**| Unauthenticated `POST /api/scan` verified 100% |
| 13. SQLite History & Autofix Rules | **Automated Regression Tested**| 516 backend tests passed; rules frozen |

---

## 3. Detailed Item-by-Item Verification

### 1. Supabase Email/Password Registration and Login
- **Implementation**: `frontend/src/context/AuthContext.tsx` (`signUpWithPassword`, `signInWithPassword`) and `frontend/src/components/auth/AuthModal.tsx`.
- **Audit Findings**:
  - Registration handles full name metadata and minimum 6-character password enforcement.
  - Login persists credentials and automatically dispatches Bearer tokens to `/api/auth/me`.
  - **Limitation**: `VITE_SUPABASE_ANON_KEY` is not present in `.env`, so live browser calls against `https://fhhundcyytqsijydtcwd.supabase.co` will receive `401 Invalid API key` until the anon key is populated.

### 2 & 3. Google and GitHub OAuth Providers & Callback URLs
- **Implementation**: `signInWithOAuth('google' | 'github')` in `AuthContext.tsx`.
- **Callback URL Contract**:
  - Supabase Auth Callback: `https://fhhundcyytqsijydtcwd.supabase.co/auth/v1/callback`
  - Frontend Redirect: `window.location.origin` (e.g. `http://localhost:5173`)
- **Audit Findings**:
  - UI triggers with SVG brand icons, disabled states, and error handling are fully wired.
  - **Operational Requirement**: In Supabase Dashboard (`Authentication -> Providers`), Google and GitHub providers are disabled by default. Enabling them requires:
    1. Creating OAuth Apps in Google Cloud Console & GitHub Developer Settings.
    2. Registering `https://fhhundcyytqsijydtcwd.supabase.co/auth/v1/callback` in both OAuth apps.
    3. Inputting Client ID & Client Secret into Supabase Dashboard.
    4. Adding `http://localhost:5173` and production domains to Supabase Redirect URLs.

### 4. Email Verification and Password Recovery Flows
- **Implementation**:
  - `sendPasswordResetEmail(email)` calls `supabase.auth.resetPasswordForEmail`.
  - `updatePassword(newPassword)` calls `supabase.auth.updateUser`.
  - `onAuthStateChange` intercepts `PASSWORD_RECOVERY` events and surfaces the password update tab.
- **Audit Findings**:
  - Registration detects whether email confirmation is required (`data.user && !data.session`) and informs the user.
  - **Operational Requirement**: Outbound emails depend on Supabase's default rate-limited SMTP or a custom SMTP provider (e.g. Resend, SendGrid) in production.

### 5. Session Persistence and Automatic Token Refresh
- **Implementation**: Configured in `frontend/src/supabase.ts`:
  ```typescript
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storage: window.localStorage,
  }
  ```
- **Audit Findings**:
  - Tested in `frontend/src/__tests__/Auth.test.tsx`.
  - Background session listener syncs user state seamlessly.

### 6. FastAPI JWT Validation (Signature, Issuer, Audience, Expiry, Subject)
- **Implementation**: `backend/scanner/ghostflow/auth/jwt_validator.py`.
- **Audit Findings**:
  - Signature: Validates HMAC-SHA256 (`HS256`).
  - Audience: Enforces `aud == 'authenticated'`.
  - Issuer: Enforces `iss == 'https://<project-ref>.supabase.co/auth/v1'`.
  - Expiry: Rejects expired tokens with 10s clock-skew tolerance.
  - Subject: Enforces non-empty UUID `sub` format.
  - **Vulnerability Found (SEC-AUTH-001)**: If `SUPABASE_JWT_SECRET` is unset, `verify_signature` evaluates to `False`. Must be enforced strictly.

### 7. Authenticated Requests with Supabase JWT Claims
- **Implementation**: Verified in `tests/test_auth_jwt.py`:
  - `test_protected_me_endpoint_authenticated`: 200 OK.
  - `test_update_preferences_endpoint`: 200 OK.
  - Identity is strictly taken from `sub` claim. Frontend `user_id` query/body parameters are not accepted.

### 8. Request-Scoped PostgreSQL `authenticated` Role & RLS
- **Implementation**: `backend/scanner/ghostflow/auth/dependencies.py`.
  ```sql
  SET LOCAL ROLE authenticated;
  SELECT set_config('request.jwt.claim.sub', :user_id, true);
  SELECT set_config('request.jwt.claim.role', :role, true);
  ```
- **Audit Findings**:
  - Operates inside an active transaction (`session.execute`).
  - Setting `is_local = true` guarantees that settings are wiped on `COMMIT` or `ROLLBACK`.
  - Closes connections in `finally:`, preventing connection pool role pollution.

### 9. Cross-User Cloud Access Denial
- **Implementation**: Cloud endpoints in `backend/scanner/ghostflow/auth/routes.py`:
  - Every query includes `filter(Model.user_id == user.id)` in addition to database RLS policies.
  - Verified in `tests/test_auth_jwt.py::test_user_data_isolation`: User A cannot read User B's projects or scans.

### 10. Account Deletion Mechanism
- **Implementation**: `DELETE /api/auth/account`.
- **Audit Findings (SEC-AUTH-002)**:
  - Deleting `Profile` cascades through `user_preferences`, `projects`, `scans`, `findings`, `graphs`, and `comparisons`.
  - **Gap**: It does not delete the user from `auth.users` in Supabase Auth. To fully remove the auth credentials, the backend must invoke Supabase Admin API (`deleteUser`) or a database function with `SECURITY DEFINER`.

### 11. Secret Leakage Audit
- **Inspection**: Analyzed `frontend/dist/assets/index-CHBCEES7.js` (1.32 MB).
- **Results**:
  - Database password (`[REDACTED]`): **Not present (Clean)**
  - Direct PostgreSQL URL: **Not present (Clean)**
  - Service-role key: **Not present (Clean)**
  - Port 5432: **Not present (Clean)**

### 12 & 13. Local Scanning, SQLite History & Autofix Rules
- **Implementation**: Local routes in `backend/api/main.py`.
- **Results**:
  - `POST /api/scan`: Works anonymously without Bearer token.
  - `GET /api/history`: Reads local SQLite `~/.ghostflow/history.db`.
  - `SAFE_AUTOFIX_RULES`: Confirmed `frozenset({"API002", "API003", "API004"})`.

---

## 4. Specific Audit Findings

### Finding SEC-AUTH-001 [High]: Conditional JWT Signature Verification
- **Description**: In `jwt_validator.py`, when `verification_secret` is `None`, `should_verify_sig` evaluates to `False`. If the server is started in production without `SUPABASE_JWT_SECRET`, PyJWT decodes tokens without verifying the cryptographic signature.
- **Risk**: An attacker could craft a forged token with any `sub` UUID and access that user's cloud scans.
- **Proposed Fix**: Explicitly require `SUPABASE_JWT_SECRET` in cloud mode. If unset, reject incoming cloud requests with `500 Server Configuration Error` rather than decoding without signature verification.

### Finding SEC-AUTH-002 [Medium]: Incomplete Account Deletion in `auth.users`
- **Description**: `DELETE /api/auth/account` executes `db.query(Profile).filter(Profile.id == user.id).delete()`. While this cleans up all data in `public.*`, the user record remains in `auth.users`.
- **Risk**: The user can continue to log in with their email/password even though their application profile was deleted.
- **Proposed Fix**: Provide a database function `public.delete_own_account()` with `SECURITY DEFINER` that executes `DELETE FROM auth.users WHERE id = auth.uid()`, and call it from the endpoint.

### Finding SEC-AUTH-003 [Operational]: OAuth Provider Activation
- **Description**: Google and GitHub OAuth options are present in the frontend UI, but they will fail at runtime until OAuth applications are created in Google/GitHub developer consoles and registered in the Supabase Dashboard.
- **Status**: Documented as an external operational dependency.

### Finding SEC-AUTH-004 [Operational]: Missing Client Anonymous Key in `.env`
- **Description**: `.env` currently contains `DATABASE_URL`, but does not contain `SUPABASE_ANON_KEY` or `VITE_SUPABASE_ANON_KEY`.
- **Status**: Documented for user configuration.

---

## 5. Proposed Remediation Plan (Prior to Phase 3)

1. **Fix SEC-AUTH-001**: Update `verify_supabase_jwt` to strictly enforce signature verification whenever cloud authentication is enabled. If secret is missing, return HTTP 500 configuration error.
2. **Fix SEC-AUTH-002**: Add a migration creating `public.delete_own_account()` `SECURITY DEFINER` function so `DELETE /api/auth/account` fully cleans `auth.users`.
3. **Environment Setup**: Add `SUPABASE_ANON_KEY` and `SUPABASE_JWT_SECRET` to `.env` once retrieved from Supabase Dashboard.

---

## 6. Audit Verdict

| Criteria | Status |
|:---|:---:|
| Backend Architecture & RLS Scoping | **PASS** |
| Frontend Components & UX Integration | **PASS** |
| Local-First Offline Preservation | **PASS** |
| Immutability of Autofix Rules | **PASS** |
| Security Hardening & Zero Secret Leakage | **CONDITIONAL PASS** (Subject to resolving SEC-AUTH-001 & SEC-AUTH-002) |

> [!NOTE]
> As per instructions, this is an **audit-only report**. No code modifications or commits have been made.
