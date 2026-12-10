# ATF Universal Task Manager — P0 Live Acceptance Test Matrix (Preparation Only)

**Document purpose:** Structured, evidence-based live acceptance test matrix for P0 Warm Up scope. **Preparation only.** No tests executed in this document’s creation.

**Repository (local):** `/home/oracle69/projects/atf-todo-list`
**Supabase production project (reference):** `rswcflbnybsfshtvdjzo` (do **not** assume migration history verified; do **not** perform DB/config changes).
**Status rule:** **Do not claim any test passed before it has actually been executed.** All rows begin **Actual result: NOT RUN**, **Final status: NOT VERIFIED** until evidence exists.

---

## Constraints (read before executing any test)

- **No production changes:** Do not execute production SQL, do not run/apply migrations (including `0001` re-run, `0002`–`0007`), do not run migration repair, do not modify Supabase configuration (Auth/URL settings, policies, etc.) as part of testing except observing what is documented. If a step would require any of the above, stop and record **NOT VERIFIED** with the blocker.
- **Repository:** Read-only inspection for this phase of work; no source code, environment files, or deployment configuration changes. No commits, pushes, or deployments.
- **Data safety:** **Never delete existing user data** belonging to real users. Create test records only with clear labels (e.g. prefix `P0-ACCEPT-YYYYMMDD-…`). Clean up **only** records you created (see Cleanup).
- **Evidence:** No credentials, tokens, private keys, service role keys, `.env` contents, or unnecessary personal data in evidence. Mask emails/identities where appropriate.
- **Execution gate:** **Do not begin live testing until the target application URL and Supabase environment have been explicitly identified and approved.**

---

## Prerequisites

| Item | Details |
|------|---------|
| Environments to record | Label each run set as **Local** (e.g. `npm run dev`, test Supabase project) **and/or** **Production/staging HTTPS URL** (exact URL). |
| App sanity (recommended) | From repo root: `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run build`, `git diff --check` (record outputs). |
| Supabase (tested environment) | P0 baseline applied per team process (`supabase/migrations/0001_initial.sql` as reference in repo); Auth email/password enabled; Site URL/redirects appropriate to tested origin. **No config changes made during testing.** |
| Test accounts | **Minimum two**: **Account A** and **Account B** (different emails). Use test mailboxes if possible. Never record passwords in evidence. |
| Data safety | Only create/delete `P0-ACCEPT-*` (or clearly labeled) test data you created in this cycle. |
| Browser/device | Record browser/OS/device. Minimum: **desktop** + **mobile** (real device or responsive emulation) for deployment/responsiveness rows. |
| Time | Note date/time (timezone) for time-sensitive views (`Today`/`Upcoming`/`Overdue`). |

---

## Test-account requirements

| Requirement | Details |
|-------------|---------|
| Two accounts required | **Yes.** A and B for isolation/UI boundary checks listed below. |
| Single account sufficient | Many auth/route/project/task/subtask/I6 and persistence sanity checks can start with one account plus signed-out state, but **two-account tests are mandatory** where listed. |
| Production access | **T-DEPLOY-*** require a deployed **HTTPS** URL. Other UI tests may run locally against a test Supabase project **or** in production only if you accept test data there (prefer local/test project). Database/security deep checks requiring SQL/config are **out of scope** (see constraints). |

---

## Evidence-capture instructions (no secrets)

- Per test record: **Environment**, **date/time (TZ)**, **tester** (optional), **browser/OS/device**, **Account labels** (masked).
- Screenshots/video: blur/crop passwords, mask emails if required, **never** capture `.env`, keys, tokens, or service role material. Redact auth headers/cookies in any network exports.
- UI evidence: key states (errors, modals + confirmation text, sidebar “N open”, header “X open · Y completed in this view”, empty states).
- **Database/security:** no SQL exports of real data; no production DB inspection requiring SQL/config changes. If using Dashboard read-only is allowed by policy, describe observations in words only—**do not** paste secrets/connection strings. For production, DB-level RLS verification is **NOT VERIFIED** in this phase (see T-RLS-02).
- Store evidence securely; reference filenames/IDs in the matrix (do not paste secrets into the repo).

---

## Recommended execution order

