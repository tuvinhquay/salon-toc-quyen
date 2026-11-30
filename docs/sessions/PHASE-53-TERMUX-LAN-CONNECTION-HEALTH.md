# Phase 53 — Termux LAN connection health foundation

Date: 2026-11-30
Branch: `phase-53-termux-lan-connection-health`
Base: Phase 52 Employee App Google sign-in
Status: Draft; awaiting local Termux and two-phone acceptance.

## Audit findings

- Employee App currently authenticates Google through Firebase Authentication only.
- The salon code form is a UI placeholder; it does not send a join request.
- Owner business records are local-first in IndexedDB and are not currently relayed.
- Existing Firestore Rules only allow the Owner's own membership read and Owner salon creation/read; other collection access is denied.
- Existing encrypted sync packet helpers are crypto/protocol primitives, not an implemented transport or outbox.

## Implemented in Phase 53

- Added a dependency-free Node HTTP server for Termux on port 8787, bound to 0.0.0.0.
- Added non-sensitive `GET /health` and `GET /api/health` endpoints.
- Added short-lived Owner-created pairing code, one-time Employee join, bearer-token test-message relay, and two-way Owner ACK.
- Added separate Owner and Employee connection panels that save each device's LAN server URL locally and verify service identity/protocol.
- Added responsive glass-style connection panel presentation.
- Added Node tests for health response and non-existent data relay route.
- Added npm scripts and CI branch coverage.

## Explicitly not implemented

- No join request persistence or Owner approval.
- No employee membership creation.
- No business data API, upload/download, ACK/cursor or salon synchronization. The only relay is a short-lived test-message channel.
- No Firestore Rules expansion.
- No claim that salon data is shared across devices.

The health endpoint intentionally exposes no salon data. The pairing relay only accepts bounded test messages and keeps them in RAM for the temporary session. Do not send salon/customer data or port-forward this server to the public internet.

## Next

Phase 54 should implement secure Owner-issued salon invitation and employee join request with Firestore Rules enforcing UID, salonId, role and status; Owner approval must create the employee membership atomically. Phase 55+ can then design device approval and encrypted relay, after the membership flow is tested.
