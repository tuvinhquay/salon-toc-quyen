# Phase 50 — Employee workspace UI and shared workflow foundation

## Goal
Build the employee experience inside the existing salon repository first, then split the Owner and Employee frontends into two separately deployable apps after the shared data/auth/sync contracts are stable. Do not create a second repository yet.

## Visual direction
- Reference: user-provided salon analytics dashboard image.
- Dark plum sidebar, lavender/purple glass cards, magenta-violet chart accents, champagne-gold highlights.
- Desktop: persistent left sidebar with exactly two primary items: Khách hàng & Công việc; Thống kê.
- Mobile: bottom navigation with the same two items.
- Search near the top for customer name/phone, service and product.
- High-contrast text; glass effects are decorative and must not reduce readability.

## Current branch implementation
- Add `/employee-preview` as an Owner-authenticated design preview.
- Read current salon customers, active services/products, employees, invoices and active tax policies through existing salon-scoped repositories.
- Customer search and selection, service/product selection, quantity editing and draft price/tax calculation are interactive.
- Draft invoice print preview uses salon invoice profile and current tax policy when present.
- Personal statistics are filtered by selected employee and invoice-line employee attribution; the UI does not show the salon-wide sales report.
- The preview is explicitly read-only: it does not create customer records, issue invoices, deduct stock, or claim sync success.

## Security and data decisions
- Employee directory records are not authentication credentials and do not grant access.
- Employee Google sign-in, server-side membership/approval, employee-to-UID binding, scoped permissions and revocation are not implemented by this UI scaffold.
- Do not expose salon-wide totals, other employees' personal stats, payroll or owner-only settings to an employee role.
- Staff writes must eventually use an employee ActorContext and validated repositories, with tenant checks, audit provenance, idempotent outbox records and server-confirmed sync ACK.
- Current local-first sync transport is incomplete. Do not claim staff-created customers/invoices automatically appear on the Owner's other devices until transport and ACK are implemented and tested.

## Next implementation steps
1. Employee Google registration/sign-in and pending salon join request.
2. Owner notification and approval/deny flow; server-enforced salon membership and role.
3. Employee ActorContext and permission matrix (customer read/create; service/product read; employee-scoped invoice/work records; no salon-wide finance or member data).
4. Employee customer creation and service/product work ticket writes using existing Dexie repositories plus audited outbox.
5. Tax snapshots, service-material cost snapshots, stock consumption, invoice issuance and print receipt; do not double-charge materials included in service prices.
6. Encrypted sync relay/ACK/idempotency and conflict-safe delivery to Owner app.
7. Runtime tests on Android/Termux and desktop; only then split frontends into separate app entry points/packages.

## Acceptance for this scaffold
- Existing Owner authentication and routes remain unchanged.
- Preview is reachable at `/employee-preview` and is visibly marked as preview/read-only.
- Only two primary navigation items appear in the employee shell.
- Search, selecting salon customers/services/products, draft totals, tax preview and employee-filtered chart work from actual local salon records.
- Typecheck, lint, tests and production build must pass CI before the PR can be accepted.