1. T-AUTH-01–T-AUTH-05 (establish A/B as needed)
2. T-ROUTE-01, T-ROUTE-02
3. T-PROJ-01–T-PROJ-04
4. T-TASK-01–T-TASK-05, T-SUB-01–T-SUB-03
5. T-I6-01–T-I6-05a, T-I6-05b (split cases)
6. T-PERSIST-01
7. T-ISO-UI-01, T-RLS-02 (separated)
8. T-DEPLOY-01–T-DEPLOY-04

---

## Cleanup instructions (safe; never delete existing user data)

- Delete **only** records you created in this test cycle (use `P0-ACCEPT-*` naming). Record IDs privately if helpful.
- Prefer deleting test **tasks/subtasks** first, then **test projects** you created, using in-app flows and confirmations. If a project delete states tasks are removed, confirm behavior in UI then verify only your test data was affected.
- **Do not** delete unrelated data. If unsure, **do not delete** and note leftovers for the data owner.
- **No SQL cleanup on production. No RLS/policy changes.**

---

## Test matrix (P0 acceptance)

**All rows: Actual result = NOT RUN, Final status = NOT VERIFIED** until executed with evidence.

### A. Authentication (Warm Up A1–A7)

| Req ID | Test scenario | Preconditions | Exact test steps | Expected result | Actual result (initial) | Evidence required | Final status (initial) |
|--------|----------------|---------------|------------------|-----------------|-------------------------|-------------------|------------------------|
| T-AUTH-01 | Email signup (A1) | Clean browser/session; test email A available/eligible per environment. | 1. Open app root or go to `/signup`. 2. Submit signup (display name optional, valid email A, password ≥6 per UI). 3. Follow app/Supabase flow (confirmation may apply). | Account created flow as implemented: confirmation message if required; else redirect to `/dashboard`. No secrets in UI. | NOT RUN | Screenshot signup form (masked email), result message/screen, redirect if any. | NOT VERIFIED |
| T-AUTH-02 | Login (A2) | Account A eligible to sign in. | 1. Go to `/login`. 2. Correct email A + password. 3. Submit. | Authenticated; lands on `/dashboard` (or intended post-login) with session. | NOT RUN | Screenshot post-login dashboard (masked identity). | NOT VERIFIED |
| T-AUTH-03 | Logout (A2) | Logged in as A. | 1. Use Sign out. | Redirect to `/login` (or unauthenticated landing). Accessing `/dashboard` after logout requires login. | NOT RUN | Screenshots before/after sign-out and attempt to open `/dashboard` after logout. | NOT VERIFIED |
| T-AUTH-04 | Duplicate signup + incorrect credentials (A7) | A known/registered state as applicable. | 1. Attempt signup again with same email A (or known duplicate). 2. On `/login`, wrong password for A. 3. Note client-side format rules if observed. | Clear error messages surfaced (no stack traces/secrets). Duplicate/wrong creds handled per app/Supabase behavior. | NOT RUN | Screenshots of error alerts (redacted). | NOT VERIFIED |
| T-AUTH-05 | Validation & auth error clarity (A6) | Signed out. | 1. Submit invalid email/short password per UI. 2. Submit wrong credentials. | Clear validation/auth error messages. | NOT RUN | Screenshots of errors. | NOT VERIFIED |

### B. Session persistence & protected routes (A3–A5)

| Req ID | Test scenario | Preconditions | Exact test steps | Expected result | Actual result (initial) | Evidence required | Final status (initial) |
|--------|----------------|---------------|------------------|-----------------|-------------------------|-------------------|------------------------|
| T-ROUTE-01 | Session persistence across refresh (A3) | Logged in as A (desktop). | 1. Load `/dashboard`. 2. Normal/hard refresh. 3. Optionally close tab and reopen `/dashboard` in same browser profile (same session context). | Remains authenticated; dashboard loads without forced redirect to `/login` within normal session lifetime (record assumptions). | NOT RUN | Screenshots before/after refresh; notes on browser/session. | NOT VERIFIED |
| T-ROUTE-02 | **Strengthened:** protected routes + signed-out access after logout, reload, and browser-back (A4, A5) | Logged in as A initially. | 1. Confirm `/dashboard` accessible while logged in. 2. Sign out (T-AUTH-03 context). 3. Attempt to navigate directly to `/dashboard` (typed URL). 4. **Reload** the browser on the resulting unauthenticated page or on any page shown after logout flow as applicable; also test **browser Back** from post-logout state toward `/dashboard` if that path was visited. 5. Navigate to `/` (root) while signed out. | Direct access to `/dashboard` while signed out redirects to `/login` (or unauthenticated flow); list/project/task data is not shown to signed-out users. Root behavior matches app. After logout + reload/navigation attempts, protected content remains inaccessible. **Record separately:** any **cached/private content** observed (e.g. brief flash, stale UI) in notes/screenshots description—do not assume secure if caching occurs; flag as risk in notes. | NOT RUN | Screenshots/notes of URLs and redirects at each step; explicit note on cached/private content (or “none observed”). | NOT VERIFIED |

