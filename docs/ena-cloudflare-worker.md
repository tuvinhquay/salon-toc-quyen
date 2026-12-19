# ENA Cloudflare Worker

ENA sends Gemini requests through this Worker. The Worker does not store salon records or conversation content. It validates the Firebase ID token by asking Firestore for the caller's own `memberships/{uid}` document; the existing Firestore rule permits only that self-read. Only an active Owner membership is accepted.

## Deploy

1. In Cloudflare, create a Worker named `salon-quyen-ena-ai` and connect this repository directory `workers/ena-gemini`, or deploy this folder with Wrangler.
2. From the repository root, run `npx wrangler login`, then deploy the Worker with `npx wrangler deploy --config workers/ena-gemini/wrangler.toml`.
3. Keep `FIREBASE_PROJECT_ID=salonquyen-f21fa`. Add the exact production web origin to `ALLOWED_ORIGINS` if the Pages/custom domain differs. Keep `capacitor://localhost` for the Android app.
4. Add the Gemini key with `npx wrangler secret put GEMINI_API_KEY --config workers/ena-gemini/wrangler.toml`. Paste the key only into Wrangler's hidden prompt. Never add it to Vite `.env`, GitHub source, APK build variables, or any `VITE_*` variable. Copy the exact Worker URL printed by Wrangler, for example `https://salon-quyen-ena-ai.<account>.workers.dev`, into local `.env.local` as `VITE_ENA_WORKER_URL` and into the Cloudflare Pages / Android build environment as the same public URL.
5. Verify `GET /api/gemini/status` from the allowed app origin. It must report `configured: true`. Then sign in as the Owner and use ENA's connection test.

The Worker uses the Firebase ID token as a bearer token for a Firestore REST self-read. Firestore verifies the token signature and applies the existing Security Rules. It rejects Employee/non-active memberships. No service-account key, Firestore admin key, or business-data write endpoint is used.

The Worker keeps no application database, does not log prompts, and returns only Gemini's generated text. The prompt and the minimum context deliberately included by ENA are sent to Google's Gemini API for processing; they are not written to this Worker or salon storage. ENA should continue masking direct contact identifiers and requesting Owner consent before sensitive-data reads. Request rate limiting is per Worker isolate and is a best-effort abuse guard, not a global quota system.
