# ENA Gemini regional relay

This service moves the Gemini Developer API egress off Cloudflare Workers. Cloudflare remains the public/authentication gateway; the relay runs in Google Cloud Run in a selected supported region (default: `asia-southeast1`, Singapore).

**Important:** A regional Cloud Run deployment is a mitigation to test, not a guarantee that Google will classify its egress IP correctly. The health check only proves the relay is reachable. Before routing production traffic through it, send a real Gemini test request and confirm it no longer returns `LOCATION_UNSUPPORTED`.

## Security model

- The Cloudflare Worker continues to validate Firebase owner membership and enforce the existing rate limit.
- The relay is internet-reachable but requires a high-entropy shared secret in `X-ENA-Relay-Secret`.
- The Gemini API key and relay secret are stored in Google Secret Manager and injected into Cloud Run at runtime.
- Never put either secret in source code, Vite variables, client storage, or a committed workflow file.

## One-time Google Cloud setup

Create a Google Cloud project with billing enabled, then configure Workload Identity Federation for GitHub Actions. The GitHub deploy identity needs permissions to deploy Cloud Run/build from source and manage Secret Manager versions and IAM bindings. Create a dedicated runtime service account for this service.

Set these GitHub repository variables:

- `GCP_PROJECT_ID`: Google Cloud project ID
- `GCP_REGION`: `asia-southeast1`
- `GCP_WIF_PROVIDER`: full Workload Identity Provider resource name
- `GCP_WIF_SERVICE_ACCOUNT`: deploy service account email
- `GCP_RUNTIME_SERVICE_ACCOUNT`: dedicated Cloud Run runtime service account email

Set these GitHub repository secrets:

- `GEMINI_API_KEY`: the existing Google AI Studio key (do not paste it into chat)
- `ENA_RELAY_SHARED_SECRET`: a new random secret of at least 32 bytes

Enable the Cloud Run, Cloud Build, Artifact Registry, and Secret Manager APIs. Grant the deploy identity the permissions required by the workflow. Grant the runtime service account `roles/secretmanager.secretAccessor` on the two secrets.

Run the **Deploy ENA Gemini Regional Relay** workflow manually. It deploys the service in the configured region and prints the Cloud Run URL.

## Connect the Worker

After the Cloud Run health check succeeds and a real Gemini request succeeds, add:

- GitHub variable `GEMINI_RELAY_URL`: the Cloud Run service URL
- GitHub secret `ENA_RELAY_SHARED_SECRET`: the same random secret

Then run the existing **Deploy ENA Cloudflare Worker** workflow. The Worker uses the relay only when both relay settings are present; otherwise it retains the current direct Gemini route. This keeps production behavior unchanged until the relay has been verified.

## Local tests

From this directory run:

```sh
npm test
```
