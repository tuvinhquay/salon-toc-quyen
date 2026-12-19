# ENA Cloudflare Worker

ENA sends Gemini requests through this Worker. The Worker does not store salon records or conversation content. It validates the Firebase ID token by asking Firestore for the caller's own `memberships/{uid}` document; the existing Firestore rule permits only that self-read. Only an active Owner membership is accepted.

## Deploy

1. In Cloudflare, create a Worker named `salon-quyen-ena-ai` and connect this repository directory `workers/ena-gemini`, or deploy this folder with Wrangler.
2. Add the secret `GEMINI_API_KEY` in Worker Settings → Variables and Secrets. Never add it to Vite `.env`, GitHub source, APK build variables, or `VITE_*` variables.
3. Keep `FIREBASE_PROJECT_ID=salonquyen-f21fa`. Add the exact production web origin to `ALLOWED_ORIGINS` if the Pages/custom domain differs. Keep `capacitor://localhost` for the Android app.
4. Copy the Worker URL, for example `https://salon-quyen-ena-ai.<account>.workers.dev`, into the build environment as `VITE_ENA_WORKER_URL`.
5. Verify `GET /api/gemini/status` from the allowed app origin. It must report `configured: true`. Then sign in as the Owner and use ENA's connection test.

The Worker uses the Firebase ID token as a bearer token for a Firestore REST self-read. Firestore verifies the token signature and applies the existing Security Rules. It rejects Employee/non-active memberships. No service-account key, Firestore admin key, or business-data write endpoint is used.

The Worker keeps no application database, does not log prompts, and returns only Gemini's generated text. Request rate limiting is per Worker isolate and is a best-effort abuse guard, not a global quota system.
