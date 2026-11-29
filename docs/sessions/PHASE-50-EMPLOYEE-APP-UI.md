# Phase 50 — Employee app UI foundation

Date: 2026-11-29

- Branch: `phase-50-employee-app-ui-and-shared-workflow`.
- Base: `phase-49-fix-owner-ena-membership-compat` (Phase 49 remains a prerequisite; no merge/deploy).
- User confirmed employee app should be developed on a new branch in the existing repository first; split Owner and Employee apps only after shared data/security/sync contracts are stable.
- Added Owner-authenticated route `/employee-preview` and a separate staff workspace shell inspired by the user's purple salon analytics reference.
- The staff shell has exactly two main navigation items: `Khách hàng & Công việc` and `Thống kê`; mobile uses bottom navigation.
- UI includes salon customer search, service/product catalog selection, quantity editing, draft calculation, tax preview based on the active salon tax policy, and draft invoice print preview.
- Personal analytics are filtered by selected employee ID using invoice-line employee attribution. No salon-wide revenue panel is shown in the staff view.
- Safety boundary: this is a read-only Owner-authenticated preview, not employee login. Add-customer write, invoice issuance, stock deduction, employee membership/approval, and sync are intentionally not enabled. No mock salon records are added.
- Follow-up: implement Google employee registration + join request + Owner approval; employee UID membership/permissions; write workflow and invoice snapshots; cost/material handling; sync outbox/ACK/idempotency; runtime acceptance; split apps later.
- CI and device acceptance pending. Do not merge/deploy until reviewed and tested.
