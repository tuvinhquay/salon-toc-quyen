# TÓC QUYỀN — Employee App

Independent React/Vite application under `employee-app/`. It has a separate entrypoint,
build output and UI; it does not import Owner UI, OwnerContext, AuthGate or Owner router.

## Run locally

From the repository root: `cd employee-app && npm install && npm run dev`.
Vite uses port 5180 (strict) and reads the root ignored `.env.local` during this
same-repository phase. Only public `VITE_FIREBASE_*` web configuration values are read.
Never put service-account credentials or private keys in Vite environment variables.

## Phase 52

- Premium responsive employee sign-in and salon-join entry UI.
- Google popup authentication through Firebase Authentication when root `.env.local`
  contains the required public Firebase web config.
- After sign-in, the UI shows the Google identity and a salon-code entry form.
- The salon-code form is intentionally not connected to Firestore yet. It displays an
  explicit notice and does not claim to submit a request. Join requests and Owner
  approval are later phases.
- No salon data is loaded and no employee membership is granted in this phase.

Successful Google authentication identifies a user only. It does not authorize access
to a salon. Trusted membership approval and Firestore Rules must enforce access.

## Phase 53 — Termux LAN connectivity

- Employee App has a separate connection panel for the Termux server URL.
- The health check stores the server URL locally on this device and verifies the expected service/protocol.
- Owner can create a temporary pairing code; Employee joins and sends a test ping, then receives Owner ACK through the Termux relay.
- Pairing is a 15-minute in-memory test session only. It does not submit salon join requests, grant membership, or sync salon data.
- Enter the same Termux Wi-Fi address used in the Owner App, such as `http://192.168.1.20:8787`.

## Current security and persistence status

- Employee App does not require an app-level PIN. After Google sign-in, the user proceeds directly to the membership/approval state.
- Google authentication alone does not grant access. A server-verified salon membership and role check must gate every business-data request.
- The salon-code field remains a non-submitting placeholder until the server-side join-request and Owner-approval workflow is implemented. It must not claim that a request was sent.
- The Termux relay remains test-only; no customer, appointment, invoice, inventory, or other salon business data is synchronized through it.
- Firebase Authentication manages its own auth session; the Termux server URL and salon-code draft are stored locally on this device/account. This local draft is not salon business data.
