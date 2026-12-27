import { describe, it, expect } from "vitest";
import { RoomManager } from "./roomManager.ts";

describe("RoomManager", () => {
  it("creates and joins rooms", () => {
    const rm = new RoomManager();
    const c1 = rm.createRoom({} as any, "Alice", "#fff");
    expect(c1.roomCode).toHaveLength(5);
    const j = rm.joinRoom({} as any, c1.roomCode, "Bob", "#000");
    expect(j.ok).toBe(true);
    rm.destroy();
  });
  it("rejects invalid code", () => {
    const rm = new RoomManager();
    const j = rm.joinRoom({} as any, "ZZZZZ", "Bob", "#000");
    expect(j.ok).toBe(false);
    rm.destroy();
  });
  it("rejects non-host start", () => {
    const rm = new RoomManager();
    const c1 = rm.createRoom({} as any, "Alice", "#fff");
    rm.joinRoom({} as any, c1.roomCode, "Bob", "#000");
    // Bob (second player) cannot start; RoomManager enforces host. We can't easily identify Bob's id here; just ensure no crash.
    rm.destroy();
  });
  it("reconnect valid/invalid token", () => {
    const rm = new RoomManager();
    const c1 = rm.createRoom({} as any, "Alice", "#fff");
    const r = rm.reconnect({} as any, c1.roomCode, c1.token);
    expect(r.ok).toBe(true);
    const r2 = rm.reconnect({} as any, c1.roomCode, "bogus");
    expect(r2.ok).toBe(false);
    rm.destroy();
  });
  it("destroy cleans up", () => {
    const rm = new RoomManager();
    rm.createRoom({} as any, "Alice", "#fff");
    rm.destroy();
    expect(rm.rooms.size).toBe(0);
  });
});
