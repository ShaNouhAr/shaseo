# Your own Shaseo relay

The relay lets your phone, the desktop app or a browser reach your Shaseo daemon from anywhere,
without opening the daemon itself to the internet. Both sides dial out to the relay, which pairs their
WebSocket connections and forwards frames. The traffic is end-to-end encrypted between your devices and
your daemon (the daemon's key is in the pairing link): the relay cannot read it.

Shaseo ships no shared relay. Each person runs their own: this one is a single Node file
(`server.mjs`, protocol-compatible with Paseo's relay) and a small container.

## Deploy

1. Run the container next to a reverse proxy that holds a TLS certificate for a name of yours:

       docker compose up -d --build        # from this directory; joins the external "proxy" network

2. In the proxy, forward `https://relay.example.org` to `shaseo-relay:8080` with WebSocket upgrades
   allowed (Nginx Proxy Manager: new proxy host, "Websockets Support" on, Let's Encrypt certificate).
   `https://relay.example.org/health` should answer `{"status":"ok",...}`.

3. Point your daemon at it (environment of the daemon's container, or `daemon.relay` in
   `~/.shaseo/config.json`):

       SHASEO_RELAY_ENABLED=true
       SHASEO_RELAY_ENDPOINT=relay.example.org:443

   A `:443` endpoint is used over TLS (`wss://`); set `SHASEO_RELAY_USE_TLS` to override.

4. Pair a device: `shaseo daemon pair` prints a link and a QR code. The link opens the Shaseo web app
   (`https://shanouhar.github.io/shaseo` by default, or `SHASEO_APP_BASE_URL`) which connects through
   your relay.

Without a relay endpoint the daemon keeps the relay off: devices then connect directly (same network,
VPN, SSH tunnel).

## Settings

| Variable                  | Default          | Meaning                                   |
| ------------------------- | ---------------- | ----------------------------------------- |
| `PORT`                    | `8080`           | listening port inside the container       |
| `HOST`                    | `0.0.0.0`        | listening address                         |
| `RELAY_MAX_PAYLOAD_BYTES` | `33554432`       | largest WebSocket message accepted        |
| `RELAY_MAX_SESSIONS`      | `10000`          | daemons served at once                    |

The relay keeps nothing on disk and logs only connection events (truncated server ids).
