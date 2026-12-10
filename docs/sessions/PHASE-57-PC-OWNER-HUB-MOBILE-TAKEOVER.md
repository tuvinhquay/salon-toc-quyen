# Phase 57 — PC Owner Hub and automatic mobile takeover

Status: Architecture confirmed; implementation work in progress. No production cutover.

## Confirmed behavior

- PC is the preferred primary hub.
- Approved Owner iPhone and Android devices receive encrypted, versioned replicas and can automatically take over after the PC is detected offline and safely fenced.
- Employee clients use one stable service URL, independent of which Owner device currently hosts the hub.
- The ten-day window is a minimum recovery-retention policy, not a delay before failover.
- PC recovery starts as replica/reconciliation; it cannot resume writes until it safely acquires a newer writer epoch.
- Owner controls salon work-session open/close. Employees see the closed-session notice; they are not signed out.
- Employee performance history (30 days, months, quarters, year) is retained independently from the live session and scoped to the signed-in employee.

## Baseline facts discovered in the repository

- Owner business data is currently in Dexie/IndexedDB on each device.
- Device/change-log/cursor/conflict stores and encrypted backup helpers exist, but repository writes are not atomically mirrored to a working cross-device outbox/transport.
- The Owner device page explicitly says P2P/WebRTC transport is not enabled.
- Employee App currently has Google sign-in and a salon-code placeholder; it has no approved membership flow, business-data API, employee history store, or actual salon sync.
- The current Termux service is a RAM-only pairing/test-message relay on port 8787. It is not a durable business-data server.
- Existing Firestore Rules are intentionally restrictive. They must not be broadened as a shortcut.
- Existing Owner routes, ENA, local database, business features and data migrations must remain compatible.

## Work sequence

### 57A — Safe protocol foundation
- Define hub identity, writer epoch, lease renewal, fencing, election eligibility, replication cursor, idempotency envelope and session-state contracts.
- Add deterministic unit tests for stale lease rejection, stale writer fencing, duplicate operation IDs, recovery/rejoin ordering and fail-closed behavior.
- Keep current production behavior unchanged.

### 57B — Durable PC hub
- Implement a persistent server runtime on the PC with authenticated Firebase ID-token verification, Owner/employee membership enforcement, audit records, encrypted journal, idempotent writes and durable health/session state.
- Do not use browser-supplied role/salon/employee identity as authorization.
- Keep server secrets outside frontend builds.

### 57C — Owner mobile replica and takeover
- Build Owner mobile replica and encrypted recovery snapshots.
- Add lease monitoring, safe election, fencing and stable endpoint routing.
- Validate mobile background execution on real supported iPhone and Android devices. A sleeping PWA cannot be assumed to stay alive.

### 57D — Employee access and work sessions
- Implement salon invitation/join request and Owner approval.
- Route employee data requests to the active hub with Firebase token verification and role/record-level checks.
- Add session open/close state and exact closed-session notice.
- Preserve Employee no-PIN flow.

### 57E — Employee achievement history
- Build employee-attributed completed-work events and idempotent aggregates.
- Retain 30-day, monthly, quarterly and annual history.
- Keep acknowledged snapshots readable while the hub is offline/closed.
- Enforce employee-only personal scope and Owner-wide scope.

### 57F — Staging and release
- Test failover under PC power loss, Wi-Fi loss, internet loss, mobile sleep, simultaneous Owner devices, delayed replication, duplicate retries and PC recovery.
- Test tenant isolation, permissions, financial/inventory invariants, encrypted backup restore and data quota warnings.
- Measure RPO/RTO. Do not claim zero data loss without measured evidence.
- Only after all gates pass, configure stable salon service routing and publish the two frontend Pages URLs.

## Current changes in this branch

- Added ADR-002 recording the final PC-primary/mobile-takeover decision.
- Added CI branch coverage for Phase 57 root and Employee workflows.
- No Owner business code, Dexie schema, Firebase Rules, production environment, Cloudflare project or live salon data changed.


## Cập nhật triển khai bổ sung — 2026-12-10

### Đã thêm mã nguồn nền và kiểm thử
- `src/sync/writer-lease.ts`: primitive cấp/gia hạn lease, tăng epoch và fencing stale writer.
- `tests/writer-lease.test.ts`: test giữ quyền, chặn takeover sớm, epoch tăng sau hết hạn và stale-writer rejection.
- `termux-server/file-writer-lease-store.mjs`: lưu lease bền vững qua restart và serialize CAS trong một tiến trình Node.
- `termux-server/durable-change-journal.mjs`: nhật ký ciphertext-only, idempotency, sequence cursor, ack và pruning có xác nhận tất cả peer.
- Tests Node cho file lease store và durable journal.
- `docs/sessions/PHASE-57-MOBILE-ONLY-TEST-PLAN.md`: phân định kiểm thử điện thoại có thể chứng minh và phần cần PC thật.

### Giới hạn bắt buộc
Hai adapter file trên chỉ dành cho một tiến trình Node. Chúng không phải distributed consensus và không tự bảo đảm chống split-brain giữa PC và điện thoại. Không được bật làm endpoint nghiệp vụ production trước khi có coordinator nhất quán dùng chung, server-side Firebase token + membership verification, và kiểm thử đa thiết bị.

### Kiểm tra CI
Các lượt CI cho các commit gần nhất đang được GitHub Actions xử lý. Chỉ ghi nhận đạt sau khi workflow ở HEAD mới nhất kết thúc thành công.
