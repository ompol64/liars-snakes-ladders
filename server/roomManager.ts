import {
  addPlayerToLobby,
  advanceAfterResolve,
  applyRoll,
  applyTimeout,
  callCap,
  createLobby,
  declareRoll,
  passChallenge,
  projectStateForPlayer,
  removePlayerFromLobby,
  returnToLobby,
  startGame,
  updateLobbySettings,
} from "../shared/engine.ts";
import { botDecideCap, botDecideClaim, botDelayMs, pickBotQuip } from "../shared/bots.ts";
import type { BotPersona, ClientEvent, PlayerPublic, ServerEvent, ServerState } from "../shared/types.ts";

export interface SocketLike {
  readyState: number;
  send(data: string): void;
}

interface ClientRecord {
  ws: SocketLike;
  playerId: string;
  roomCode: string;
  reconnectToken: string;
}

interface RoomTimers {
  phase: ReturnType<typeof setTimeout> | null;
  bots: ReturnType<typeof setTimeout>[];
}

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const VALID_PERSONAS: BotPersona[] = ["greedy", "paranoid", "chaos"];
const REACTION_EMOJIS = ["🧢", "💀", "🔥", "😂"];
const HOST_COLOR = "#a78bfa";
const AVATAR_COLORS: string[] = [
  "#a78bfa", // violet
  "#f59e0b", // amber
  "#34d399", // emerald
  "#f472b6", // pink
  "#60a5fa", // blue
  "#fb7185", // rose
  "#facc15", // yellow
  "#22d3ee", // cyan
];
const MAX_PLAYERS = 8;
const OPEN = 1;

function randId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

