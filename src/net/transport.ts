import type { BotPersona, ClientEvent, ServerEvent, ClientStateProjection, PlayerPublic } from "../../shared/types.ts";
import { createLobby, addPlayerToLobby, removePlayerFromLobby, updateLobbySettings, startGame, returnToLobby, applyRoll, declareRoll, callCap, passChallenge, advanceAfterResolve, applyTimeout, projectStateForPlayer } from "../../shared/engine.ts";
import { botDelayMs, botDecideClaim, botDecideCap, pickBotQuip } from "../../shared/bots.ts";
import type { ServerState } from "../../shared/types.ts";

export type Listener = (e: ServerEvent) => void;

export interface GameTransport {
  state: ClientStateProjection | null;
  localPlayerId: string;
  onEvent(cb: Listener): () => void;
  send(ev: ClientEvent): void;
  destroy(): void;
}

export class LocalTransport implements GameTransport {
  localPlayerId = "human";
  state: ClientStateProjection | null = null;
  private listeners: Listener[] = [];
  private server: ServerState;
  private botTimers: ReturnType<typeof setTimeout>[] = [];
  private phaseTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.server = createLobby("LOCAL");
    // default players
    const human: PlayerPublic = { id: "human", name: "You", avatarColor: "#7c3aed", isBot: false, position: 1, hasShield: false, connected: true, isHost: true };
    this.server = addPlayerToLobby(this.server, human);
    const greg: PlayerPublic = { id: "greg", name: "Greedy Greg", avatarColor: "#f59e0b", isBot: true, botPersona: "greedy", position: 1, hasShield: false, connected: true, isHost: false };
    this.server = addPlayerToLobby(this.server, greg);
    const priya: PlayerPublic = { id: "priya", name: "Paranoid Priya", avatarColor: "#10b981", isBot: true, botPersona: "paranoid", position: 1, hasShield: false, connected: true, isHost: false };
    this.server = addPlayerToLobby(this.server, priya);
    this.broadcast();
  }

    onEvent(cb: Listener): () => void {
    this.listeners.push(cb);
    if (this.state) {
      cb({ type: "STATE_SYNC", state: this.state });
    }
    return () => { this.listeners = this.listeners.filter(l => l !== cb); };
  }


  private emit(e: ServerEvent) { for (const l of this.listeners) l(e); }

  private broadcast() {
    const proj = projectStateForPlayer(this.server, this.localPlayerId);
    this.state = proj;
    this.emit({ type: "STATE_SYNC", state: proj });
  }

  private clearTimers() {
    if (this.phaseTimer) { clearTimeout(this.phaseTimer); this.phaseTimer = null; }
    for (const t of this.botTimers) clearTimeout(t);
    this.botTimers = [];
  }

  private schedulePhaseTimeout() {
    this.clearTimers();
    if (this.server.phase === "LOBBY" || this.server.phase === "GAME_OVER") return;
    const ms = this.server.turn.phaseEndsAt - Date.now();
    this.phaseTimer = setTimeout(() => {
      this.server = applyTimeout(this.server);
      this.broadcast();
      this.schedulePhaseTimeout();
      this.scheduleBots();
    }, Math.max(0, ms));
  }

  private scheduleBots() {
    if (this.server.phase === "RESOLVING" || this.server.phase === "GAME_OVER") {
      for (const p of this.server.players) {
        if (!this.isBot(p.id)) continue;
        if (Math.random() > 0.35) continue;
        const emojis = ["🧢","💀","🔥","😂"];
        const t = setTimeout(() => {
          this.emit({ type: "REACTION_BROADCAST", fromId: p.id, targetId: this.server.turn.playerId, emoji: emojis[Math.floor(Math.random()*emojis.length)], id: Math.random().toString(36).slice(2) });
        }, botDelayMs());
        this.botTimers.push(t);
      }
    }
    // bot rolling/declaring on bot turn
    const turn = this.server.turn;
    if (this.server.phase === "ROLLING" && this.isBot(turn.playerId)) {
      const delay = botDelayMs();
      const t = setTimeout(() => {
        const r = 1 + Math.floor(Math.random() * 6);
        this.server = applyRoll(this.server, turn.playerId, r);
        this.broadcast();
        this.schedulePhaseTimeout();
        this.scheduleBots();
      }, delay);
      this.botTimers.push(t);
    }
    if (this.server.phase === "DECLARING" && this.isBot(turn.playerId)) {
      const delay = botDelayMs();
      const t = setTimeout(() => {
        const honest = this.server.turn.actualRoll ?? 1;
        const persona = this.getBotPersona(turn.playerId)!;
        const claimed = botDecideClaim(persona, honest, true);
        if (claimed !== honest) this.emit({ type: "BOT_QUIP", botId: turn.playerId, text: pickBotQuip(persona) });
        this.server = declareRoll(this.server, turn.playerId, claimed);
        this.broadcast();
        this.schedulePhaseTimeout();
        this.scheduleBots();
      }, delay);
      this.botTimers.push(t);
    }
    // bots decide cap/pass during challenging (when human or bot declared)
    if (this.server.phase === "CHALLENGING") {
      for (const p of this.server.players) {
        if (p.id === turn.playerId) continue;
        if (!this.isBot(p.id)) continue;
        if (turn.passedPlayerIds.includes(p.id) || turn.challengerId === p.id) continue;
        if (turn.challengerId !== null) continue;
        const delay = botDelayMs();
        const t = setTimeout(() => {
          if (this.server.phase !== "CHALLENGING") return;
          const claimed = this.server.turn.claimedRoll ?? 1;
          const isWinning = this.server.turn.isWinningClaim;
          const persona = this.getBotPersona(p.id)!;
          if (botDecideCap(persona, claimed, isWinning)) {
            this.server = callCap(this.server, p.id);
            this.emit({ type: "BOT_QUIP", botId: p.id, text: pickBotQuip(persona) });
          } else {
            this.server = passChallenge(this.server, p.id);
            this.emit({ type: "BOT_QUIP", botId: p.id, text: "pass" });
          }
          this.broadcast();
          // if all passed or cap called, resolve
          this.checkResolve();
        }, delay);
        this.botTimers.push(t);
      }
    }
  }

  private checkResolve() {
    const t = this.server.turn;
    const others = this.server.players.filter(p => p.id !== t.playerId);
    const allPassed = others.every(p => t.passedPlayerIds.includes(p.id) || p.id === t.challengerId);
    if (t.challengerId !== null) {
      // callCap already entered REVEALING; let schedulePhaseTimeout handle finishReveal -> advanceAfterResolve
      this.clearTimers();
      this.broadcast();
      this.schedulePhaseTimeout();
      this.scheduleBots();
      return;
    }
    if (allPassed) {
      this.clearTimers();
      this.server = advanceAfterResolve(this.server);
      this.broadcast();
      this.schedulePhaseTimeout();
      this.scheduleBots();
    }
  }

  private isBot(id: string): boolean {
    return this.server.players.find(p => p.id === id)?.isBot ?? false;
  }
  private getBotPersona(id: string): BotPersona | null {
    return this.server.players.find(p => p.id === id)?.botPersona ?? null;
  }

  send(ev: ClientEvent): void {
    switch (ev.type) {
      case "UPDATE_SETTINGS":
        this.server = updateLobbySettings(this.server, ev.boardSize, ev.turnSpeed);
        break;
      case "ADD_BOT": {
        if (this.server.players.length >= 6) break;
        const id = "bot" + Math.random().toString(36).slice(2, 6);
        const persona = ev.persona;
        const name = persona === "greedy" ? "Greedy Greg" : persona === "paranoid" ? "Paranoid Priya" : "Chaos Kai";
        const color = persona === "greedy" ? "#f59e0b" : persona === "paranoid" ? "#10b981" : "#ef4444";
        const p: PlayerPublic = { id, name, avatarColor: color, isBot: true, botPersona: persona, position: 1, hasShield: false, connected: true, isHost: false };
        this.server = addPlayerToLobby(this.server, p);
        break;
      }
      case "REMOVE_PLAYER":
        this.server = removePlayerFromLobby(this.server, ev.targetId);
        break;
      case "START_GAME":
        this.server = startGame(this.server);
        break;
      case "REMATCH":
        this.server = startGame(returnToLobby(this.server));
        break;
      case "RETURN_TO_LOBBY":
        this.server = returnToLobby(this.server);
        break;
      case "ROLL_DIE":
        if (this.server.phase === "ROLLING") {
          const r = 1 + Math.floor(Math.random() * 6);
          this.server = applyRoll(this.server, this.localPlayerId, r);
        }
        break;
      case "DECLARE_ROLL":
        if (this.server.phase === "DECLARING") {
          this.server = declareRoll(this.server, this.localPlayerId, ev.claimedRoll);
        }
        break;
      case "CALL_CAP":
        if (this.server.phase === "CHALLENGING") {
          this.server = callCap(this.server, this.localPlayerId);
          this.checkResolve();
        }
        break;
      case "PASS_CHALLENGE":
        if (this.server.phase === "CHALLENGING") {
          this.server = passChallenge(this.server, this.localPlayerId);
          this.checkResolve();
        }
        break;
      case "SEND_REACTION":
        this.emit({ type: "REACTION_BROADCAST", fromId: this.localPlayerId, targetId: ev.targetPlayerId, emoji: ev.emoji, id: Math.random().toString(36).slice(2) });
        break;
    }
    this.broadcast();
    this.schedulePhaseTimeout();
    this.scheduleBots();
  }

  destroy() { this.clearTimers(); }
}
