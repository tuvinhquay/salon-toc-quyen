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