function genCode(): string {
  let code = "";
  for (let i = 0; i < 5; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

function sanitizeName(name: string): string {
  const cleaned = name.replace(/\s+/g, " ").trim().slice(0, 20);
  return cleaned.length > 0 ? cleaned : "Player";
}

function sanitizeColor(color: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(color.trim()) ? color.trim() : "#7c3aed";
}

function safeSend(ws: SocketLike, payload: string): void {
  if (ws.readyState !== OPEN) return;
  try {
    ws.send(payload);
  } catch {
    // Socket may have closed between readyState check and send
  }
}

export class RoomManager {
  rooms = new Map<string, ServerState>();
  clients = new Map<string, ClientRecord>();
  private wsToPlayer = new Map<SocketLike, string>();
  private timers = new Map<string, RoomTimers>();
  private cleanupTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private graceMs: number;

  constructor(options?: { graceMs?: number }) {
    this.graceMs = options?.graceMs ?? 120_000;
  }

  getPlayerId(ws: SocketLike): string | null {
    return this.wsToPlayer.get(ws) ?? null;
  }

  createRoom(
    ws: SocketLike,
    rawName: string,
    rawColor: string,
  ): { roomCode: string; playerId: string; token: string } {
    let roomCode = genCode();
    while (this.rooms.has(roomCode)) roomCode = genCode();

    const playerId = randId("p");
    const token = randId("tok") + randId("s");
    const host: PlayerPublic = {
      id: playerId,
      name: sanitizeName(rawName),
      avatarColor: HOST_COLOR,
      isBot: false,
      position: 1,
      hasShield: false,
      connected: true,
      isHost: true,
    };

    const state = addPlayerToLobby(createLobby(roomCode), host);
    this.rooms.set(roomCode, state);
    this.clients.set(playerId, { ws, playerId, roomCode, reconnectToken: token });
    this.wsToPlayer.set(ws, playerId);
    return { roomCode, playerId, token };
  }

  joinRoom(
    ws: SocketLike,
    rawCode: string,
    rawName: string,
    rawColor: string,
  ): { ok: boolean; error?: string; roomCode?: string; playerId?: string; token?: string } {
    const roomCode = normalizeCode(rawCode);
    const state = this.rooms.get(roomCode);
    if (!state) return { ok: false, error: "Room not found." };
    if (state.phase !== "LOBBY") return { ok: false, error: "Game already in progress." };
    if (state.players.length >= MAX_PLAYERS) return { ok: false, error: "Room is full (8/8)." };

    const playerId = randId("p");
    const token = randId("tok") + randId("s");
    const player: PlayerPublic = {
      id: playerId,
      name: sanitizeName(rawName),
      avatarColor: sanitizeColor(rawColor),
      isBot: false,
      position: 1,
      hasShield: false,
      connected: true,
      isHost: false,
    };

    this.rooms.set(roomCode, addPlayerToLobby(state, player));
    this.clients.set(playerId, { ws, playerId, roomCode, reconnectToken: token });
    this.wsToPlayer.set(ws, playerId);
    this.cancelCleanup(roomCode);
    return { ok: true, roomCode, playerId, token };
  }

  reconnect(
    ws: SocketLike,
    rawCode: string,
    token: string,
  ): { ok: boolean; error?: string; roomCode?: string; playerId?: string } {
    const roomCode = normalizeCode(rawCode);
    if (!this.rooms.has(roomCode)) {
      return { ok: false, error: "Room expired or not found." };
    }
    for (const [playerId, client] of this.clients) {
      if (client.roomCode !== roomCode || client.reconnectToken !== token) continue;
      if (client.ws !== ws) this.wsToPlayer.delete(client.ws);
      client.ws = ws;
      this.wsToPlayer.set(ws, playerId);
      this.cancelCleanup(roomCode);

      const state = this.rooms.get(roomCode);
      if (state) {
        const players = state.players.map((p) => (p.id === playerId ? { ...p, connected: true } : p));
        this.rooms.set(roomCode, { ...state, players });
      }
      return { ok: true, roomCode, playerId };
    }
    return { ok: false, error: "Invalid reconnect token." };
  }

  handleDisconnect(ws: SocketLike): void {
    const playerId = this.wsToPlayer.get(ws);
    if (!playerId) return;
    this.wsToPlayer.delete(ws);

    const client = this.clients.get(playerId);
    if (!client || client.ws !== ws) return;

    const state = this.rooms.get(client.roomCode);
    if (!state) return;

    const leaving = state.players.find((p) => p.id === playerId);
    if (!leaving) return;

    let players = state.players.map((p) => (p.id === playerId ? { ...p, connected: false } : p));
    if (leaving.isHost) {
      const nextHost = players.find((p) => !p.isBot && p.connected && p.id !== playerId);
      if (nextHost) {
        players = players.map((p) => ({ ...p, isHost: p.id === nextHost.id }));
      }
    }

    const updated: ServerState = { ...state, players };
    this.rooms.set(client.roomCode, updated);
    this.broadcast(client.roomCode);

    const anyConnectedHuman = players.some((p) => !p.isBot && p.connected);
    if (!anyConnectedHuman) {
      this.scheduleCleanup(client.roomCode);
    }
  }

  handleEvent(playerId: string, ev: ClientEvent): void {
    const client = this.clients.get(playerId);
    if (!client) return;
    const { roomCode } = client;
    const state = this.rooms.get(roomCode);
    if (!state) return;
    const player = state.players.find((p) => p.id === playerId);
    if (!player) return;

    if (ev.type === "SEND_REACTION") {
      const emoji = typeof ev.emoji === "string" ? ev.emoji.trim().slice(0, 8) : "";
      if (!emoji) return;
      const targetId = typeof ev.targetPlayerId === "string" ? ev.targetPlayerId : state.turn.playerId;
      this.emitEvent(roomCode, {
        type: "REACTION_BROADCAST",
        fromId: playerId,
        targetId,
        emoji,
        id: randId("rx"),
      });
      return;
    }

    let next = state;
    let shouldReschedule = false;
    let checkPassResolve = false;

    switch (ev.type) {
      case "UPDATE_SETTINGS":
        if (
          player.isHost &&
          state.phase === "LOBBY" &&
          (ev.boardSize === 64 || ev.boardSize === 100) &&
          (ev.turnSpeed === "fast" || ev.turnSpeed === "relaxed")
        ) {
          next = updateLobbySettings(state, ev.boardSize, ev.turnSpeed);
        }
        break;
      case "ADD_BOT": {
        if (
          !player.isHost ||
          state.phase !== "LOBBY" ||
          state.players.length >= MAX_PLAYERS ||
          !VALID_PERSONAS.includes(ev.persona)
        ) {
          break;
        }
        const id = randId("bot");
        const name =
          ev.persona === "greedy"
            ? "Greedy Greg"
            : ev.persona === "paranoid"
              ? "Paranoid Priya"
              : "Chaos Kai";
        const avatarColor =
          ev.persona === "greedy"
            ? "#f59e0b"
            : ev.persona === "paranoid"
              ? "#10b981"
              : "#f43f5e";
        const bot: PlayerPublic = {
          id,
          name,
          avatarColor,
          isBot: true,
          botPersona: ev.persona,
          position: 1,
          hasShield: false,
          connected: true,
          isHost: false,
        };
        next = addPlayerToLobby(state, bot);
        break;
      }
      case "REMOVE_PLAYER": {
        if (!player.isHost || state.phase !== "LOBBY" || ev.targetId === playerId) break;
        next = removePlayerFromLobby(state, ev.targetId);
        const removedClient = this.clients.get(ev.targetId);
        if (removedClient) {
          this.wsToPlayer.delete(removedClient.ws);
          this.clients.delete(ev.targetId);
        }
        break;
      }
      case "START_GAME":
        if (player.isHost && state.phase === "LOBBY" && state.players.length >= 2) {
          next = startGame(state);
          shouldReschedule = next !== state;
        }
        break;
      case "REMATCH":
        if (player.isHost && state.phase === "GAME_OVER" && state.players.length >= 2) {
          next = startGame(returnToLobby(state));
          shouldReschedule = true;
        }
        break;
      case "RETURN_TO_LOBBY":
        if (player.isHost) {
          next = returnToLobby(state);
          this.clearRoomTimers(roomCode);
        }
        break;
      case "ROLL_DIE":
        if (state.phase === "ROLLING" && state.turn.playerId === playerId) {
          const roll = 1 + Math.floor(Math.random() * 6);
          next = applyRoll(state, playerId, roll);
          shouldReschedule = next !== state;
        }
        break;
      case "DECLARE_ROLL":
        if (
          state.phase === "DECLARING" &&
          state.turn.playerId === playerId &&
          Number.isInteger(ev.claimedRoll) &&
          ev.claimedRoll >= 1 &&
          ev.claimedRoll <= 6
        ) {
          next = declareRoll(state, playerId, ev.claimedRoll);
          shouldReschedule = next !== state;
        }
        break;
      case "CALL_CAP":
        if (
          state.phase === "CHALLENGING" &&
          state.turn.playerId !== playerId &&
          state.turn.challengerId === null
        ) {
          next = callCap(state, playerId);
          shouldReschedule = next !== state;
        }
        break;
      case "PASS_CHALLENGE":
        if (
          state.phase === "CHALLENGING" &&
          state.turn.playerId !== playerId &&
          state.turn.challengerId === null &&
          !state.turn.passedPlayerIds.includes(playerId)
        ) {
          next = passChallenge(state, playerId);
          checkPassResolve = next !== state;
        }
        break;
    }

    if (next === state) return;
    this.rooms.set(roomCode, next);
    this.broadcast(roomCode);

    if (shouldReschedule) {
      this.reschedule(roomCode);
    } else if (checkPassResolve) {
      this.checkAllPassed(roomCode);
    }
  }

  broadcast(roomCode: string): void {
    const state = this.rooms.get(roomCode);
    if (!state) return;
    for (const [playerId, client] of this.clients) {
      if (client.roomCode !== roomCode) continue;
      const proj = projectStateForPlayer(state, playerId);
      safeSend(client.ws, JSON.stringify({ type: "STATE_SYNC", state: proj } satisfies ServerEvent));
    }
  }

  private emitEvent(roomCode: string, ev: ServerEvent): void {
    const payload = JSON.stringify(ev);
    for (const client of this.clients.values()) {
      if (client.roomCode !== roomCode) continue;
      safeSend(client.ws, payload);
    }
  }

  private checkAllPassed(roomCode: string): void {
    const state = this.rooms.get(roomCode);
    if (!state || state.phase !== "CHALLENGING" || state.turn.challengerId !== null) return;
    const others = state.players.filter((p) => p.id !== state.turn.playerId);
    const allPassed =
      others.length > 0 && others.every((p) => state.turn.passedPlayerIds.includes(p.id));
    if (!allPassed) return;

    this.rooms.set(roomCode, advanceAfterResolve(state));
    this.broadcast(roomCode);
    this.reschedule(roomCode);
  }

  private getRoomTimers(roomCode: string): RoomTimers {
    let entry = this.timers.get(roomCode);
    if (!entry) {
      entry = { phase: null, bots: [] };
      this.timers.set(roomCode, entry);
    }
    return entry;
  }

  private clearRoomTimers(roomCode: string): void {
    const entry = this.timers.get(roomCode);
    if (!entry) return;
    if (entry.phase) {
      clearTimeout(entry.phase);
      entry.phase = null;
    }
    for (const t of entry.bots) clearTimeout(t);
    entry.bots = [];
  }

  private reschedule(roomCode: string): void {
    this.clearRoomTimers(roomCode);
    const state = this.rooms.get(roomCode);
    if (!state || state.phase === "LOBBY" || state.phase === "GAME_OVER") {
      if (state?.phase === "GAME_OVER") this.scheduleBotReactions(roomCode);
      return;
    }

    const entry = this.getRoomTimers(roomCode);
    const delay = Math.max(0, state.turn.phaseEndsAt - Date.now());
    entry.phase = setTimeout(() => {
      const current = this.rooms.get(roomCode);
      if (!current || current.phase === "LOBBY" || current.phase === "GAME_OVER") return;
      this.rooms.set(roomCode, applyTimeout(current));
      this.broadcast(roomCode);
      this.reschedule(roomCode);
    }, delay);

    this.scheduleBots(roomCode);
  }

  private scheduleBotReactions(roomCode: string): void {
    const state = this.rooms.get(roomCode);
    if (!state) return;
    const entry = this.getRoomTimers(roomCode);
    for (const p of state.players) {
      if (!p.isBot || Math.random() > 0.35) continue;
      const emoji = REACTION_EMOJIS[Math.floor(Math.random() * REACTION_EMOJIS.length)];
      const t = setTimeout(() => {
        const cur = this.rooms.get(roomCode);
        if (!cur) return;
        this.emitEvent(roomCode, {
          type: "REACTION_BROADCAST",
          fromId: p.id,
          targetId: cur.turn.playerId,
          emoji,
          id: randId("rx"),
        });
      }, botDelayMs());
      entry.bots.push(t);
    }
  }

  private scheduleBots(roomCode: string): void {
    const state = this.rooms.get(roomCode);
    if (!state) return;
    const entry = this.getRoomTimers(roomCode);
    const { phase, turnNumber, turn } = state;

    if (phase === "RESOLVING") {
      this.scheduleBotReactions(roomCode);
    }

    const active = state.players.find((p) => p.id === turn.playerId);
    if (phase === "ROLLING" && active?.isBot) {
      const t = setTimeout(() => {
        const cur = this.rooms.get(roomCode);
        if (!cur || cur.phase !== "ROLLING" || cur.turnNumber !== turnNumber) return;
        if (cur.turn.playerId !== active.id) return;
        const roll = 1 + Math.floor(Math.random() * 6);
        this.rooms.set(roomCode, applyRoll(cur, active.id, roll));
        this.broadcast(roomCode);
        this.reschedule(roomCode);
      }, botDelayMs());
      entry.bots.push(t);
    }

    if (phase === "DECLARING" && active?.isBot && active.botPersona) {
      const persona = active.botPersona;
      const t = setTimeout(() => {
        const cur = this.rooms.get(roomCode);
        if (!cur || cur.phase !== "DECLARING" || cur.turnNumber !== turnNumber) return;
        if (cur.turn.playerId !== active.id) return;
        const honest = cur.turn.actualRoll ?? 1;
        const claimed = botDecideClaim(persona, honest, true);
        if (claimed !== honest) {
          this.emitEvent(roomCode, { type: "BOT_QUIP", botId: active.id, text: pickBotQuip(persona) });
        }
        this.rooms.set(roomCode, declareRoll(cur, active.id, claimed));
        this.broadcast(roomCode);
        this.reschedule(roomCode);
      }, botDelayMs());
      entry.bots.push(t);
    }

    if (phase === "CHALLENGING" && turn.challengerId === null) {
      for (const p of state.players) {
        if (!p.isBot || !p.botPersona || p.id === turn.playerId) continue;
        if (turn.passedPlayerIds.includes(p.id)) continue;
        const persona = p.botPersona;
        const t = setTimeout(() => {
          const cur = this.rooms.get(roomCode);
          if (
            !cur ||
            cur.phase !== "CHALLENGING" ||
            cur.turnNumber !== turnNumber ||
            cur.turn.challengerId !== null ||
            cur.turn.passedPlayerIds.includes(p.id)
          ) {
            return;
          }
          const claimed = cur.turn.claimedRoll ?? 1;
          if (botDecideCap(persona, claimed, cur.turn.isWinningClaim)) {
            this.rooms.set(roomCode, callCap(cur, p.id));
            this.emitEvent(roomCode, { type: "BOT_QUIP", botId: p.id, text: pickBotQuip(persona) });
            this.broadcast(roomCode);
            this.reschedule(roomCode);
          } else {
            this.rooms.set(roomCode, passChallenge(cur, p.id));
            this.emitEvent(roomCode, { type: "BOT_QUIP", botId: p.id, text: "pass" });
            this.broadcast(roomCode);
            this.checkAllPassed(roomCode);
          }
        }, botDelayMs());
        entry.bots.push(t);
      }
    }
  }

  private scheduleCleanup(roomCode: string): void {
    this.cancelCleanup(roomCode);
    const t = setTimeout(() => {
      const state = this.rooms.get(roomCode);
      if (!state) return;
      if (!state.players.some((p) => !p.isBot && p.connected)) {
        this.deleteRoom(roomCode);
      }
    }, this.graceMs);
    this.cleanupTimers.set(roomCode, t);
  }

  private cancelCleanup(roomCode: string): void {
    const t = this.cleanupTimers.get(roomCode);
    if (t) {
      clearTimeout(t);
      this.cleanupTimers.delete(roomCode);
    }
  }

  private deleteRoom(roomCode: string): void {
    this.clearRoomTimers(roomCode);
    this.timers.delete(roomCode);
    this.cancelCleanup(roomCode);
    this.rooms.delete(roomCode);
    for (const [playerId, client] of this.clients) {
      if (client.roomCode !== roomCode) continue;
      this.wsToPlayer.delete(client.ws);
      this.clients.delete(playerId);
    }
  }

  destroy(): void {
    for (const roomCode of [...this.timers.keys()]) {
      this.clearRoomTimers(roomCode);
    }
    for (const t of this.cleanupTimers.values()) clearTimeout(t);
    this.timers.clear();
    this.cleanupTimers.clear();
    this.rooms.clear();
    this.clients.clear();
    this.wsToPlayer.clear();
  }
}
