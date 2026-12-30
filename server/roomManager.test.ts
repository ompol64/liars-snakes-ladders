import { afterEach, describe, expect, it, vi } from "vitest";
import type { ServerEvent } from "../shared/types.ts";
import { RoomManager, type SocketLike } from "./roomManager.ts";

class MockSocket implements SocketLike {
  readyState = 1;
  messages: ServerEvent[] = [];
  send(data: string) {
    this.messages.push(JSON.parse(data) as ServerEvent);
  }
  lastState() {
    for (let i = this.messages.length - 1; i >= 0; i--) {
      const m = this.messages[i];
      if (m.type === "STATE_SYNC") return m.state;
    }
    return null;
  }
}

describe("RoomManager", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("creates and joins rooms with normalized unambiguous codes", () => {
    const rm = new RoomManager();
    const s1 = new MockSocket();
    const s2 = new MockSocket();
    const c1 = rm.createRoom(s1, "Alice", "#7c3aed");
    expect(c1.roomCode).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);

    const j = rm.joinRoom(s2, `  ${c1.roomCode.toLowerCase()} `, "Bob", "#f59e0b");
    expect(j.ok).toBe(true);
    expect(rm.rooms.get(c1.roomCode)?.players).toHaveLength(2);
    rm.destroy();
  });

  it("rejects invalid code, full room (max 8), and join after start", () => {
    const rm = new RoomManager();
    const host = new MockSocket();
    expect(rm.joinRoom(new MockSocket(), "ZZZZZ", "Bob", "#000000").ok).toBe(false);

    const c = rm.createRoom(host, "Host", "#7c3aed");
    for (let i = 0; i < 7; i++) {
      expect(rm.joinRoom(new MockSocket(), c.roomCode, `P${i}`, "#10b981").ok).toBe(true);
    }
    expect(rm.joinRoom(new MockSocket(), c.roomCode, "Extra", "#f43f5e").ok).toBe(false);

    rm.handleEvent(c.playerId, { type: "START_GAME" });
    expect(rm.joinRoom(new MockSocket(), c.roomCode, "Late", "#f43f5e").ok).toBe(false);
    rm.destroy();
  });

  it("rejects non-host START_GAME and UPDATE_SETTINGS", () => {
    const rm = new RoomManager();
    const sAlice = new MockSocket();
    const sBob = new MockSocket();
    const alice = rm.createRoom(sAlice, "Alice", "#7c3aed");
    const bob = rm.joinRoom(sBob, alice.roomCode, "Bob", "#f59e0b");

    rm.handleEvent(bob.playerId!, { type: "UPDATE_SETTINGS", boardSize: 100, turnSpeed: "fast" });
    expect(rm.rooms.get(alice.roomCode)?.boardSize).toBe(64);

    rm.handleEvent(bob.playerId!, { type: "START_GAME" });
    expect(rm.rooms.get(alice.roomCode)?.phase).toBe("LOBBY");
    rm.destroy();
  });

  it("hides actualRoll from opponents until REVEALING, blocks self-cap, and broadcasts reactions", () => {
    vi.useFakeTimers();
    const rm = new RoomManager();
    const sAlice = new MockSocket();
    const sBob = new MockSocket();
    const alice = rm.createRoom(sAlice, "Alice", "#7c3aed");
    const bob = rm.joinRoom(sBob, alice.roomCode, "Bob", "#f59e0b");
    const sockets = new Map([
      [alice.playerId, sAlice],
      [bob.playerId!, sBob],
    ]);

    rm.handleEvent(alice.playerId, { type: "START_GAME" });
    const rollerId = rm.rooms.get(alice.roomCode)!.turn.playerId;
    const otherId = rollerId === alice.playerId ? bob.playerId! : alice.playerId;
    const sRoller = sockets.get(rollerId)!;
    const sOther = sockets.get(otherId)!;

    rm.handleEvent(rollerId, { type: "ROLL_DIE" });
    expect(sRoller.lastState()?.phase).toBe("DECLARING");
    expect(typeof sRoller.lastState()?.turn.actualRoll).toBe("number");
    expect(sOther.lastState()?.turn.actualRoll).toBeUndefined();

    const actual = sRoller.lastState()!.turn.actualRoll!;
    const bluff = actual === 6 ? 5 : 6;
    rm.handleEvent(rollerId, { type: "DECLARE_ROLL", claimedRoll: bluff });
    expect(sOther.lastState()?.phase).toBe("CHALLENGING");
    expect(sOther.lastState()?.turn.actualRoll).toBeUndefined();

    // Reaction broadcast
    rm.handleEvent(otherId, { type: "SEND_REACTION", emoji: "🧢", targetPlayerId: rollerId });
    expect(sRoller.messages.some((m) => m.type === "REACTION_BROADCAST" && m.emoji === "🧢")).toBe(true);

    // Self-cap ignored
    rm.handleEvent(rollerId, { type: "CALL_CAP" });
    expect(rm.rooms.get(alice.roomCode)?.phase).toBe("CHALLENGING");

    // Opponent cap reveals actualRoll to both
    rm.handleEvent(otherId, { type: "CALL_CAP" });
    expect(sOther.lastState()?.phase).toBe("REVEALING");
    expect(sOther.lastState()?.turn.actualRoll).toBe(actual);
    expect(sOther.lastState()?.turn.wasLie).toBe(true);

    // Timeout advances REVEALING -> RESOLVING
    vi.advanceTimersByTime(5_000);
    expect(rm.rooms.get(alice.roomCode)?.phase).not.toBe("REVEALING");
    rm.destroy();
  });

  it("handles reconnect tokens, host reassignment on disconnect, and grace cleanup", () => {
    vi.useFakeTimers();
    const rm = new RoomManager({ graceMs: 10_000 });
    const sAlice = new MockSocket();
    const sBob = new MockSocket();
    const alice = rm.createRoom(sAlice, "Alice", "#7c3aed");
    const bob = rm.joinRoom(sBob, alice.roomCode, "Bob", "#f59e0b");

    expect(rm.reconnect(new MockSocket(), alice.roomCode, "bogus").ok).toBe(false);

    rm.handleDisconnect(sAlice);
    const afterLeave = rm.rooms.get(alice.roomCode)!;
    expect(afterLeave.players.find((p) => p.id === alice.playerId)?.connected).toBe(false);
    expect(afterLeave.players.find((p) => p.id === bob.playerId)?.isHost).toBe(true);

    const sAlice2 = new MockSocket();
    const re = rm.reconnect(sAlice2, alice.roomCode, alice.token);
    expect(re.ok).toBe(true);
    expect(rm.rooms.get(alice.roomCode)?.players.find((p) => p.id === alice.playerId)?.connected).toBe(true);

    // Everyone disconnects -> evicted after grace window
    rm.handleDisconnect(sAlice2);
    rm.handleDisconnect(sBob);
    vi.advanceTimersByTime(11_000);
    expect(rm.rooms.size).toBe(0);
    expect(rm.clients.size).toBe(0);
    rm.destroy();
  });

  it("allows up to 8 players, rejects 9th, and assigns distinct avatar colors", () => {
    const rm = new RoomManager();
    const host = new MockSocket();
    const c = rm.createRoom(host, "Host", "#7c3aed");
    const colors = new Set<string>();
    colors.add("#a78bfa"); // host color

    for (let i = 0; i < 7; i++) {
      const s = new MockSocket();
      const j = rm.joinRoom(s, c.roomCode, `P${i}`, `#${i.toString(16).padStart(6, "0")}`);
      expect(j.ok).toBe(true);
    }
    const state8 = rm.rooms.get(c.roomCode)!;
    expect(state8.players).toHaveLength(8);
    state8.players.forEach((p) => colors.add(p.avatarColor));
    expect(colors.size).toBe(8); // all distinct

    // 9th rejected
    expect(rm.joinRoom(new MockSocket(), c.roomCode, "Extra", "#000000").ok).toBe(false);
    rm.destroy();
  });

  it("hides actualRoll from non-active players during DECLARING and CHALLENGING", () => {
    vi.useFakeTimers();
    const rm = new RoomManager();
    const s1 = new MockSocket();
    const s2 = new MockSocket();
    const s3 = new MockSocket();
    const c1 = rm.createRoom(s1, "Alice", "#7c3aed");
    rm.joinRoom(s2, c1.roomCode, "Bob", "#f59e0b");
    rm.joinRoom(s3, c1.roomCode, "Carol", "#10b981");

    rm.handleEvent(c1.playerId, { type: "START_GAME" });
    const rollerId = rm.rooms.get(c1.roomCode)!.turn.playerId;
    const otherIds = [c1.playerId, rm.rooms.get(c1.roomCode)!.players.find((p) => p.id !== rollerId && p.id !== c1.playerId)!.id].filter((id) => id !== rollerId);
    const sRoller = rm.clients.get(rollerId)!.ws as MockSocket;
    const sOther = rm.clients.get(otherIds[0])!.ws as MockSocket;

    rm.handleEvent(rollerId, { type: "ROLL_DIE" });
    // Roller sees actualRoll
    expect(sRoller.lastState()?.turn.actualRoll).toBeDefined();
    // Others don't
    expect(sOther.lastState()?.turn.actualRoll).toBeUndefined();

    const actual = sRoller.lastState()!.turn.actualRoll!;
    const bluff = actual === 6 ? 5 : 6;
    rm.handleEvent(rollerId, { type: "DECLARE_ROLL", claimedRoll: bluff });

    // During CHALLENGING, non-challengers still don't see actualRoll
    expect(sOther.lastState()?.turn.actualRoll).toBeUndefined();

    rm.destroy();
    vi.useRealTimers();
  });

  it("starts game, completes a full turn (honest, no challenge), and allows rematch", () => {
    vi.useFakeTimers();
    const rm = new RoomManager();
    const s1 = new MockSocket();
    const s2 = new MockSocket();
    const c1 = rm.createRoom(s1, "Alice", "#7c3aed");
    const c2 = rm.joinRoom(s2, c1.roomCode, "Bob", "#f59e0b");

    rm.handleEvent(c1.playerId, { type: "START_GAME" });
    let state = rm.rooms.get(c1.roomCode)!;
    expect(state.phase).toBe("ROLLING");
    expect(state.turnNumber).toBe(1);

    // Alice rolls
    const aliceId = state.turn.playerId;
    const otherId = aliceId === c1.playerId ? c2.playerId! : c1.playerId;
    rm.handleEvent(aliceId, { type: "ROLL_DIE" });

    // Alice declares honestly
    const actual = (rm.clients.get(aliceId)!.ws as MockSocket).lastState()!.turn.actualRoll!;
    rm.handleEvent(aliceId, { type: "DECLARE_ROLL", claimedRoll: actual });

    // Bob passes - this should synchronously resolve the turn
    rm.handleEvent(otherId, { type: "PASS_CHALLENGE" });

    // Check turn advanced (no timer needed for pass resolution)
    state = rm.rooms.get(c1.roomCode)!;
    expect(state.turnNumber).toBe(2);

    // Test rematch: force GAME_OVER then rematch
    const winningState = {
      ...state,
      phase: "GAME_OVER" as const,
      winnerId: aliceId,
      receipt: { statsByPlayer: state.stats, pettiestMoment: "", winnerId: aliceId, totalTurns: state.turnNumber },
    };
    rm.rooms.set(c1.roomCode, winningState);

    // Host requests rematch
    rm.handleEvent(c1.playerId, { type: "REMATCH" });
    const rematched = rm.rooms.get(c1.roomCode)!;
    expect(rematched.phase).toBe("ROLLING");
    expect(rematched.turnNumber).toBe(1);
    expect(rematched.winnerId).toBeNull();

    rm.destroy();
    vi.useRealTimers();
  });
});
