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

- `GET /health` — non-sensitive health/protocol response
- `POST /api/pair/create` — Owner creates a 12-hex-character one-use code
- `POST /api/pair/join` — Employee joins using the code; code cannot be reused
- `POST /api/pair/message` — sends a short test signal to the paired app
- `GET /api/pair/messages` — reads and clears the caller's test-message queue
- `POST /api/pair/close` — closes the temporary pairing

Pair tokens are random bearer capabilities, expire after 15 minutes, and pairing/message
state exists only in server RAM. The relay is for test messages only, has bounded message
length/queue, and is not salon membership or authorization. Do not send customer, invoice,
employee personal or other salon data. Do not expose this server to the public internet or
configure router port forwarding.

## Test

```sh
npm run termux:server:test
```

A successful paired test means the Owner and Employee browser clients exchanged a
message through Termux. It does **not** mean salon data is synchronized or either user
has salon membership. The next phase must add Firestore-enforced membership and Owner
approval before business-data endpoints can be designed.
