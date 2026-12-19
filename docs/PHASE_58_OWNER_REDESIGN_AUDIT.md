# Phase 58 – Owner App redesign audit

Date: 2026-12-16  
Base: `phase-53-termux-lan-connection-health`  
Scope: Owner App only. Employee App source remains untouched and paused.

## Existing foundations to preserve

- React 19 + TypeScript + Vite PWA.
- Firebase Authentication and Owner membership verification.
- Dexie / IndexedDB database `salon-toc-quyen`, currently schema version 9.
- Salon-scoped entities and repositories with ActorContext validation and audit events.
- Existing customers, appointments, service catalog, workflow events, employees, shifts, commissions, products, suppliers, purchase orders, inventory lots, stock movements, invoices, payments, refunds, cash sessions, expenses, tax policies, backup records, and ENA memories/chat history.
- Existing encrypted backup/restore workflow and Firestore Rules. No Cloud Functions are used.

## Verified current behavior and gaps

### Navigation and daily use
- The Owner shell currently exposes 14 separate navigation destinations.
- The Termux connection diagnostic is rendered globally on every Owner route, although it is a technical test panel rather than a daily salon workflow.
- The dashboard reads local salon records and shows appointments, customer count, employee count, product count, and a net-collected figure.

### Orders, service workflow, and inventory
- The current POS form issues one invoice line per submit; the owner cannot build a multi-step service order in one draft.
- An invoice line can be assigned to one employee, but a real service process cannot yet assign a different employee to each step.
- Workflow events reference an appointment and service, but their actor is the authenticated app actor; there is no explicit employee attribution for each service step.
- Product sales deduct stock by FEFO inside the invoice transaction.
- There is no complete service-recipe/consumption workflow that deducts dye, shampoo, treatment, or other consumables by measured quantity.
- Stock movements currently use `consumption` for product sales too. The next accounting model must distinguish retail sale from internal service consumption without rewriting historical movements.

### Finance and tax
- Invoice totals, discounts, tax snapshots, payments, partial payments, refunds, cash sessions, and expenses already exist.
- The current tax policy is applied uniformly to all lines on an invoice; mixed tax treatment per service/product/category is not modeled.
- Expense category is free text; a reusable category catalog is not yet present.
- The existing `netCollectedVnd` is cash collected minus refunds and recorded expenses. It is not accounting profit because cost of goods, service consumables, payroll/commission, depreciation, owner withdrawals, and other accounting classifications are not fully modeled.
- Tax configuration is a technical rate setting, not a jurisdiction-specific tax determination. The owner/accountant must confirm applicable treatment.

### ENA
- ENA already persists chat history and memories in IndexedDB and can read local operational summaries.
- Each ENA request verifies the current Owner membership from Firestore before processing.
- The current AI context is privacy-minimized; it deliberately excludes customer names, phone numbers, emails, formulas, notes, invoice lines, and payment references from the Gemini context.
- ENA currently responds when opened or asked. It does not run continuously in the background. Mobile browsers can suspend a PWA; reliable scheduled checks require a separate trusted scheduler/backend and an explicit decision about where any operational data may be processed.
- Any expanded read access must remain salon-scoped and permission-aware. Sensitive personal/financial details should require Owner approval; destructive or consequential writes need a preview and explicit confirmation plus an audit event.

## Implementation direction

1. **Daily navigation:** retain all current routes but group them into a few clear work areas. Keep technical connection diagnostics out of everyday screens.
2. **Dashboard:** prioritize a few obvious actions (create service order, receive stock, add employee) and use precise financial labels.
3. **Service order model:** introduce a multi-line order draft and service-step assignments. Each step should have its own service, assigned employee, status/timestamps, price/discount/tax snapshot, and optional product recipe/actual consumption.
4. **Inventory movement semantics:** distinguish retail sale, service consumption, receiving, adjustment, return, and waste. Every movement must link to a source order/step or explicit adjustment, be idempotent, and update lot quantities atomically.
5. **Finance:** add configurable, editable category catalogs and clear ledger types (service revenue, retail product revenue, refunds, operating expense, payroll/commission, owner contribution/withdrawal, tax payable/paid). Do not label cash-flow net as profit. Cost of goods and consumables must be accounted for once, not double-counted.
6. **Tax:** support configurable tax classes/rates and per-line snapshots. Do not preconfigure a legal tax rate as authoritative; ask Owner/accountant to verify.
7. **ENA governance:** separate read scopes from write actions. Add a policy layer, permission prompt for sensitive records, preview/confirm for sensitive writes, immutable audit records, and clear refusal when access cannot be verified.
8. **Proactive insights:** begin with on-device checks while the Owner App is open and show a concise daily/weekly insight panel. Do not promise background execution while the PWA is suspended. A scheduled backend is a separate later phase and must be explicitly approved.
9. **Migration safety:** any future Dexie changes must be additive (next schema version), preserve all existing records and legacy enum values, include migration tests, backup/restore tests, and regression tests before release.

