import { existsSync, readFileSync, statSync } from "fs";
import { createServer } from "http";
import { extname, join, resolve, sep } from "path";
import { WebSocket, WebSocketServer } from "ws";
import { parseEnvelope } from "../shared/protocol.ts";
import { RoomManager } from "./roomManager.ts";

const PORT = Number(process.env.PORT || 8787);
const DIST_DIR = resolve(process.cwd(), "dist");
const rm = new RoomManager();

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
};

const server = createServer((req, res) => {
  let pathname = "/";
  try {
    const parsed = new URL(req.url || "/", "http://127.0.0.1");
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Bad request");
    return;
  }

  if (pathname === "/health" || pathname === "/healthz") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ ok: true, rooms: rm.rooms.size }));
    return;
  }

  const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const filePath = resolve(DIST_DIR, rel);
  if (filePath !== DIST_DIR && !filePath.startsWith(DIST_DIR + sep)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Forbidden");
    return;
  }

  if (existsSync(filePath) && statSync(filePath).isFile()) {
    const ext = extname(filePath);
    const cache =
      pathname.startsWith("/assets/")
        ? "public, max-age=31536000, immutable"
        : "no-cache";
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      "Cache-Control": cache,
    });
    res.end(readFileSync(filePath));
    return;
  }

  const indexPath = join(DIST_DIR, "index.html");
  if (!extname(pathname) && existsSync(indexPath) && statSync(indexPath).isFile()) {
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-cache",
    });
    res.end(readFileSync(indexPath));
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not found");
});

const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 16_384 });
const alive = new Set<WebSocket>();

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // Ignore send errors on closing socket
  }
}

wss.on("connection", (ws) => {
  alive.add(ws);
  ws.on("pong", () => alive.add(ws));

  ws.on("message", (data) => {
    const env = parseEnvelope(data.toString());
    if (!env) {
      sendJson(ws, { type: "ERROR", message: "Malformed message." });
      return;
    }

    try {
      switch (env.type) {
        case "CREATE_ROOM": {
          const r = rm.createRoom(ws, env.name, env.avatarColor);
          sendJson(ws, {
            type: "ROOM_JOINED",
            roomCode: r.roomCode,
            playerId: r.playerId,
            reconnectToken: r.token,
          });
          rm.broadcast(r.roomCode);
          break;
        }
        case "JOIN_ROOM": {
          const r = rm.joinRoom(ws, env.roomCode, env.name, env.avatarColor);
          if (!r.ok) {
            sendJson(ws, { type: "ERROR", message: r.error || "Could not join room." });
            return;
          }
          sendJson(ws, {
            type: "ROOM_JOINED",
            roomCode: r.roomCode!,
            playerId: r.playerId!,
            reconnectToken: r.token!,
          });
          rm.broadcast(r.roomCode!);
          break;
        }
        case "RECONNECT": {
          const r = rm.reconnect(ws, env.roomCode, env.reconnectToken);
          if (!r.ok) {
            sendJson(ws, { type: "ERROR", message: r.error || "Could not reconnect." });
            return;
          }
          sendJson(ws, {
            type: "ROOM_JOINED",
            roomCode: r.roomCode!,
            playerId: r.playerId!,
            reconnectToken: env.reconnectToken,
          });
          rm.broadcast(r.roomCode!);
          break;
        }
        case "GAME_EVENT": {
          const pid = rm.getPlayerId(ws);
          if (pid) rm.handleEvent(pid, env.event);
          break;
        }
        case "PING":
          sendJson(ws, { type: "PONG" });
          break;
      }
    } catch {
      sendJson(ws, { type: "ERROR", message: "Server error handling message." });
    }
  });

  ws.on("close", () => {
    alive.delete(ws);
    rm.handleDisconnect(ws);
  });

  ws.on("error", () => {
    alive.delete(ws);
    rm.handleDisconnect(ws);
  });
});

const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!alive.has(ws)) {
      ws.terminate();
      continue;
    }
    alive.delete(ws);
    ws.ping();
  }
}, 30_000);

function shutdown(): void {
  clearInterval(heartbeat);
  rm.destroy();
  wss.close(() => {
    server.close(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 3_000).unref();
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Server listening on http://0.0.0.0:${PORT}`);
});
