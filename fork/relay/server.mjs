#!/usr/bin/env node
// FORK(relay): self-hosted Shaseo relay. Same wire protocol as Paseo's Cloudflare relay
// (packages/relay/src/cloudflare-adapter.ts): it only pairs sockets and forwards frames; the
// traffic is end-to-end encrypted between the apps and the daemon, the relay never sees it.
//
//   GET /health                                  -> {"status":"ok"}
//   GET /ws?serverId=..&role=server&v=2          daemon control socket (one per serverId)
//   GET /ws?serverId=..&role=server&v=2&connectionId=..   daemon data socket (one per connection)
//   GET /ws?serverId=..&role=client&v=2[&connectionId=..] app socket (many per connection)
//   v=1 (legacy): one server and one client socket per serverId, frames forwarded both ways.
//
// Env: PORT (8080), HOST (0.0.0.0), RELAY_MAX_PAYLOAD_BYTES (32 MiB), RELAY_MAX_SESSIONS (10000).
import { randomUUID } from "node:crypto";
import http from "node:http";
import { WebSocketServer } from "ws";

const PORT = Number(process.env.PORT ?? 8080);
const HOST = process.env.HOST ?? "0.0.0.0";
const MAX_PAYLOAD = Number(process.env.RELAY_MAX_PAYLOAD_BYTES ?? 32 * 1024 * 1024);
const MAX_SESSIONS = Number(process.env.RELAY_MAX_SESSIONS ?? 10_000);
const MAX_BUFFERED_FRAMES = 200;
const SERVER_ID = /^[A-Za-z0-9_-]{1,128}$/;
const CONNECTION_ID = /^[A-Za-z0-9_-]{1,128}$/;

const log = (event, fields = {}) =>
  console.log(JSON.stringify({ time: new Date().toISOString(), event, ...fields }));
const short = (id) => (id ? `${id.slice(0, 8)}…` : null);

/** One relay session per (protocol version, serverId), like one Durable Object each. */
class Session {
  constructor(key) {
    this.key = key;
    this.sockets = new Set(); // { ws, role, connectionId, tags:Set }
    this.pendingFrames = new Map(); // connectionId -> frames (client -> server, before the data socket)
  }

  tagged(tag) {
    const out = [];
    for (const entry of this.sockets) if (entry.tags.has(tag)) out.push(entry.ws);
    return out;
  }

  add(ws, role, connectionId, tags) {
    const entry = { ws, role, connectionId, tags: new Set(tags) };
    this.sockets.add(entry);
    return entry;
  }

  remove(entry) {
    this.sockets.delete(entry);
  }

  connectedClientIds() {
    const out = new Set();
    for (const entry of this.sockets) {
      if (entry.role === "client" && entry.connectionId) out.add(entry.connectionId);
    }
    return [...out];
  }

  notifyControls(message) {
    const text = JSON.stringify(message);
    for (const ws of this.tagged("server-control")) {
      try {
        ws.send(text);
      } catch {
        safeClose(ws, 1011, "Control send failed");
      }
    }
  }

  bufferFrame(connectionId, data, isBinary) {
    const frames = this.pendingFrames.get(connectionId) ?? [];
    frames.push({ data, isBinary });
    if (frames.length > MAX_BUFFERED_FRAMES) frames.splice(0, frames.length - MAX_BUFFERED_FRAMES);
    this.pendingFrames.set(connectionId, frames);
  }

  flushFrames(connectionId, serverWs) {
    const frames = this.pendingFrames.get(connectionId);
    if (!frames?.length) return;
    this.pendingFrames.delete(connectionId);
    for (const frame of frames) serverWs.send(frame.data, { binary: frame.isBinary });
  }
}

const sessions = new Map();

function sessionFor(key) {
  let session = sessions.get(key);
  if (!session) {
    session = new Session(key);
    sessions.set(key, session);
  }
  return session;
}

function dropIfEmpty(session) {
  if (session.sockets.size === 0 && sessions.get(session.key) === session) {
    sessions.delete(session.key);
  }
}

function safeClose(ws, code, reason) {
  try {
    ws.close(code, reason);
  } catch {
    // already closing
  }
}

function forward(targets, data, isBinary) {
  for (const target of targets) {
    try {
      target.send(data, { binary: isBinary });
    } catch {
      // the target's own close handler cleans up
    }
  }
}

function attachV1(session, ws, role, serverId) {
  for (const old of session.tagged(role)) safeClose(old, 1008, "Replaced by new connection");
  const entry = session.add(ws, role, null, [role]);
  log("connected", { v: 1, role, serverId: short(serverId) });
  ws.on("message", (data, isBinary) => {
    forward(session.tagged(role === "server" ? "client" : "server"), data, isBinary);
  });
  ws.on("close", () => {
    session.remove(entry);
    dropIfEmpty(session);
  });
}

function nudgeOrResetControl(session, connectionId) {
  // A client is waiting but the daemon opened no data socket: remind it, then reset its control.
  setTimeout(() => {
    if (!session.tagged(`client:${connectionId}`).length) return;
    if (session.tagged(`server:${connectionId}`).length) return;
    session.notifyControls({ type: "sync", connectionIds: session.connectedClientIds() });
    setTimeout(() => {
      if (!session.tagged(`client:${connectionId}`).length) return;
      if (session.tagged(`server:${connectionId}`).length) return;
      for (const ws of session.tagged("server-control"))
        safeClose(ws, 1011, "Control unresponsive");
    }, 5_000).unref();
  }, 10_000).unref();
}

