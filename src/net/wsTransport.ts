import type { ClientEvent, ClientStateProjection } from "../../shared/types.ts";
import type { ClientEnvelope, ServerEnvelope } from "../../shared/protocol.ts";
import type { GameTransport, Listener } from "./transport.ts";

export type ConnectionStatus =
  | "idle"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "error"
  | "closed";

export interface SavedWsSession {
  roomCode: string;
  reconnectToken: string;
  playerId: string;
  name: string;
}

const SESSION_KEY = "lsl_session";

export class WsTransport implements GameTransport {
  localPlayerId = "";
  state: ClientStateProjection | null = null;
  roomCode = "";
  status: ConnectionStatus = "idle";

  private listeners: Listener[] = [];
  private statusListeners: ((status: ConnectionStatus) => void)[] = [];
  private errorListeners: ((message: string) => void)[] = [];
  private ws: WebSocket | null = null;
  private reconnectToken = "";
  private name = "";
  private backoff = 1000;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;
  private shouldReconnect = false;
  private queue: string[] = [];

  static getSavedSession(): SavedWsSession | null {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<SavedWsSession>;
      if (
        typeof parsed.roomCode === "string" &&
        typeof parsed.reconnectToken === "string" &&
        typeof parsed.playerId === "string"
      ) {
        return {
          roomCode: parsed.roomCode,
          reconnectToken: parsed.reconnectToken,
          playerId: parsed.playerId,
          name: typeof parsed.name === "string" ? parsed.name : "Player",
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  static clearSavedSession(): void {
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  private url(): string {
    const env = (import.meta as { env?: { VITE_WS_URL?: string } }).env?.VITE_WS_URL;
    if (env && env.trim().length > 0) return env.trim();
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    return `${proto}//${location.host}/ws`;
  }

  private setStatus(next: ConnectionStatus): void {
    this.status = next;
    for (const cb of this.statusListeners) cb(next);
  }

  private emitError(message: string): void {
    for (const cb of this.errorListeners) cb(message);
  }

  onStatus(cb: (status: ConnectionStatus) => void): () => void {
    this.statusListeners.push(cb);
    cb(this.status);
    return () => {
      this.statusListeners = this.statusListeners.filter((l) => l !== cb);
    };
  }

  onError(cb: (message: string) => void): () => void {
    this.errorListeners.push(cb);
    return () => {
      this.errorListeners = this.errorListeners.filter((l) => l !== cb);
    };
  }

  connect(): void {
    if (this.closed) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.setStatus(this.roomCode && this.reconnectToken ? "reconnecting" : "connecting");

    const ws = new WebSocket(this.url());
    this.ws = ws;

    ws.onopen = () => {
      if (this.closed || this.ws !== ws) return;
      this.backoff = 1000;
      this.setStatus("connected");
      if (this.shouldReconnect && this.roomCode && this.reconnectToken) {
        ws.send(
          JSON.stringify({
            type: "RECONNECT",
            roomCode: this.roomCode,
            reconnectToken: this.reconnectToken,
          } satisfies ClientEnvelope),
        );
      }
      while (this.queue.length > 0 && ws.readyState === WebSocket.OPEN) {
        const msg = this.queue.shift();
        if (msg) ws.send(msg);
      }
    };

    ws.onmessage = (ev) => {
      if (this.closed || this.ws !== ws) return;
      let msg: ServerEnvelope;
      try {
        msg = JSON.parse(String(ev.data)) as ServerEnvelope;
      } catch {
        return;
      }

      if (msg.type === "PONG") return;

      if (msg.type === "ROOM_JOINED") {
        this.localPlayerId = msg.playerId;
        this.roomCode = msg.roomCode;
        this.reconnectToken = msg.reconnectToken;
        this.shouldReconnect = true;
        try {
          sessionStorage.setItem(
            SESSION_KEY,
            JSON.stringify({
              roomCode: this.roomCode,
              reconnectToken: this.reconnectToken,
              playerId: this.localPlayerId,
              name: this.name,
            } satisfies SavedWsSession),
          );
        } catch {
          // Ignore storage errors
        }
        return;
      }

      if (msg.type === "ERROR") {
        this.emitError(msg.message);
        if (!this.localPlayerId) {
          this.shouldReconnect = false;
          WsTransport.clearSavedSession();
        }
      }

      if (msg.type === "STATE_SYNC") {
        this.state = msg.state;
      }

      for (const l of this.listeners) l(msg);
    };

    ws.onerror = () => {
      if (this.closed || this.ws !== ws) return;
      this.setStatus("error");
      this.emitError("Connection error — is the multiplayer server running?");
    };

    ws.onclose = () => {
      if (this.ws === ws) this.ws = null;
      if (this.closed) {
        this.setStatus("closed");
        return;
      }
      if (!this.shouldReconnect) {
        this.setStatus("error");
        return;
      }
      this.setStatus("reconnecting");
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null;
        this.connect();
      }, this.backoff);
      this.backoff = Math.min(this.backoff * 2, 16_000);
    };
  }

  private sendEnvelope(env: ClientEnvelope): void {
    if (this.closed) return;
    const raw = JSON.stringify(env);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(raw);
    } else {
      this.queue.push(raw);
      this.connect();
    }
  }

  createRoom(name: string, avatarColor: string): void {
    this.name = name;
    this.roomCode = "";
    this.reconnectToken = "";
    this.localPlayerId = "";
    this.shouldReconnect = false;
    this.queue = [];
    WsTransport.clearSavedSession();
    this.sendEnvelope({ type: "CREATE_ROOM", name, avatarColor });
  }

  joinRoom(roomCode: string, name: string, avatarColor: string): void {
    this.name = name;
    this.roomCode = "";
    this.reconnectToken = "";
    this.localPlayerId = "";
    this.shouldReconnect = false;
    this.queue = [];
    WsTransport.clearSavedSession();
    this.sendEnvelope({
      type: "JOIN_ROOM",
      roomCode: roomCode.trim().toUpperCase(),
      name,
      avatarColor,
    });
  }

  resumeSavedSession(session?: SavedWsSession): boolean {
    const saved = session ?? WsTransport.getSavedSession();
    if (!saved) return false;
    this.roomCode = saved.roomCode;
    this.reconnectToken = saved.reconnectToken;
    this.localPlayerId = saved.playerId;
    this.name = saved.name;
    this.shouldReconnect = true;
    this.connect();
    return true;
  }

  leaveRoom(): void {
    WsTransport.clearSavedSession();
    this.shouldReconnect = false;
    this.destroy();
  }

  onEvent(cb: Listener): () => void {
    this.listeners.push(cb);
    if (this.state) cb({ type: "STATE_SYNC", state: this.state });
    return () => {
      this.listeners = this.listeners.filter((l) => l !== cb);
    };
  }

  send(ev: ClientEvent): void {
    this.sendEnvelope({ type: "GAME_EVENT", event: ev });
  }

  destroy(): void {
    this.closed = true;
    this.queue = [];
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      ws.close();
    }
    this.setStatus("closed");
  }
}