### C. Projects / Lists (L1–L4)

| Req ID | Test scenario | Preconditions | Exact test steps | Expected result | Actual result (initial) | Evidence required | Final status (initial) |
|--------|----------------|---------------|------------------|-----------------|-------------------------|-------------------|------------------------|
| T-PROJ-01 | Create a project/list (L1) | Logged in as A. | Use “+ New” (Projects), save with valid name (and optional fields). | Project appears for A; sidebar shows appropriate open count context (e.g. “0 open”) per implementation. | NOT RUN | Screenshot modal + sidebar. | NOT VERIFIED |
| T-PROJ-02 | Rename/update (L2) | Project **P1 (dedicated acceptance test project, labeled `P0-ACCEPT-*`)** owned by A. | Edit → change fields → save; refresh/navigate to confirm persistence. | Updates persist. | NOT RUN | Before/after screenshots. | NOT VERIFIED |
| T-PROJ-03 | **Clarified:** delete with confirmation, dedicated test project only | **Use only a dedicated acceptance-test project and acceptance-test tasks** (e.g. `P0-ACCEPT-*`). **Do not risk deleting existing records.** Project **P2 (test-only)** owned by A may contain test tasks. | 1. Trigger delete (✕). 2. Observe confirmation dialog text. 3. Cancel → no deletion. 4. Confirm delete. | Confirmation shown; cancel safe; confirm removes **only that test project** (and associated test tasks per UI copy) after refresh. No non-test data touched. | NOT RUN | Screenshots of dialog and post-delete state; note project/task labels were test-only. | NOT VERIFIED |
| T-PROJ-04 | Only authenticated user’s lists shown (L4) | A and B each have projects (including test-labeled ones). | As A note presence; sign out/in as B; view sidebar/list; refresh. | B sees only B’s projects/lists. | NOT RUN | Screenshots (masked) A vs B. | NOT VERIFIED |

### D. Tasks / Items (I1–I5) and subtasks

| Req ID | Test scenario | Preconditions | Exact test steps | Expected result | Actual result (initial) | Evidence required | Final status (initial) |
|--------|----------------|---------------|------------------|-----------------|-------------------------|-------------------|------------------------|
| T-TASK-01 | Add items/tasks (I1) | Logged in as A; at least one **test** project. | “+ New Task”, fill required fields, save. | Task appears in current view with correct project. | NOT RUN | Screenshot modal + list. | NOT VERIFIED |
| T-TASK-02 | Edit item text/fields (I2) | Test task T1 (A). | Edit title/description/priority/due/project as allowed → save; verify persistence. | Changes persist after refresh/navigation as applicable. | NOT RUN | Before/after. | NOT VERIFIED |
| T-TASK-03 | Mark done and reopen (I3) | Test task T2 open. | Toggle to completed; refresh/back as appropriate; toggle to open. | Status/visual behavior matches app; completed_at semantics implied by UI state consistency (note if uncertain). | NOT RUN | Screenshots completed vs open. | NOT VERIFIED |
| T-TASK-04 | Visually distinguish completed (I4) | Completed test task visible. | Inspect list. | Strikethrough/muted styling as implemented. | NOT RUN | Screenshot. | NOT VERIFIED |
| T-TASK-05 | Delete items/tasks (I5), test data only | Test task T3; confirmation if shown. | Cancel then confirm delete. | Cancel safe; confirm removes **test** task after refresh. | NOT RUN | Dialog + result screenshots. | NOT VERIFIED |
| T-SUB-01 | Add subtasks (test task) | Test task T4. | Add subtask(s). | Listed under task; persist after refresh. | NOT RUN | Screenshots. | NOT VERIFIED |
| T-SUB-02 | Toggle/delete subtasks | Subtask exists. | Toggle; delete (any confirmation if present). | Persists/deletes correctly. | NOT RUN | Screenshots. | NOT VERIFIED |
| T-SUB-03 | Subtask ownership boundary (behavioral) | A and B have tasks. | As B, confirm cannot see/manage A’s subtasks via B’s UI. | No access to A’s subtasks through B session/UI. | NOT RUN | Screenshots/notes (masked). | NOT VERIFIED |

