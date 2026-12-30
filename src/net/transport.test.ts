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

describe("Pass & Play 2–8 roster & per-bot removal", () => {
  type MiniState = {
    phase: string;
    players: { id: string; name: string; avatarColor: string; isBot: boolean; position: number }[];
  };
  function captureState(t: LocalTransport): () => MiniState {
    const box: { state: MiniState | null } = { state: null };
    t.onEvent((e) => {
      if (e.type === "STATE_SYNC") box.state = e.state;
    });
    return () => {
      if (!box.state) throw new Error("No STATE_SYNC received");
      return box.state;
    };
  }

  it("clamps humanCount to 2..8 and botCount to 0..(8 - humanCount)", () => {
    const t = new LocalTransport();
    const get = captureState(t);

    t.configurePassAndPlay(1, 0);
    expect(get().players.filter((p) => !p.isBot)).toHaveLength(2);
    expect(get().players.filter((p) => p.isBot)).toHaveLength(0);

    t.configurePassAndPlay(8, 0);
    expect(get().players).toHaveLength(8);
    expect(new Set(get().players.map((p) => p.avatarColor)).size).toBe(8);

    t.configurePassAndPlay(8, 2);
    expect(get().players.filter((p) => !p.isBot)).toHaveLength(8);
    expect(get().players.filter((p) => p.isBot)).toHaveLength(0);

    t.configurePassAndPlay(5, 5);
    expect(get().players.filter((p) => !p.isBot)).toHaveLength(5);
    expect(get().players.filter((p) => p.isBot)).toHaveLength(3);
  });

  it("removes only the specified bot, refuses human IDs, and re-adds without duplicates", () => {
    const t = new LocalTransport();
    const get = captureState(t);

    t.configurePassAndPlay(3, 3);
    const initialBots = get().players.filter((p) => p.isBot);
    const initialHumans = get().players.filter((p) => !p.isBot);
    const middleBot = initialBots[1];

    t.removePassAndPlayBot(initialHumans[0].id);
    expect(get().players).toHaveLength(6);

    t.removePassAndPlayBot(middleBot.id);
    const afterRemove = get().players.filter((p) => p.isBot);
    expect(afterRemove).toHaveLength(2);
    expect(afterRemove.map((b) => b.id)).not.toContain(middleBot.id);
    expect(afterRemove.map((b) => b.id)).toContain(initialBots[0].id);
    expect(afterRemove.map((b) => b.id)).toContain(initialBots[2].id);

    t.configurePassAndPlay(3, 3);
    const afterReAdd = get().players.filter((p) => p.isBot);
    expect(afterReAdd).toHaveLength(3);
    expect(new Set(afterReAdd.map((b) => b.name)).size).toBe(3);

    t.configurePassAndPlay(2, 1);
    const soleBot = get().players.find((p) => p.isBot)!;
    t.removePassAndPlayBot(soleBot.id);
    expect(get().players.filter((p) => p.isBot)).toHaveLength(0);
    expect(get().players.filter((p) => !p.isBot)).toHaveLength(2);
  });

  it("starts an 8-player Pass & Play match cleanly on square #1", () => {
    const t = new LocalTransport();
    const get = captureState(t);

    t.configurePassAndPlay(5, 3);
    expect(t.isPassAndPlay()).toBe(true);
    t.send({ type: "START_GAME" });
    expect(get().phase).toBe("ROLLING");
    expect(get().players).toHaveLength(8);
    expect(get().players.every((p) => p.position === 1)).toBe(true);
  });
});

describe("Pass & Play turn actor & secret reveal", () => {
  it("rolls, keeps shared actualRoll hidden, exposes actor roll via getPlayerView, and declares", () => {
    const t = new LocalTransport();
    let shared: any = null;
    t.onEvent((e) => {
      if (e.type === "STATE_SYNC") shared = e.state;
    });

    t.configurePassAndPlay(3, 1);
    t.send({ type: "START_GAME" });
    expect(shared.phase).toBe("ROLLING");
    expect(shared.turn.playerId).toBe("p1");

    t.send({ type: "ROLL_DIE" });
    expect(shared.phase).toBe("DECLARING");
    expect(shared.turn.actualRoll).toBeUndefined();

    const privateView = t.getPlayerView("p1");
    expect(privateView).not.toBeNull();
    expect(privateView!.turn.actualRoll).toBeGreaterThanOrEqual(1);
    expect(privateView!.turn.actualRoll).toBeLessThanOrEqual(6);

    t.send({ type: "DECLARE_ROLL", claimedRoll: privateView!.turn.actualRoll! });
    expect(shared.phase).toBe("CHALLENGING");
    expect(shared.turn.actualRoll).toBeUndefined();
  });
});
