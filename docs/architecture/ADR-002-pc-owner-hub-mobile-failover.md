# ADR-002: PC Owner Hub with automatic Owner-mobile takeover

- Status: ACCEPTED PRODUCT DECISION; implementation and production use are NOT enabled.
- Date: 2026-12-10
- Delivery branch: `phase-57-pc-owner-hub-mobile-failover`
- Supersedes the separate standby-server topology in ADR-001 wherever the two conflict.

## 1. Final product decision

The salon PC is the preferred primary hub. Owner iPhone and Android devices are approved, continuously synchronized backup replicas and eligible automatic takeover nodes. Employee devices connect to one stable salon endpoint and must not need to know which Owner device currently hosts the hub.

This is a single-salon Owner-controlled system, not a fleet of independent servers:
- PC Owner: preferred primary hub and canonical active writer while healthy.
- Owner iPhone/Android: encrypted replicas, health monitors and eligible takeover nodes.
- Employee App: authenticated client; reads/writes only through the current hub endpoint and only within approved employee permissions.
- Stable service address: a domain/hostname remains the same while routing changes between PC and an eligible Owner mobile hub. A LAN IP is not a permanent address.

## 2. Automatic failover and recovery

1. Every eligible Owner hub has a unique device identity and an Owner-approved certificate/key. Only one hub may hold a renewable writer lease.
2. The PC renews its lease while healthy. Mobile replicas monitor health and retain acknowledged replicated changes.
3. A mobile node does not take over merely because one health probe fails. It requires lease expiry plus an authoritative fencing/epoch transition so the old PC cannot continue accepting writes.
4. The eligible mobile node with the highest complete acknowledged replication position wins a controlled election. The service endpoint is switched to that node.
5. Employee clients keep the same stable URL, retry safely, and display a clear switching/degraded/offline state. Requests carry idempotency keys.
6. When PC returns, it rejoins as a replica, downloads and verifies the authoritative journal, reconciles local changes, and only then may acquire a newer lease and become primary again.
7. If exclusive writer ownership cannot be proven, writes fail closed and client outboxes remain queued. Never allow split-brain writes.

A browser/PWA on iOS or Android is not guaranteed to execute continuously in the background. Automatic takeover therefore requires a supported always-on mobile host/OS execution path (or a separate always-on relay/control plane) and must be proven on actual target devices. A normal sleeping Safari tab alone is not a valid always-on server.

## 3. Data and the 10-day protection window

- Replicate encrypted, versioned business-data changes from PC to approved Owner mobile devices.
- Replication acknowledgements include salon ID, device ID, sequence/epoch, operation ID, schema version, checksum and durable commit position.
- Owner mobile devices retain at least the latest 10 days of complete acknowledged recovery data, plus any newer unacknowledged/local changes needed for reconciliation. Retention is not permission to delete the only copy of a record.
- The 10-day threshold is a recovery/backup policy, not a 10-day failover delay. Failover begins after PC loss is safely detected and fenced.
- A returning PC never overwrites the newer authoritative mobile journal with its stale database.
- Financial and inventory operations require idempotency and transaction/invariant checks. Ordinary concurrent edits use revision checks and explicit conflict resolution; no blind last-write-wins.
- Device storage quotas and OS eviction are real constraints. Warn Owner about backup freshness, available origin quota and failed writes; never silently delete unsynchronized business data.

## 4. Employee work sessions

Owner can open and close a salon server work session. The hub publishes session state and timestamps.
- Open: approved employees can use their granted features.
- Closed: Employee App shows the exact notice: “Máy chủ đã kết thúc phiên làm việc. Hẹn gặp các bạn vào ngày mai!” Employee business writes are blocked; the app does not sign the employee out.
- A mobile takeover preserves the current work-session state; failover must not accidentally close the salon session.
- Owner may explicitly reopen the session from an approved Owner device.
- Session close does not delete data and does not erase employee statistics.

## 5. Employee performance history independent of live hub

Add an Employee “Thành quả công việc” area with locally retained, server-acknowledged snapshots and a durable employee-scoped history:
- Rolling last 30 days.
- Monthly history.
- Calendar quarters Q1–Q4 and annual view, using Asia/Ho_Chi_Minh boundaries.
- Count only completed/verified service or work records attributed to the authenticated employee. Do not infer performance from login count or appointment assignment alone.
- Deduplicate by stable work/service event ID; show data freshness and pending/unverified records separately.
- Employee sees only their own permitted statistics; Owner can see salon-wide reports under Owner authorization.
- Statistics remain readable when the hub session is closed, while new records are unavailable until the server resumes.

## 6. Authentication, privacy and routing

- Firebase Authentication remains the user identity provider. Server must verify Firebase ID tokens using a trusted verifier; never trust a UID, role, salon ID or employee ID supplied by the browser.
- Every business API resolves active salon membership, employee approval, role and record scope on the server for every request.
- Owner device registration/approval and hub election are Owner-only operations.
- All network traffic uses HTTPS/WSS. Secrets and signing keys stay server-side, never in Vite `VITE_*` variables.
- Stable domain routing is provided by a managed edge/tunnel/reverse-proxy layer that can health-check and switch between the PC and the active mobile hub. Direct LAN IPs and dynamic residential IPs are not permanent URLs.
- Cloudflare Pages hosts the two frontend apps only; Pages URLs do not themselves provide the salon's durable business database or mobile takeover runtime.

## 7. Existing application compatibility

This is additive. Preserve Owner routes, UI, ENA, Firebase login/membership, existing Dexie repositories, IndexedDB schema and migrations, encrypted export/import, and current employee no-PIN Google sign-in. Do not remove or rewrite existing Owner features. No production Firestore Rules, Firebase data, secrets, or hosting routes are changed by this ADR.

The existing Termux relay remains a test-message relay until a separately authenticated, durable, encrypted hub runtime is implemented and tested. It must not be described as production business-data sync.

## 8. Delivery gates

Implementation must be incremental and isolated:
A. Contract and test baseline for lease epochs, fencing, replication journal, session state, stable endpoint and employee statistics.
B. Durable PC hub runtime with Firebase token verification, role enforcement, encrypted journal, idempotency and audit log.
C. Owner mobile replica client, encrypted backup retention, health monitoring and takeover election.
D. Stable endpoint routing and mobile runtime capability proof on supported iPhone/Android versions.
E. Employee server client, membership approval, work-session notice, data APIs and employee-scoped statistics.
F. PC recovery/reconciliation and adversarial failover tests.
G. Staging pilot with synthetic data, restore drill, measured RPO/RTO, security review and rollback plan.
H. Only then publish fixed Owner/Employee Pages URLs and configure the stable salon service hostname.

No production cutover until tests prove: single writer under network partition; old-writer fencing; no duplicate invoices/payments/stock movements on retry; no cross-salon access; mobile replica restore; PC rejoin without data loss; closed-session enforcement; employee statistics privacy; and real device background/takeover behavior.

## 9. Explicit non-promises

Do not promise uninterrupted automatic failover from a sleeping mobile browser. Do not promise zero data loss until replication acknowledgements, storage durability and recovery drills prove it. Do not call the system production-ready while employee business APIs, join approval, server authentication, persistent storage, stable routing or failover tests are missing.
