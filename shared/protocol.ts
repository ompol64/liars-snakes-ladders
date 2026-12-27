import type { ClientEvent, ServerEvent } from "./types.ts";

export type ClientEnvelope =
  | { type: "CREATE_ROOM"; name: string; avatarColor: string }
  | { type: "JOIN_ROOM"; roomCode: string; name: string; avatarColor: string }
  | { type: "RECONNECT"; roomCode: string; reconnectToken: string }
  | { type: "GAME_EVENT"; event: ClientEvent }
  | { type: "PING" };

export type ServerEnvelope =
  | { type: "ROOM_JOINED"; roomCode: string; playerId: string; reconnectToken: string }
  | ServerEvent
  | { type: "PONG" };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function parseEnvelope(raw: string): ClientEnvelope | null {
  try {
    const v: unknown = JSON.parse(raw);
    if (!isRecord(v) || typeof v.type !== "string") return null;

    switch (v.type) {
      case "PING":
        return { type: "PING" };
      case "CREATE_ROOM":
        if (typeof v.name !== "string" || typeof v.avatarColor !== "string") return null;
        return { type: "CREATE_ROOM", name: v.name, avatarColor: v.avatarColor };
      case "JOIN_ROOM":
        if (
          typeof v.roomCode !== "string" ||
          typeof v.name !== "string" ||
          typeof v.avatarColor !== "string"
        ) {
          return null;
        }
        return { type: "JOIN_ROOM", roomCode: v.roomCode, name: v.name, avatarColor: v.avatarColor };
      case "RECONNECT":
        if (typeof v.roomCode !== "string" || typeof v.reconnectToken !== "string") return null;
        return { type: "RECONNECT", roomCode: v.roomCode, reconnectToken: v.reconnectToken };
      case "GAME_EVENT":
        if (!isRecord(v.event) || typeof v.event.type !== "string") return null;
        return { type: "GAME_EVENT", event: v.event as ClientEvent };
      default:
        return null;
    }
  } catch {
    return null;
  }
}