## Implemented in the current Phase 58 branch

- Owner navigation remains grouped into seven work areas; technical Termux diagnostics stay under Devices.
- Service-order builder supports multiple service/product lines, per-line employee assignment, optional actual consumables, and per-line tax-rate / inclusive-mode snapshots.
- Workflow journal events can be linked to a service on the appointment and attributed to an active employee; legacy events remain readable because the new fields are optional.
- New stock movement values distinguish `retail_sale` from `service_consumption`; retail sales and service consumables both deduct FEFO lots atomically within invoice creation. Legacy `consumption` values are retained and never rewritten.
- Reports show retail product cost, service-consumable cost, estimated commission from active policies, and invoice tax snapshots separately when supported by the new records. The cash-flow net remains explicitly labelled as not accounting profit.
- Custom expense categories are remembered per salon on the current device; the expense record itself continues to store its category text. This local preference is not cross-device synced.
- Encrypted backups now include ENA chat history and assistant episodes as well as long-term memories; older backup files without these optional tables remain accepted by restore. Replace-restore clears all salon tables first, including optional tables absent from an older backup.
- ENA asks the Owner for explicit consent before reading financial, staff, or customer-sensitive data. A salon-scoped immutable audit event records the consent scope without copying the user's sensitive query. Existing membership verification remains required before the consent prompt and before processing.
- Dashboard continues to surface low-stock items while the app is open; this is not an always-on background scheduler.

## Remaining acceptance gaps before release

- Historical stock movements labelled only `consumption` cannot be reliably separated into retail sales versus service usage; reports intentionally exclude them from the new two cost subtotals rather than guessing.
- The expense-category preference is device-local. A salon-wide shared catalog needs a later additive IndexedDB model and backup/restore coverage.
- Commission shown in reports is an estimate from active commission policies and assigned service lines; payroll accrual, actual payout ledger, and refund adjustments to commission are not yet complete. Do not call the current cash-flow figure profit.
- Tax can now be overridden per invoice line, but the Owner/accountant must verify the applicable rates and inclusive/exclusive treatment. No legal tax rate is asserted by the app.
- ENA sensitive reads use a per-request Owner confirmation and record a consent-scope audit event. A formal granular permission matrix remains a security hardening item.
- Scheduled alerts while the PWA is closed are not implemented. No backend scheduler or Cloudflare Worker is being added in this phase.
- Mobile UI and old-data backup/restore acceptance still require the Owner to test on Termux/Android after CI succeeds.

## Explicit non-goals for this phase

- No Firebase Rules changes.
- No new Cloud Functions.
- No Cloudflare secrets, Workers, or production deployment.
- No Employee App changes or deletion.
- No migration of salon business data to a cloud database.
- No claim that device-to-device synchronization or always-on background ENA is already implemented.

## Acceptance gates

- CI: typecheck, lint, unit tests, Termux protocol tests, production PWA build.
- Regression: old IndexedDB v1–v9 data remains readable and backup restore remains compatible.
- Finance: test invoice totals, per-line tax snapshots, partial payment/refund, stock retail sale, service consumption, and no double counting.
- Mobile: test responsive navigation, order creation, inventory, finance, and ENA on Android/iPhone browsers.
- Security: verify Owner membership, tenant scope, sensitive-data approval, action confirmation, and audit trail.
- Release only after Owner acceptance; keep PR Draft until then.
