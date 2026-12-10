# ADR-001: Owner Multi-Device + Dual Server

- Status: ACCEPTED FOR DESIGN; implementation not yet enabled
- Date: 2026-12-09
- Base: `phase-54-employee-pin-lock`
- Delivery branch: `phase-55-owner-multidevice-dual-server-architecture`

## 1. Decision

Adopt an Owner Multi-Device architecture with an independently running, active-passive server pair.

- Every authenticated Owner device (desktop, laptop, iPhone, Android, tablet) is an equal management client for the same salon.
- Owner devices do not become independent authoritative servers and do not elect an arbitrary phone as the database leader.
- The primary server is the normal write endpoint.
- The standby server is continuously available, receives database replication, monitors primary health, and may be promoted only through a controlled failover procedure.
- Employee devices connect to the service endpoint and are authorized by server-side salon membership and role checks.
- Existing local-first device storage remains available as an offline cache and durable outbox until an explicit server acknowledgement is received.

## 2. Data authority and consistency

1. The server-side primary database is the canonical shared record once a mutation is accepted.
2. A mutation is acknowledged as synchronized only after it is durably committed according to the selected database replication/acknowledgement policy.
3. Each client mutation carries a stable operation ID, salon ID, actor UID, device ID, entity ID, base revision, schema version, and creation timestamp.
4. The API enforces idempotency on operation ID to prevent duplicate invoices, payments, refunds, and stock movements after retries.
5. Business-critical operations (invoice issue, payment, refund, cash-session close, inventory movement) use database transactions and invariant checks. They must not use last-write-wins.
6. Concurrent edits to ordinary records use revision checks and explicit conflict records/resolution. No silent overwrite.
7. Local pending writes remain visibly pending until the server confirms them. A client must never display an unacknowledged offline write as globally synchronized.

## 3. Failover model

Use active-passive database leadership, not two independent writable databases.

- Primary serves normal writes.
- Standby continuously replicates from primary.
- A health monitor detects primary unavailability.
- Promotion requires a fencing/lease mechanism that prevents the former primary from accepting writes after promotion.
- The service endpoint routes clients to the active writer.
- On recovery, the old primary rejoins as a replica and is reconciled before it can accept writes.
- If the system cannot prove that only one writer is active, it must fail closed for writes and preserve client outboxes rather than risk split-brain data corruption.

Failover must publish a clear service state: healthy, degraded, switching, or offline. It must not silently claim zero data loss until the replication acknowledgement policy and measured recovery objectives are defined and tested.

## 4. Compatibility boundary: preserve the existing apps

This ADR is an additive target architecture. It does not authorize a rewrite or destructive migration.

- Keep Owner App routes, components, visual design, ENA behavior, Firebase Google sign-in, Owner membership checks, Dexie repositories, existing IndexedDB schema and migrations.
- Keep Employee App as a separate application and preserve Google sign-in, local settings, and existing connection diagnostics; do not require an app-level PIN.
- Keep existing Firebase Authentication and current Firestore security boundaries. Firebase remains identity/membership infrastructure unless a separately reviewed decision changes that.
- Do not put service-account credentials, database passwords, signing keys, or server secrets in Vite `VITE_*` variables.
- Do not change current production hosting, environment variables, Firebase Rules, database contents, or deployment routing as part of the design-only phase.
- The existing Termux relay remains a temporary pairing/test-message relay. It is not the production business-data server and must not be relabelled as one.

## 5. Incremental implementation plan

### Phase 55A — Read-only baseline and contracts
- Record current branch, existing routes, auth/membership gates, Dexie schema versions, repositories, audit records, backup/restore, employee authentication and no-PIN post-login behavior.
- Add regression tests before touching shared business logic.
- Define API contracts and operation envelope without changing runtime behavior.

### Phase 55B — Isolated server skeleton
- Add a new server workspace/package in a separate directory.
- Add health/readiness endpoints and configuration validation only.
- No connection to production data and no employee/owner routing changes.
- Add unit tests and CI checks for the new workspace.

### Phase 55C — Shadow sync adapter
- Add an opt-in adapter that reads existing local change logs and sends test-only records to a disposable development database.
- Keep current Dexie repositories as the UI source of truth.
- Do not mark records globally synchronized until durable server acknowledgement.
- Test idempotency, retry, tenant isolation, audit actor identity, and conflict behavior.

### Phase 55D — Dual-server staging
- Deploy isolated primary and standby environments with database replication, fencing, backups, observability, and restore drills.
- Run failover tests with synthetic data only.
- Measure recovery point objective (RPO) and recovery time objective (RTO); do not promise zero data loss without evidence.

### Phase 55E — Controlled pilot
- Enable server-backed sync only for an explicitly selected test salon/device cohort.
- Keep a feature flag and documented rollback path.
- Verify owner multi-device and employee workflows, including invoices, payments, refunds, inventory, offline queue replay, and duplicate prevention.
- Expand only after acceptance and regression evidence.

## 6. Mandatory safety gates

No production cutover unless all gates pass:

- Owner Google sign-in and owner-only access regression tests pass.
- Employee Google sign-in, direct post-login flow without an app PIN, membership approval, and role restrictions pass.
- Existing customer, appointment, service, employee, inventory, POS, payment, refund, cash-session, report, and ENA tests pass.
- Dexie migrations preserve existing user data; backup export/restore is verified on real Android and desktop browsers.
- Multi-tenant isolation is verified at API and database levels.
- Duplicate retry tests prove one invoice/payment/stock movement per operation ID.
- Concurrent edit tests prove no silent loss of updates.
- Primary loss, standby promotion, old-primary fencing, recovery/rejoin, and backup restore drills pass.
- Typecheck, lint, unit/integration tests, production build, and device smoke tests pass.
- A rollback procedure is rehearsed before any production routing change.

## 7. Open decisions before production

The following must be measured or explicitly selected; they are not assumed:

- Hosting provider, region, operating budget, and server ownership.
- PostgreSQL deployment and replication topology.
- Replication acknowledgement policy and resulting RPO/RTO.
- Authentication method between Firebase ID tokens and the server; server must verify tokens and resolve active salon membership/role on every protected operation.
- Encryption at rest, transport TLS, key rotation, secret storage, and backup retention.
- Employee join-request and owner-approval workflow; Google authentication alone does not grant salon access.
- Data retention, audit retention, monitoring, incident response, and disaster recovery ownership.

## 8. Current verified baseline (from phase-54 files)

- Root app scripts include typecheck, lint, Vitest, build, and Termux server tests.
- Root dependencies include React, Vite, Firebase, Dexie, and Vitest.
- Root Firebase module initializes Firebase Auth and Firestore; App Check is configured when the public reCAPTCHA Enterprise site key is present.
- Firestore Rules allow narrowly scoped owner membership/salon bootstrap and deny all other reads/writes by default.
- Employee App is a separate Vite app. Its phase-54 documentation states it has Google authentication, per-device six-digit PIN protection, local server URL/salon-code draft persistence, and no business-data forms, IndexedDB database, or salon-data synchronization yet.
- The Termux server exposes health-check, ephemeral owner-employee pairing, and test-message relay only. Its health response explicitly says salon business-data sync is not enabled.
- The root README describes business data as local-first in IndexedDB and states multi-device synchronization is not yet implemented.

This baseline is based on repository files inspected on the phase-54 branch. It is not a claim that the app has passed a fresh runtime/device acceptance test in this session.

## 9. Change policy for this ADR

Any implementation must be made on a feature branch, in small reviewable commits, with tests. Do not merge into `main`, do not alter production configuration, and do not remove existing features as part of this ADR.
