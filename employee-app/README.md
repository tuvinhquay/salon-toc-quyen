# TÓC QUYỀN — Employee App

This directory is an independent application boundary. It has its own HTML entry,
React entrypoint, Vite configuration, TypeScript configuration, dependencies and UI.
It does not import Owner App modules or render inside the Owner AuthGate/RouterProvider.

## Run locally

From the repository root:

```sh
cd employee-app
npm install
npm run dev
```

Vite listens on `http://localhost:5180` and fails rather than silently selecting a
different port. Production output is written to `employee-app/dist`.

## Current phase boundary

Phase 51 establishes the independent application shell only. It does not yet provide
Google sign-in, employee membership, join requests, Owner approval, salon data access,
writes, or device synchronization. The UI deliberately does not simulate those actions.

## Security and integration rules

- Never import Owner React components, OwnerContext, AuthGate, or Owner router here.
- Do not expose salon data until the employee identity and active employee membership
  have been verified by trusted server-side rules.
- A client-side role check is not authorization. Firestore Rules must enforce tenant
  and employee permissions.
- Employee and Owner local databases are not automatically synchronized. A separately
  designed, authenticated sync protocol is required.
- Keep employee-only secrets/configuration out of the Owner environment and never commit
  API keys or debug tokens.
- Shared data contracts must be explicit and reviewed; do not couple the app to Owner UI.
