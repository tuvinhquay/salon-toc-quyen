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

## Phase 54 — Device PIN protection and persistence audit

- After Google authentication, each device/account must create a six-digit PIN or unlock with its existing PIN.
- The PIN verifier is stored per Firebase UID on the device using a random salt and PBKDF2-SHA-256; the raw PIN is not stored.
- The app locks when the page is hidden, when the page is unloaded, and after five minutes without interaction. Forgetting the PIN requires signing out and authenticating with Google again.
- This is an app-level privacy lock, not a replacement for Android/iOS device security, Firebase authorization, or Firestore Rules.
- Persistence audit: this phase still has no employee business-data forms, IndexedDB database, or salon-data synchronization. Firebase Authentication manages its own auth session; the Termux server URL and the salon-code draft are saved in localStorage per device/account. The salon-code field is still a non-submitting UI placeholder. Do not treat this build as a finished employee operations app or claim that salon business records are automatically saved.