### E. I6 — Open/completed counts

**Definition (record in notes):** Open = `status !== 'completed'` (`open`, `in_progress` count as open). Completed = `status === 'completed'`. **Sidebar “N open”** = open tasks in that project for the signed-in user (project-global in UI context as implemented). **Header “X open · Y completed in this view”** = counts for the **currently loaded filtered task list** (`initialTasks`) after server load for current URL params/filters. After mutations the app typically requires refresh/navigation (`router.refresh()` patterns in code); tests must capture **immediate post-mutation UI state shown** and **after required refresh/navigation** where applicable.

| Req ID | Test scenario | Preconditions | Exact test steps | Expected result | Actual result (initial) | Evidence required | Final status (initial) |
|--------|----------------|---------------|------------------|-----------------|-------------------------|-------------------|------------------------|
| T-I6-01 | Header counts match rendered list (baseline) | Logged in as A; known mix in current view (test data). | Note header counts; manually count visible non-completed vs completed in list. | Header equals visible list for that view. | NOT RUN | Screenshot header + list (annotated notes ok, no PII). | NOT VERIFIED |
| T-I6-02 | Sidebar “N open” per project (accuracy, owner-scoped) | A has test projects with known mixes; B has own data. | Compute expected open per project (status!=completed). Verify A’s sidebar. Verify B sees only B’s numbers (no A leakage). | Sidebar shows correct “N open” per project for signed-in user. | NOT RUN | Screenshots A/B (masked) + notes mapping test data. | NOT VERIFIED |
| T-I6-03 | **Updated:** counts after mutations — immediate and after required refresh/navigation | Dedicated test project; record before state. | For each step below, capture (a) **immediately after the mutation action completes in UI** what is shown (if changed optimistically) and (b) **after the application’s required refresh/navigation** (e.g. after `router.refresh()` behavior / page refresh as the app expects). Steps: 1. Create an **open** test task in P → record (a),(b). 2. Complete it → record (a),(b); verify project sidebar “open” decrements appropriately in project-global context and header reflects current loaded view after (b). 3. Reopen → record (a),(b). 4. Edit task to move to different **test** project → record (a),(b); verify old/new project sidebar open counts as appropriate after (b). 5. Delete a **test** task → record (a),(b). | After required refresh/navigation, counts match server-backed state for user/view context. Any immediate UI differences vs after refresh must be noted (stale/optimistic) but **final acceptance** for “accurate counts” is **after required refresh/navigation** per app flow. | NOT RUN | Stepwise notes/screenshots labeled “immediate” vs “after refresh/nav” per step. | NOT VERIFIED |
| T-I6-04 | Counts under filter changes (view/search/priority/project filter) | Test tasks across statuses/priorities/projects; note time for Today/Upcoming/Overdue. | Change project filter, priority, search, view tabs. Observe header “X open · Y completed in this view”. Note sidebar remains “N open” per project (global) as implemented. | Header matches loaded filtered list from server after navigation/refresh cycle per app; sidebar semantics as implemented (document any confusion). | NOT RUN | Screenshots per filter state. | NOT VERIFIED |
| T-I6-05a | **Split:** empty project (zero everywhere relevant) | A has (or creates then empties logically via deletion of test tasks) a **test** project with **no tasks**. | View that project context / sidebar state for it. | Sidebar shows **“0 open”** (or equivalent zero open indicator) for that project; in views/lists scoped such that this project contributes no tasks, header shows **“0 open · 0 completed in this view”** with appropriate empty-state UI where shown. | NOT RUN | Screenshots. | NOT VERIFIED |
| T-I6-05b | **Split:** empty filtered result in a **non-empty** project | A has a **test** project with **≥1 task total** (some open and/or completed). Apply filters/search/view that yield **no tasks in the current loaded list** for that context (while project still has tasks overall). | Apply filter(s) producing empty result; inspect header and sidebar. | **Header:** “0 open · 0 completed in this view” (empty-state UI as applicable). **Sidebar:** retains the project’s **actual global open count** (does **not** become 0 because of the filter). | NOT RUN | Screenshots showing filter applied, header, and sidebar numbers. | NOT VERIFIED |

### F. Persistence, isolation, security (separated)

