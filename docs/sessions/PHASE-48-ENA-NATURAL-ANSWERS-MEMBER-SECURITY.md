# Phase 48 – ENA natural answers and membership security

Date: 2026-11-29
Branch: `phase-48-ena-natural-answers-member-security`
Base: `phase-47-local-first-device-sync-hub`

## Changes
- Added `src/app/assistant-runtime.ts`: explicit local handling for storage questions, local salon record-count check, device-clock date/time, and access/membership questions.
- Assistant runtime intent is evaluated before the generic assistant/guide/Gemini route, preventing “How do you store data?” from being answered with an unrelated inventory topic.
- Added a data-storage topic to `src/app/guide-content.ts`.
- Added `verifyEnaOwnerMembership`: each ENA request must read membership from Firestore server and match UID, salonId, owner role, active status. A failed server check blocks ENA.
- Added tests for runtime question classification and exact Owner membership scope.
- Updated security and AI permission documentation and CI branch filters.

## Accurate boundaries
- Local record-count result only reports indexed salon-scoped records currently readable in this browser's IndexedDB. It does not validate every record, prove a backup exists, or prove cross-device sync.
- Storage estimate is browser-origin quota, not full physical free space.
- Date/time is derived from the device/browser clock and formatted for Vietnam; it is not an independent network time source.
- Server-backed trusted-device approval/revocation is not yet complete. The same Owner Google account on a new device can still pass membership authorization. Do not claim all unapproved devices are blocked.
- Local decrypted data on a previously authorized offline device cannot be remotely erased or revoked.

## Validation
- CI and complete code review pending.
- No merge or deployment.