function attachV2(session, ws, role, serverId, requestedConnectionId) {
  const connectionId =
    role === "client" && !requestedConnectionId
      ? `conn_${randomUUID().replace(/-/g, "").slice(0, 16)}`
      : requestedConnectionId;
  const isControl = role === "server" && !connectionId;
  const isServerData = role === "server" && Boolean(connectionId);

  if (isControl) {
    for (const old of session.tagged("server-control"))
      safeClose(old, 1008, "Replaced by new connection");
  } else if (isServerData) {
    for (const old of session.tagged(`server:${connectionId}`)) {
      safeClose(old, 1008, "Replaced by new connection");
    }
  }

  let tags;
  if (role === "client") tags = ["client", `client:${connectionId}`];
  else if (isControl) tags = ["server-control"];
  else tags = ["server", `server:${connectionId}`];
  const entry = session.add(ws, role, connectionId || null, tags);
  log("connected", {
    v: 2,
    role: isControl ? "server-control" : role,
    serverId: short(serverId),
    connectionId: connectionId || null,
  });

  if (role === "client") {
    session.notifyControls({ type: "connected", connectionId });
    nudgeOrResetControl(session, connectionId);
  }
  if (isControl) {
    ws.send(JSON.stringify({ type: "sync", connectionIds: session.connectedClientIds() }));
  }
  if (isServerData) session.flushFrames(connectionId, ws);

  ws.on("message", (data, isBinary) => {
    if (isControl) {
      // Legacy JSON keepalive; protocol pings are answered by the WebSocket layer itself.
      if (isBinary) return;
      try {
        if (JSON.parse(data.toString("utf8"))?.type === "ping") {
          ws.send(JSON.stringify({ type: "pong", ts: Date.now() }));
        }
      } catch {
        // not JSON: ignore
      }
      return;
    }
    if (role === "client") {
      const servers = session.tagged(`server:${connectionId}`);
      if (!servers.length) session.bufferFrame(connectionId, data, isBinary);
      else forward(servers, data, isBinary);
      return;
    }
    forward(session.tagged(`client:${connectionId}`), data, isBinary);
  });

  ws.on("close", (code) => {
    session.remove(entry);
    log("disconnected", {
      v: 2,
      role: isControl ? "server-control" : role,
      serverId: short(serverId),
      connectionId: connectionId || null,
      code,
    });
    if (role === "client" && connectionId) {
      if (!session.tagged(`client:${connectionId}`).length) {
        session.pendingFrames.delete(connectionId);
        for (const serverWs of session.tagged(`server:${connectionId}`)) {
          safeClose(serverWs, 1001, "Client disconnected");
        }
        session.notifyControls({ type: "disconnected", connectionId });
      }
    } else if (isServerData) {
      // Force the client to reconnect and re-handshake when the daemon side drops.
      for (const clientWs of session.tagged(`client:${connectionId}`)) {
        safeClose(clientWs, 1012, "Server disconnected");
      }
    }
    dropIfEmpty(session);
  });
}

const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD });

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://relay");
  if (url.pathname === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok", sessions: sessions.size }));
    return;
  }
  if (url.pathname === "/ws") {
    res.writeHead(426, { "Content-Type": "text/plain" });
    res.end("Expected WebSocket upgrade");
    return;
  }
  res.writeHead(404, { "Content-Type": "text/plain" });
  res.end("Not found");
});

function reject(socket, status, message) {
  socket.end(
    `HTTP/1.1 ${status} ${message}\r\nConnection: close\r\nContent-Type: text/plain\r\n\r\n${message}`,
  );
}

server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url ?? "/", "http://relay");
  if (url.pathname !== "/ws") return reject(socket, 404, "Not found");
  const role = url.searchParams.get("role");
  const serverId = url.searchParams.get("serverId") ?? "";
  const connectionId = (url.searchParams.get("connectionId") ?? "").trim();
  const rawVersion = (url.searchParams.get("v") ?? "").trim();
  const version = rawVersion === "" ? "1" : rawVersion;
  if (role !== "server" && role !== "client")
    return reject(socket, 400, "Missing or invalid role parameter");
  if (!SERVER_ID.test(serverId)) return reject(socket, 400, "Missing serverId parameter");
  if (connectionId && !CONNECTION_ID.test(connectionId))
    return reject(socket, 400, "Invalid connectionId");
  if (version !== "1" && version !== "2")
    return reject(socket, 400, "Invalid v parameter (expected 1 or 2)");
  const key = `relay-v${version}:${serverId}`;
  if (!sessions.has(key) && sessions.size >= MAX_SESSIONS) return reject(socket, 503, "Relay full");

  wss.handleUpgrade(req, socket, head, (ws) => {
    ws.on("error", () => {});
    const session = sessionFor(key);
    if (version === "1") attachV1(session, ws, role, serverId);
    else attachV2(session, ws, role, serverId, connectionId);
  });
});

server.listen(PORT, HOST, () => log("listening", { host: HOST, port: PORT }));

for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    log("stopping", { signal });
    for (const client of wss.clients) safeClose(client, 1001, "Relay restarting");
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5_000).unref();
  });
}
