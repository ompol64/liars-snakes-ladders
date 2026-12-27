// server/index.ts
import { createServer } from "http";
import { WebSocketServer } from "ws";

// shared/engine.ts
var emptyStats = () => ({
  liesAttempted: 0,
  liesSucceeded: 0,
  liesCaught: 0,
  bluffsCaught: 0,
  falseCaps: 0,
  snakesRidden: 0,
  laddersClimbed: 0,
  highestSquareBeforeDrop: 0
});
function createLobby(roomCode) {
  return {
    roomCode,
    boardSize: 64,
    turnSpeed: "fast",
    phase: "LOBBY",
    turnNumber: 0,
    players: [],
    stats: {},
    turn: makeTurn("", "LOBBY", 0),
    winnerId: null,
    pettiestMoment: "",
    consecutiveSixes: 0
  };
}
function makeTurn(playerId, phase, endsAt, consecutiveSixes = 0) {
  return {
    playerId,
    phase,
    phaseEndsAt: endsAt,
    hasRolled: false,
    actualRoll: null,
    claimedRoll: null,
    previewLanding: null,
    isWinningClaim: false,
    passedPlayerIds: [],
    challengerId: null,
    consecutiveSixes,
    wasLie: null,
    penaltyDrop: null,
    lastResolution: null,
    actualRollRevealed: false
  };
}
function updateLobbySettings(s, boardSize, turnSpeed) {
  if (s.phase !== "LOBBY") return s;
  return { ...s, boardSize, turnSpeed };
}
function addPlayerToLobby(s, p) {
  if (s.phase !== "LOBBY") return s;
  return { ...s, players: [...s.players, p], stats: { ...s.stats, [p.id]: emptyStats() } };
}
function startGame(s) {
  if (s.players.length < 2) return s;
  const first = s.players[0].id;
  const ends = Date.now() + getPhaseDurationMs("ROLLING", s.turnSpeed);
  return {
    ...s,
    phase: "ROLLING",
    turnNumber: 1,
    players: s.players.map((p) => ({ ...p, position: 1, hasShield: false })),
    stats: Object.fromEntries(s.players.map((p) => [p.id, emptyStats()])),
    turn: makeTurn(first, "ROLLING", ends),
    winnerId: null,
    pettiestMoment: "",
    receipt: void 0,
    consecutiveSixes: 0
  };
}
function returnToLobby(s) {
  return {
    ...s,
    phase: "LOBBY",
    turnNumber: 0,
    winnerId: null,
    pettiestMoment: "",
    players: s.players.map((p) => ({ ...p, position: 1, hasShield: false })),
    turn: makeTurn("", "LOBBY", 0)
  };
}
function getPhaseDurationMs(phase, speed, isWinningClaim = false) {
  const fast = speed === "fast";
  switch (phase) {
    case "ROLLING":
      return 12e3;
    case "DECLARING":
      return 15e3;
    case "CHALLENGING":
      return isWinningClaim ? fast ? 8e3 : 8e3 : fast ? 6e3 : 8e3;
    case "REVEALING":
      return 1800;
    case "RESOLVING":
      return 1200;
    default:
      return 0;
  }
}
function computeLanding(square, roll, boardSize) {
  const target = square + roll;
  if (target <= boardSize) return target;
  const over = target - boardSize;
  return boardSize - over;
}
function applyRoll(s, playerId, actualRoll) {
  if (s.phase !== "ROLLING" || s.turn.playerId !== playerId) return s;
  const ends = Date.now() + getPhaseDurationMs("DECLARING", s.turnSpeed);
  return {
    ...s,
    phase: "DECLARING",
    turn: { ...s.turn, phase: "DECLARING", phaseEndsAt: ends, hasRolled: true, actualRoll }
  };
}
function declareRoll(s, playerId, claimedRoll) {
  if (s.phase !== "DECLARING" || s.turn.playerId !== playerId) return s;
  const pos = s.players.find((p) => p.id === playerId).position;
  const isWinning = computeLanding(pos, claimedRoll, s.boardSize) === s.boardSize;
  const preview = computeLanding(pos, claimedRoll, s.boardSize);
  const ends = Date.now() + getPhaseDurationMs("CHALLENGING", s.turnSpeed, isWinning);
  const wasLie = s.turn.actualRoll !== claimedRoll;
  let stats = s.stats;
  if (wasLie) {
    const st = { ...s.stats[playerId] };
    st.liesAttempted += 1;
    stats = { ...s.stats, [playerId]: st };
  }
  return {
    ...s,
    stats,
    phase: "CHALLENGING",
    turn: { ...s.turn, phase: "CHALLENGING", phaseEndsAt: ends, claimedRoll, previewLanding: preview, isWinningClaim: isWinning, wasLie }
  };
}
function callCap(s, playerId) {
  if (s.phase !== "CHALLENGING" || playerId === s.turn.playerId) return s;
  if (s.turn.challengerId !== null) return s;
  const ends = Date.now() + getPhaseDurationMs("REVEALING", s.turnSpeed);
  return {
    ...s,
    phase: "REVEALING",
    turn: { ...s.turn, phase: "REVEALING", phaseEndsAt: ends, challengerId: playerId }
  };
}
function passChallenge(s, playerId) {
  if (s.phase !== "CHALLENGING" || playerId === s.turn.playerId) return s;
  if (s.turn.passedPlayerIds.includes(playerId)) return s;
  const passed = [...s.turn.passedPlayerIds, playerId];
  return { ...s, turn: { ...s.turn, passedPlayerIds: passed } };
}
function projectStateForPlayer(serverState, recipientId) {
  const s = serverState;
  const turn = s.turn;
  const challenged = turn.challengerId !== null;
  const turnView = {
    playerId: turn.playerId,
    phase: turn.phase,
    phaseEndsAt: turn.phaseEndsAt,
    hasRolled: turn.hasRolled,
    claimedRoll: turn.claimedRoll,
    previewLanding: turn.previewLanding,
    isWinningClaim: turn.isWinningClaim,
    passedPlayerIds: turn.passedPlayerIds,
    challengerId: turn.challengerId,
    consecutiveSixes: turn.consecutiveSixes
  };
  if (turn.phase === "DECLARING" || turn.phase === "CHALLENGING") {
    if (recipientId === turn.playerId) {
      turnView.actualRoll = turn.actualRoll ?? void 0;
      turnView.wasLie = turn.wasLie ?? void 0;
    }
  } else if (turn.phase === "REVEALING") {
    if (challenged) {
      turnView.actualRoll = turn.actualRoll ?? void 0;
      turnView.wasLie = turn.wasLie ?? void 0;
    }
    if (challenged) turnView.penaltyDrop = turn.penaltyDrop;
  } else if (turn.phase === "RESOLVING") {
    if (challenged) {
      turnView.actualRoll = turn.actualRoll ?? void 0;
      turnView.wasLie = turn.wasLie ?? void 0;
    }
    turnView.penaltyDrop = turn.penaltyDrop;
  }
  const receipt = s.phase === "GAME_OVER" ? s.receipt : void 0;
  return {
    roomCode: s.roomCode,
    boardSize: s.boardSize,
    phase: s.phase,
    turnNumber: s.turnNumber,
    players: s.players,
    turn: turnView,
    turnSpeed: s.turnSpeed,
    winnerId: s.winnerId,
    receipt
  };
}

