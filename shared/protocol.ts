import type { ClientEvent, ServerEvent } from "./types.ts";

export type ClientEnvelope =
  | { type: "CREATE_ROOM"; name: string; avatarColor: string }
  | { type: "JOIN_ROOM"; roomCode: string; name: string; avatarColor: string; sessionToken?: string }
  | { type: "RECONNECT"; roomCode: string; reconnectToken: string }
  | { type: "GAME_EVENT"; event: ClientEvent }
  | { type: "PING" };

export type ServerEnvelope =
  | { type: "ROOM_JOINED"; roomCode: string; playerId: string; reconnectToken: string }
  | ServerEvent
  | { type: "PONG" };

export function parseEnvelope(raw: string): ClientEnvelope | null {
  try {
    const v = JSON.parse(raw);
    if (typeof v !== "object" || v === null || typeof v.type !== "string") return null;
    return v as ClientEnvelope;
  } catch {
    return null;
  }
}
