import type { ClientEvent, ClientStateProjection } from "../../shared/types.ts";
import type { ClientEnvelope } from "../../shared/protocol.ts";
import type { GameTransport, Listener } from "./transport.ts";

export class WsTransport implements GameTransport {
  localPlayerId = "";
  state: ClientStateProjection | null = null;
  private listeners: Listener[] = [];
  private ws: WebSocket | null = null;
  private roomCode = "";
  private reconnectToken = "";
  private name = "";
  private backoff = 1000;
  private closed = false;

  constructor() {
    const saved = sessionStorage.getItem("lsl_session");
    if (saved) {
      try {
        const s = JSON.parse(saved);
        this.roomCode = s.roomCode; this.reconnectToken = s.reconnectToken;
        this.localPlayerId = s.playerId; this.name = s.name;
      } catch {}
    }
  }

  private url() {
    const env = (import.meta as any).env?.VITE_WS_URL;
    if (env) return env;
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    return `${proto}//${location.host}/ws`;
  }

  connect() {
    if (this.closed) return;
    this.ws = new WebSocket(this.url());
    this.ws.onopen = () => {
      this.backoff = 1000;
      if (this.roomCode && this.reconnectToken) {
        this.ws!.send(JSON.stringify({ type: "RECONNECT", roomCode: this.roomCode, reconnectToken: this.reconnectToken }));
      }
    };
    this.ws.onmessage = (ev) => {
      let msg: any;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.type === "ROOM_JOINED") {
        this.localPlayerId = msg.playerId;
        this.roomCode = msg.roomCode;
        this.reconnectToken = msg.reconnectToken;
        sessionStorage.setItem("lsl_session", JSON.stringify({ roomCode: this.roomCode, reconnectToken: this.reconnectToken, playerId: this.localPlayerId, name: this.name }));
      }
      if (msg.type === "STATE_SYNC") {
        this.state = msg.state;
      }
      for (const l of this.listeners) l(msg);
    };
    this.ws.onclose = () => {
      if (this.closed) return;
      setTimeout(() => this.connect(), this.backoff);
      this.backoff = Math.min(this.backoff * 2, 16000);
    };
  }

  onEvent(cb: Listener): () => void {
    this.listeners.push(cb);
    if (this.state) cb({ type: "STATE_SYNC", state: this.state });
    if (!this.ws) this.connect();
    return () => { this.listeners = this.listeners.filter((l) => l !== cb); };
  }

  send(ev: ClientEvent): void {
    if (!this.ws || this.ws.readyState !== 1) return;
    if ((ev as any).type === "JOIN_ROOM" || (ev as any).type === "CREATE_ROOM") {
      // handled via direct envelopes; map
    }
    let env: ClientEnvelope;
    if ((ev as any).type === "CREATE_ROOM") {
      env = { type: "CREATE_ROOM", name: (ev as any).name, avatarColor: (ev as any).avatarColor };
    } else if ((ev as any).type === "JOIN_ROOM") {
      env = { type: "JOIN_ROOM", roomCode: (ev as any).roomCode, name: (ev as any).name, avatarColor: (ev as any).avatarColor };
    } else {
      env = { type: "GAME_EVENT", event: ev };
    }
    this.ws.send(JSON.stringify(env));
  }

  destroy() { this.closed = true; this.ws?.close(); }
}
