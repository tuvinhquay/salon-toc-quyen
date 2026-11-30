# Termux LAN test server — Phase 53

This Node.js HTTP server runs on the Android device where Termux is installed. It is
intended for local Wi-Fi connectivity checks from the Owner App and Employee App.

## Start

From the repository root:

```sh
npm run termux:server
```

Default port: `8787`. Optional override:

```sh
TERMUX_SERVER_PORT=8788 npm run termux:server
```

Find the Android Wi-Fi IPv4 address in Termux:

```sh
ip -4 addr show wlan0
```

Use the `inet` address (not `127.0.0.1`) as the server address on the other phone,
for example `http://192.168.1.20:8787`. Both devices must be on the same Wi-Fi/LAN.
Allow the Android/Termux network permission and keep Termux awake during the test.

## Phase 53 API

- `GET /health`
- `GET /api/health`

Only a non-sensitive health response is implemented. There are deliberately no data,
membership, approval, or relay endpoints in this phase. Do not expose this server to
the public internet or configure router port forwarding.

## Test

```sh
npm run termux:server:test
```

A successful health check means the app can reach the Termux process; it does **not**
mean salon data is synchronized. The next phase must add authenticated membership and
Owner-approved device access before encrypted relay endpoints are enabled.
