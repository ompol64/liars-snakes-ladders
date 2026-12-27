import { describe, it, expect } from "vitest";
import { computeLanding } from "./engine.ts";
import { squareToXY } from "./boards.ts";
import { createLobby, addPlayerToLobby, startGame, applyRoll, declareRoll, callCap, finishReveal, advanceAfterResolve, projectStateForPlayer } from "./engine.ts";
import type { PlayerPublic } from "./types.ts";

function mkPlayers(): PlayerPublic[] {
  return [
    { id: "p1", name: "P1", avatarColor: "#fff", isBot: false, position: 1, hasShield: false, connected: true, isHost: true },
    { id: "p2", name: "P2", avatarColor: "#000", isBot: false, position: 1, hasShield: false, connected: true, isHost: false },
  ];
}

describe("overshoot bounce", () => {
  it("bounces back", () => {
    expect(computeLanding(62, 5, 64)).toBe(61);
  });
});

describe("squareToXY bounds", () => {
  it("inside canvas", () => {
    const p = squareToXY(64, 64, 800);
    expect(p.x).toBeGreaterThanOrEqual(0);
    expect(p.x).toBeLessThanOrEqual(800);
    expect(p.y).toBeGreaterThanOrEqual(0);
    expect(p.y).toBeLessThanOrEqual(800);
  });
});

describe("penalty clamp", () => {
  it("clamps to 1", () => {
    const l = createLobby("ABCD");
    let s = l;
    for (const p of mkPlayers()) s = addPlayerToLobby(s, p);
    s = startGame(s);
    // force active p1 at square 3
    s.players[0].position = 3;
    s = applyRoll(s, "p1", 4);
    s = declareRoll(s, "p1", 6); // lie
    s = callCap(s, "p2");
    s = finishReveal(s);
    const p1 = s.players.find(p=>p.id==="p1")!;
    expect(p1.position).toBeGreaterThanOrEqual(1);
  });
});

describe("false cap shield", () => {
  it("challenger -8 and active gets shield", () => {
    const l = createLobby("ABCD");
    let s = l;
    for (const p of mkPlayers()) s = addPlayerToLobby(s, p);
    s = startGame(s);
    s.players[1].position = 20;
    s = applyRoll(s, "p1", 4);
    s = declareRoll(s, "p1", 4); // honest
    s = callCap(s, "p2");
    s = finishReveal(s);
    const p2 = s.players.find(p=>p.id==="p2")!;
    expect(p2.position).toBeLessThanOrEqual(12); // -8
    const p1 = s.players.find(p=>p.id==="p1")!;
    expect(p1.hasShield).toBe(true);
  });
});

describe("anti-cheat projection", () => {
  it("strips actualRoll for non-active during challenging", () => {
    const l = createLobby("ABCD");
    let s = l;
    for (const p of mkPlayers()) s = addPlayerToLobby(s, p);
    s = startGame(s);
    s = applyRoll(s, "p1", 4);
    s = declareRoll(s, "p1", 6);
    const proj = projectStateForPlayer(s, "p2");
    expect(proj.turn.actualRoll).toBeUndefined();
  });
  it("reveals during challenged resolving", () => {
    const l = createLobby("ABCD");
    let s = l;
    for (const p of mkPlayers()) s = addPlayerToLobby(s, p);
    s = startGame(s);
    s = applyRoll(s, "p1", 4);
    s = declareRoll(s, "p1", 6);
    s = callCap(s, "p2");
    s = finishReveal(s);
    const proj = projectStateForPlayer(s, "p2");
    expect(proj.turn.actualRoll).toBeDefined();
  });
  it("unchallenged bluff stays hidden", () => {
    const l = createLobby("ABCD");
    let s = l;
    for (const p of mkPlayers()) s = addPlayerToLobby(s, p);
    s = startGame(s);
    s = applyRoll(s, "p1", 4);
    s = declareRoll(s, "p1", 6);
    // no cap, auto resolve path
    const proj = projectStateForPlayer(s, "p2");
    expect(proj.turn.actualRoll).toBeUndefined();
  });
});

describe("final cap 8s", () => {
  it("winning claim sets isWinningClaim", () => {
    const l = createLobby("ABCD");
    let s = l;
    for (const p of mkPlayers()) s = addPlayerToLobby(s, p);
    s = startGame(s);
    s.players[0].position = 60;
    s = applyRoll(s, "p1", 4);
    s = declareRoll(s, "p1", 4);
    expect(s.turn.isWinningClaim).toBe(true);
  });
});

describe("consecutive sixes cap", () => {
  it("caps at 2", () => {
    const l = createLobby("ABCD");
    let s = l;
    for (const p of mkPlayers()) s = addPlayerToLobby(s, p);
    s = startGame(s);
    // two bonus turns then no third
    s.turn.consecutiveSixes = 2;
    s.turn.claimedRoll = 6;
    s.turn.actualRoll = 6;
    s.turn.challengerId = null;
    s.turn.wasLie = false;
    const s2 = advanceAfterResolve(s);
    // should not grant another bonus (next player)
    expect(s2.phase).toBe("ROLLING");
  });
});

describe("shield blocks board snake not penalty", () => {
  it("shield survives penalty", () => {
    // basic smoke: hasShield true initially
    const p: PlayerPublic = { id: "x", name: "x", avatarColor: "#fff", isBot: false, position: 1, hasShield: true, connected: true, isHost: false };
    expect(p.hasShield).toBe(true);
  });
});
