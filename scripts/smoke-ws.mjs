import assert from "node:assert/strict";
import WebSocket from "ws";

const PORT = Number(process.env.SMOKE_PORT || 18787);
const BASE = `http://127.0.0.1:${PORT}`;
const WS_URL = `ws://127.0.0.1:${PORT}/ws`;

async function waitForHealth() {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${BASE}/healthz`);
      if (r.ok) {
        const j = await r.json();
        assert.equal(j.ok, true);
        return j;
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("Server did not become healthy in time");
}

function connectClient(label) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(WS_URL);
    const messages = [];
    const waiters = [];

    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString());
      messages.push(msg);
      for (let i = waiters.length - 1; i >= 0; i--) {
        const w = waiters[i];
        if (w.pred(msg)) {
          clearTimeout(w.timer);
          waiters.splice(i, 1);
          w.resolve(msg);
        }
      }
    });

    const api = {
      label,
      ws,
      send(obj) {
        ws.send(JSON.stringify(obj));
      },
      waitFor(pred, desc, timeoutMs = 6000) {
        const hit = messages.find(pred);
        if (hit) {
          messages.splice(messages.indexOf(hit), 1);
          return Promise.resolve(hit);
        }
        return new Promise((res, rej) => {
          const timer = setTimeout(() => {
            const idx = waiters.indexOf(w);
            if (idx >= 0) waiters.splice(idx, 1);
            rej(new Error(`${label} timed out waiting for ${desc}`));
          }, timeoutMs);
          const w = { pred, resolve: res, timer };
          waiters.push(w);
        });
      },
      close() {
        ws.close();
      },
    };

    ws.once("open", () => resolve(api));
    ws.once("error", reject);
  });
}

const health = await waitForHealth();
console.log("healthz:", JSON.stringify(health));

const rootRes = await fetch(`${BASE}/`);
assert.equal(rootRes.status, 200);
assert.match(rootRes.headers.get("content-type") || "", /text\/html/);
const html = await rootRes.text();

const assetMatches = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
assert.ok(assetMatches.length >= 1, "Expected built assets referenced in index.html");
for (const asset of assetMatches) {
  const ar = await fetch(`${BASE}${asset}`);
  assert.equal(ar.status, 200, `Asset ${asset} failed`);
  const ct = ar.headers.get("content-type") || "";
  if (asset.endsWith(".js")) assert.match(ct, /javascript/);
  if (asset.endsWith(".css")) assert.match(ct, /text\/css/);
}
console.log("static assets verified:", assetMatches.length);

const travRes = await fetch(`${BASE}/..%2Fpackage.json`);
assert.ok(travRes.status === 403 || travRes.status === 404, `Unexpected traversal status ${travRes.status}`);

const alice = await connectClient("alice");
const bob = await connectClient("bob");

// Bogus room code error
bob.send({ type: "JOIN_ROOM", roomCode: "ZZZZZ", name: "Bob", avatarColor: "#f59e0b" });
const bogusErr = await bob.waitFor((m) => m.type === "ERROR", "bogus room ERROR");
console.log("bogus join error:", bogusErr.message);

// Create & join (lowercase to test normalization)
alice.send({ type: "CREATE_ROOM", name: "Alice", avatarColor: "#7c3aed" });
const aliceJoin = await alice.waitFor((m) => m.type === "ROOM_JOINED", "alice ROOM_JOINED");
await alice.waitFor((m) => m.type === "STATE_SYNC" && m.state.players.length === 1, "alice lobby 1");

bob.send({ type: "JOIN_ROOM", roomCode: aliceJoin.roomCode.toLowerCase(), name: "Bob", avatarColor: "#f59e0b" });
const bobJoin = await bob.waitFor((m) => m.type === "ROOM_JOINED", "bob ROOM_JOINED");
await bob.waitFor((m) => m.type === "STATE_SYNC" && m.state.players.length === 2, "bob lobby 2");

// Start game (host only)
alice.send({ type: "GAME_EVENT", event: { type: "START_GAME" } });
const startState = (await alice.waitFor((m) => m.type === "STATE_SYNC" && m.state.phase === "ROLLING", "alice ROLLING")).state;
await bob.waitFor((m) => m.type === "STATE_SYNC" && m.state.phase === "ROLLING", "bob ROLLING");

const rollerIsAlice = startState.turn.playerId === aliceJoin.playerId;
const roller = rollerIsAlice ? alice : bob;
const other = rollerIsAlice ? bob : alice;
const rollerId = rollerIsAlice ? aliceJoin.playerId : bobJoin.playerId;

// Roll & verify privacy
roller.send({ type: "GAME_EVENT", event: { type: "ROLL_DIE" } });
const rollerDecl = (await roller.waitFor((m) => m.type === "STATE_SYNC" && m.state.phase === "DECLARING", "roller DECLARING")).state;
const otherDecl = (await other.waitFor((m) => m.type === "STATE_SYNC" && m.state.phase === "DECLARING", "other DECLARING")).state;
assert.equal(typeof rollerDecl.turn.actualRoll, "number");
assert.equal(otherDecl.turn.actualRoll, undefined, "LEAK: opponent saw actualRoll during DECLARING");

// Bluff claim & verify privacy
const actual = rollerDecl.turn.actualRoll;
const claimed = actual === 6 ? 5 : 6;
roller.send({ type: "GAME_EVENT", event: { type: "DECLARE_ROLL", claimedRoll: claimed } });
const otherChal = (await other.waitFor((m) => m.type === "STATE_SYNC" && m.state.phase === "CHALLENGING", "other CHALLENGING")).state;
assert.equal(otherChal.turn.actualRoll, undefined, "LEAK: opponent saw actualRoll during CHALLENGING");

// Reaction broadcast
other.send({ type: "GAME_EVENT", event: { type: "SEND_REACTION", emoji: "🧢", targetPlayerId: rollerId } });
const rx = await roller.waitFor((m) => m.type === "REACTION_BROADCAST" && m.emoji === "🧢", "reaction broadcast");
assert.equal(rx.emoji, "🧢");

// CAP! -> REVEALING exposes actualRoll -> timeout advances past REVEALING
other.send({ type: "GAME_EVENT", event: { type: "CALL_CAP" } });
const reveal = (await other.waitFor((m) => m.type === "STATE_SYNC" && m.state.phase === "REVEALING", "other REVEALING")).state;
assert.equal(reveal.turn.actualRoll, actual);
assert.equal(reveal.turn.wasLie, true);
await other.waitFor((m) => m.type === "STATE_SYNC" && m.state.phase !== "REVEALING", "advance after REVEALING", 8000);
console.log("gameplay privacy + reaction + CAP + reveal timeout verified");

// Disconnect + reconnect token check
alice.close();
await bob.waitFor(
  (m) => m.type === "STATE_SYNC" && m.state.players.some((p) => p.id === aliceJoin.playerId && !p.connected),
  "alice disconnected",
);
const alice2 = await connectClient("alice2");
alice2.send({ type: "RECONNECT", roomCode: aliceJoin.roomCode, reconnectToken: aliceJoin.reconnectToken });
const reJoin = await alice2.waitFor((m) => m.type === "ROOM_JOINED", "alice2 ROOM_JOINED");
assert.equal(reJoin.playerId, aliceJoin.playerId);
await bob.waitFor(
  (m) => m.type === "STATE_SYNC" && m.state.players.some((p) => p.id === aliceJoin.playerId && p.connected),
  "alice reconnected",
);
console.log("disconnect + host reassignment + reconnect verified");

alice2.close();
bob.close();
console.log("SMOKE TEST PASSED");
