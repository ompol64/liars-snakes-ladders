import { createServer } from "http";
import { WebSocketServer } from "ws";
import { RoomManager } from "./roomManager.js";
import { parseEnvelope } from "../shared/protocol.js";
import { readFileSync, existsSync } from "fs";
import { join, extname, normalize } from "path";
const PORT = Number(process.env.PORT || 8787);
const rm = new RoomManager();
const mime = {
    ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
    ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json",
};
const server = createServer((req, res) => {
    if (req.url === "/healthz") {
        res.writeHead(200);
        res.end("ok");
        return;
    }
    const dist = join(process.cwd(), "dist");
    let urlPath = (req.url || "/").split("?")[0];
    if (urlPath === "/")
        urlPath = "/index.html";
    const filePath = normalize(join(dist, urlPath));
    if (!filePath.startsWith(dist)) {
        res.writeHead(403);
        res.end();
        return;
    }
    if (existsSync(filePath)) {
        res.writeHead(200, { "Content-Type": mime[extname(filePath)] || "application/octet-stream" });
        res.end(readFileSync(filePath));
        return;
    }
    // SPA fallback
    const index = join(dist, "index.html");
    if (existsSync(index)) {
        res.writeHead(200, { "Content-Type": "text/html" });
        res.end(readFileSync(index));
        return;
    }
    res.writeHead(404);
    res.end();
});
const wss = new WebSocketServer({ server, path: "/ws" });
wss.on("connection", (ws) => {
    ws.on("message", (data) => {
        const env = parseEnvelope(data.toString());
        if (!env) {
            ws.send(JSON.stringify({ type: "ERROR", message: "Malformed message" }));
            return;
        }
        switch (env.type) {
            case "CREATE_ROOM": {
                const r = rm.createRoom(ws, env.name, env.avatarColor);
                ws.send(JSON.stringify({ type: "ROOM_JOINED", roomCode: r.roomCode, playerId: r.playerId, reconnectToken: r.token }));
                rm.broadcast(r.roomCode);
                break;
            }
            case "JOIN_ROOM": {
                const r = rm.joinRoom(ws, env.roomCode, env.name, env.avatarColor, env.sessionToken);
                if (!r.ok) {
                    ws.send(JSON.stringify({ type: "ERROR", message: r.error }));
                    return;
                }
                ws.send(JSON.stringify({ type: "ROOM_JOINED", roomCode: r.roomCode, playerId: r.playerId, reconnectToken: r.token }));
                rm.broadcast(r.roomCode);
                break;
            }
            case "RECONNECT": {
                const r = rm.reconnect(ws, env.roomCode, env.reconnectToken);
                if (!r.ok) {
                    ws.send(JSON.stringify({ type: "ERROR", message: r.error }));
                    return;
                }
                ws.send(JSON.stringify({ type: "ROOM_JOINED", roomCode: env.roomCode, playerId: r.playerId, reconnectToken: env.reconnectToken }));
                rm.broadcast(env.roomCode);
                break;
            }
            case "GAME_EVENT": {
                // find playerId by ws
                let pid = null;
                for (const [id, c] of rm.clients)
                    if (c.ws === ws) {
                        pid = id;
                        break;
                    }
                if (pid)
                    rm.handleEvent(pid, env.event);
                break;
            }
            case "PING":
                ws.send(JSON.stringify({ type: "PONG" }));
                break;
        }
    });
});
server.listen(PORT, () => console.log(`Server listening on ${PORT}`));