// server/roomManager.ts
function genCode() {
  let code = "";
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}
var RoomManager = class {
  rooms = /* @__PURE__ */ new Map();
  clients = /* @__PURE__ */ new Map();
  timers = /* @__PURE__ */ new Map();
  createRoom(ws, name, avatarColor) {
    let code = genCode();
    while (this.rooms.has(code)) code = genCode();
    const state = createLobby(code);
    this.rooms.set(code, state);
    const playerId = "p_" + Math.random().toString(36).slice(2, 8);
    const token = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    const p = { id: playerId, name, avatarColor, isBot: false, position: 1, hasShield: false, connected: true, isHost: true };
    this.rooms.set(code, addPlayerToLobby(state, p));
    this.clients.set(playerId, { ws, playerId, roomCode: code, reconnectToken: token });
    return { roomCode: code, playerId, token };
  }
  joinRoom(ws, code, name, avatarColor, sessionToken) {
    const state = this.rooms.get(code);
    if (!state) return { ok: false, error: "Room not found" };
    if (state.phase !== "LOBBY") return { ok: false, error: "Game already started" };
    const playerId = "p_" + Math.random().toString(36).slice(2, 8);
    const token = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    const p = { id: playerId, name, avatarColor, isBot: false, position: 1, hasShield: false, connected: true, isHost: false };
    this.rooms.set(code, addPlayerToLobby(state, p));
    this.clients.set(playerId, { ws, playerId, roomCode: code, reconnectToken: token });
    return { ok: true, roomCode: code, playerId, token };
  }
  reconnect(ws, code, token) {
    for (const [pid, c] of this.clients) {
      if (c.roomCode === code && c.reconnectToken === token) {
        c.ws = ws;
        const st = this.rooms.get(code);
        if (st) {
          const players = st.players.map((p) => p.id === pid ? { ...p, connected: true } : p);
          this.rooms.set(code, { ...st, players });
        }
        return { ok: true, playerId: pid };
      }
    }
    return { ok: false, error: "Invalid reconnect token" };
  }
  handleEvent(playerId, ev) {
    const c = this.clients.get(playerId);
    if (!c) return;
    const state = this.rooms.get(c.roomCode);
    if (!state) return;
    const player = state.players.find((p) => p.id === playerId);
    if (!player) return;
    let next = state;
    switch (ev.type) {
      case "UPDATE_SETTINGS":
        if (player.isHost) next = updateLobbySettings(state, ev.boardSize, ev.turnSpeed);
        break;
      case "ADD_BOT": {
        if (!player.isHost || state.players.length >= 6) break;
        const id = "bot" + Math.random().toString(36).slice(2, 6);
        const persona = ev.persona;
        const name = persona === "greedy" ? "Greedy Greg" : persona === "paranoid" ? "Paranoid Priya" : "Chaos Kai";
        const color = persona === "greedy" ? "#f59e0b" : persona === "paranoid" ? "#10b981" : "#ef4444";
        const p = { id, name, avatarColor: color, isBot: true, botPersona: persona, position: 1, hasShield: false, connected: true, isHost: false };
        next = addPlayerToLobby(state, p);
        break;
      }
      case "REMOVE_PLAYER":
        if (player.isHost && ev.targetId !== playerId) next = { ...state, players: state.players.filter((p) => p.id !== ev.targetId) };
        break;
      case "START_GAME":
        if (player.isHost) next = startGame(state);
        break;
      case "ROLL_DIE":
        if (state.phase === "ROLLING" && state.turn.playerId === playerId) {
          const r = 1 + Math.floor(Math.random() * 6);
          next = applyRoll(state, playerId, r);
        }
        break;
      case "DECLARE_ROLL":
        if (state.phase === "DECLARING" && state.turn.playerId === playerId) next = declareRoll(state, playerId, ev.claimedRoll);
        break;
      case "CALL_CAP":
        if (state.phase === "CHALLENGING") next = callCap(state, playerId);
        break;
      case "PASS_CHALLENGE":
        if (state.phase === "CHALLENGING") next = passChallenge(state, playerId);
        break;
      case "REMATCH":
        next = startGame(returnToLobby(state));
        break;
      case "RETURN_TO_LOBBY":
        next = returnToLobby(state);
        break;
    }
    this.rooms.set(c.roomCode, next);
    this.broadcast(c.roomCode);
  }
  broadcast(roomCode) {
    const state = this.rooms.get(roomCode);
    if (!state) return;
    for (const [pid, c] of this.clients) {
      if (c.roomCode !== roomCode) continue;
      if (c.ws.readyState !== 1) continue;
      const proj = projectStateForPlayer(state, pid);
      c.ws.send(JSON.stringify({ type: "STATE_SYNC", state: proj }));
    }
  }
  destroy() {
    for (const t of this.timers.values()) t.forEach(clearTimeout);
    this.timers.clear();
    this.rooms.clear();
    this.clients.clear();
  }
};