| Req ID | Test scenario | Preconditions | Exact test steps | Expected result | Actual result (initial) | Evidence required | Final status (initial) |
|--------|----------------|---------------|------------------|-----------------|-------------------------|-------------------|------------------------|
| T-PERSIST-01 | Cross-device persistence (D2) | Same Account A, two devices/browsers or controlled re-login, same backend env. | Create/modify **test** data on Device 1; sign in/check on Device 2; verify consistency. | Same data visible after sync/login per normal behavior. | NOT RUN | Notes + screenshots (masked). | NOT VERIFIED |
| T-ISO-UI-01 | **Browser/UI ownership-isolation observation (separated from DB RLS)** | Accounts A and B with labeled test data (`P0-ACCEPT-A-*`, `P0-ACCEPT-B-*`). | 1. As A create/verify A-only test data. Sign out. 2. As B verify cannot see A’s projects/tasks in lists/search/filters. 3. Note any exposed IDs in normal URLs (observation only; do not craft attacks beyond normal UI). 4. Sign back as A; confirm A data intact. | B sees none of A’s data in UI; A retains data. This is **UI/behavior observation only**, not a proof of database RLS policies. | NOT RUN | Screenshots/notes (masked). | NOT VERIFIED |
| T-RLS-02 | **Database-level RLS verification — explicitly NOT VERIFIED / outside this execution phase (separated)** | N/A for execution. | **Do not** execute production SQL. **Do not** change Supabase config. If a tester is authorized to review policies/migrations in a **non-production** context separately, that is outside this matrix run—document separately. For this matrix and for production project `rswcflbnybsfshtvdjzo`: record that **database-level RLS verification was not performed** in this phase (no SQL, no config changes). Optionally note references to repo migrations/docs reviewed offline, without claiming live DB verification. | **Expected state of this row after this phase:** remains **NOT VERIFIED**. No claim of live RLS proof. | NOT RUN | Written note: “No production SQL/config changes; DB-level RLS not verified in this execution phase.” | NOT VERIFIED |

### G. Deployment & usability (E1–E3, E5 observational)

| Req ID | Test scenario | Preconditions | Exact test steps | Expected result | Actual result (initial) | Evidence required | Final status (initial) |
|--------|----------------|---------------|------------------|-----------------|-------------------------|-------------------|------------------------|
| T-DEPLOY-01 | Public HTTPS (E1) | Deployed HTTPS URL (approved). | Open URL; verify HTTPS/padlock and core load (no obvious mixed-content blocking core app). | Served over HTTPS; core app loads. | NOT RUN | Screenshot address bar (redacted as needed) + loaded app. | NOT VERIFIED |
| T-DEPLOY-02 | Desktop usability (E2) | HTTPS URL, desktop. | Walk through login, project CRUD (+cancel/confirm), task CRUD, toggle, subtasks, filters/search, I6 spot checks. | Usable; no critical layout breakage. | NOT RUN | Notes + key screenshots. | NOT VERIFIED |
| T-DEPLOY-03 | Mobile responsiveness (E2) | HTTPS URL, mobile/emulation. | Critical flows: auth entry, dashboard nav/tabs/sidebar behavior, modals usable, open counts visible. | Usable on mobile; no blocking overlap/traps for core tasks. | NOT RUN | Screenshots/emulation notes. | NOT VERIFIED |
| T-DEPLOY-04 | Production env/config sanity (E5, observational) | Access may not exist. | If access: confirm required public env vars present conceptually (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`) **without exposing values**; confirm Site URL/redirect alignment with deployed origin (per README). If no access: **NOT VERIFIED**. | Config appears appropriate; **no secrets** in evidence/report. | NOT RUN | Notes only (no secret values). | NOT VERIFIED |

---

## Recommended first execution step (after approvals)

**Do not start until:** (a) the **target application URL** is explicitly identified and approved, and (b) the **Supabase environment** under test is explicitly identified and approved (and you have confirmed you will not perform forbidden DB/config changes).

Then execute **T-AUTH-01** (and prepare Account A/B) in that approved environment, recording evidence per matrix row. If testing production HTTPS flows immediately, begin with **T-DEPLOY-01** only after URL approval—but still follow the same “no secrets, no forbidden changes” rules.

---

## Final note

This matrix is **documentation only** in this repository context. Live testing has **not** been performed as part of creating this file. Any future “PASS” must be backed by stored evidence linked/dated in your test records.