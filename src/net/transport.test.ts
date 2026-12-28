import { afterEach, describe, expect, it, vi } from "vitest";
import { LocalTransport } from "./transport.ts";

function removeDefaults(t: LocalTransport) {
  ["human", "greg", "priya"].forEach((id) => t.send({ type: "REMOVE_PLAYER", targetId: id }));
}

function setupTwoPlayerPnp(t: LocalTransport) {
  removeDefaults(t);
  t.addHumanPlayer("alice", "Alice", "#7c3aed");
  t.addHumanPlayer("bob", "Bob", "#f59e0b");
  t.setTableMode("pass_and_play");
  t.send({ type: "START_GAME" });
  return { alice: "alice", bob: "bob" };
}

describe("LocalTransport Pass & Play", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("caps roster at 6 players", () => {
    vi.useFakeTimers();
    const t = new LocalTransport();
    // default has 3 players (human + 2 bots)
    expect(t.state?.players.length).toBe(3);
    t.addHumanPlayer("p4", "P4", "#10b981");
    t.addHumanPlayer("p5", "P5", "#f43f5e");
    t.addHumanPlayer("p6", "P6", "#3b82f6"); // now 6
    t.addHumanPlayer("p7", "P7", "#ec4899"); // rejected
    expect(t.state?.players.length).toBe(6);
    t.destroy();
  });

  it("refuses to start with fewer than 2 players", () => {
    const t = new LocalTransport();
    removeDefaults(t);
    t.addHumanPlayer("only", "Only", "#7c3aed");
    expect(t.state?.players.length).toBe(1);
    const before = t.state;
    t.send({ type: "START_GAME" });
    expect(t.state).toStrictEqual(before); // unchanged
    expect(t.state?.phase).toBe("LOBBY");
    t.destroy();
  });

  it("renames players and persists the new name", () => {
    const t = new LocalTransport();
    t.renamePlayer("human", "Om");
    const alice = t.state?.players.find((p) => p.id === "human");
    expect(alice?.name).toBe("Om");
    // rename again
    t.renamePlayer("human", "Omar");
    expect(t.state?.players.find((p) => p.id === "human")?.name).toBe("Omar");
    t.destroy();
  });

  it("hides actualRoll on shared screen during DECLARING/CHALLENGING but reveals to active player", () => {
    vi.useFakeTimers();
    const t = new LocalTransport();
    setupTwoPlayerPnp(t);

    t.send({ type: "ROLL_DIE" }); // DECLARING
    // shared screen: no actualRoll during DECLARING
    expect(t.state?.phase).toBe("DECLARING");
    expect(t.state?.turn.actualRoll).toBeUndefined();
    expect(t.state?.turn.wasLie).toBeUndefined();

    // active player sees secret roll
    const rollerId = t.state!.turn.playerId;
    const activeView = t.getPlayerView(rollerId);
    expect(typeof activeView?.turn.actualRoll).toBe("number");

    // declare a bluff
    const actual = activeView!.turn.actualRoll!;
    const bluff = actual === 6 ? 5 : 6;
    t.send({ type: "DECLARE_ROLL", claimedRoll: bluff });
    expect(t.state?.phase).toBe("CHALLENGING");

    // shared screen still hides
    expect(t.state?.turn.actualRoll).toBeUndefined();
    expect(t.getPlayerView(rollerId)?.turn.actualRoll).toBe(actual);
    t.destroy();
  });

  it("callCapAs and passChallengeAs drive the challenge phase", () => {
    vi.useFakeTimers();
    const t = new LocalTransport();
    setupTwoPlayerPnp(t);

    t.send({ type: "ROLL_DIE" });
    const rollerId = t.state!.turn.playerId;
    const challengerId = rollerId === "alice" ? "bob" : "alice";

    const active = t.getPlayerView(rollerId)!;
    const actual = active.turn.actualRoll!;
    const bluff = actual === 6 ? 5 : 6;
    t.send({ type: "DECLARE_ROLL", claimedRoll: bluff }); // CHALLENGING
    expect(t.state?.phase).toBe("CHALLENGING");

    // challenger calls CAP
    t.callCapAs(challengerId);
    expect(t.state?.phase).toBe("REVEALING");
    // on shared screen the roll is now revealed
    expect(t.state?.turn.actualRoll).toBe(actual);
    expect(t.state?.turn.wasLie).toBe(true);
    t.destroy();
  });

  it("passAllHumans makes every human pass and advances past CHALLENGING", () => {
    vi.useFakeTimers();
    const t = new LocalTransport();
    setupTwoPlayerPnp(t);

    t.send({ type: "ROLL_DIE" });
    const rollerId = t.state!.turn.playerId;
    const active = t.getPlayerView(rollerId)!;
    const actual = active.turn.actualRoll!;
    const bluff = actual === 6 ? 5 : 6;
    t.send({ type: "DECLARE_ROLL", claimedRoll: bluff }); // CHALLENGING
    expect(t.state?.phase).toBe("CHALLENGING");

    t.passAllHumans();
    // both humans passed -> resolve immediately
    expect(t.state?.phase).not.toBe("CHALLENGING");
    t.destroy();
  });

  it("passes an unchallenged honest claim through resolve without auto-timeout hanging", () => {
    vi.useFakeTimers();
    const t = new LocalTransport();
    setupTwoPlayerPnp(t);

    t.send({ type: "ROLL_DIE" });
    const rollerId = t.state!.turn.playerId;
    const active = t.getPlayerView(rollerId)!;
    t.send({ type: "DECLARE_ROLL", claimedRoll: active.turn.actualRoll! }); // honest
    expect(t.state?.phase).toBe("CHALLENGING");

    // no auto-timeout in table mode: phase stays CHALLENGING until humans act
    vi.advanceTimersByTime(60_000);
    expect(t.state?.phase).toBe("CHALLENGING");

    t.passAllHumans();
    expect(t.state?.phase).not.toBe("CHALLENGING");
    t.destroy();
  });
});