// shared/protocol.ts
function parseEnvelope(raw) {
  try {
    const v = JSON.parse(raw);
    if (typeof v !== "object" || v === null || typeof v.type !== "string") return null;
    return v;
  } catch {
    return null;
  }
}

// server/index.ts
import { readFileSync, existsSync } from "fs";
import { join, extname, normalize } from "path";
var PORT = Number(process.env.PORT || 8787);
var rm = new RoomManager();
var mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json"
};
var server = createServer((req, res) => {
  if (req.url === "/healthz") {
    res.writeHead(200);
    res.end("ok");
    return;
  }
  const dist = join(process.cwd(), "dist");
  let urlPath = (req.url || "/").split("?")[0];
  if (urlPath === "/") urlPath = "/index.html";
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
  const index = join(dist, "index.html");
  if (existsSync(index)) {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(readFileSync(index));
    return;
  }
  res.writeHead(404);
  res.end();
});
var wss = new WebSocketServer({ server, path: "/ws" });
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
        let pid = null;
        for (const [id, c] of rm.clients) if (c.ws === ws) {
          pid = id;
          break;
        }
        if (pid) rm.handleEvent(pid, env.event);
        break;
      }
      case "PING":
        ws.send(JSON.stringify({ type: "PONG" }));
        break;
    }
  });
});
server.listen(PORT, () => console.log(`Server listening on ${PORT}`));
