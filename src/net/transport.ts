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

/** Reserved recipient used for the shared pass-and-play screen. Secrets stay hidden. */
const SHARED_TABLE = "__SHARED_TABLE__";

export class LocalTransport implements GameTransport {
  localPlayerId = "human";
  state: ClientStateProjection | null = null;
  private listeners: Listener[] = [];
  private server: ServerState;
  private botTimers: ReturnType<typeof setTimeout>[] = [];
  private phaseTimer: ReturnType<typeof setTimeout> | null = null;
  /** "off" = no pass-and-play (solo/bots auto-timeout). "solo" = local solo table.
   *  "pass_and_play" = same-device table: humans act manually, secrets hidden on
   *  the shared screen, no auto timeouts on human turns. */
  private tableMode: "off" | "solo" | "pass_and_play" = "solo";
  private passAndPlayColors = [
    "#8b5cf6", "#e11d48", "#059669", "#2563eb", "#ea580c", "#db2777", "#65a30d", "#0d9488",
  ];
  private botPool: { name: string; persona: BotPersona }[] = [
    { name: "Greedy Greg", persona: "greedy" },
    { name: "Paranoid Priya", persona: "paranoid" },
    { name: "Chaos Kai", persona: "chaos" },
    { name: "Greedy Gabe", persona: "greedy" },
    { name: "Paranoid Pia", persona: "paranoid" },
    { name: "Chaos Cleo", persona: "chaos" },
  ];

  constructor() {
    this.server = createLobby("LOCAL");
    // default players
    const human: PlayerPublic = { id: "human", name: "You", avatarColor: "#7232e0", isBot: false, position: 1, hasShield: false, connected: true, isHost: true };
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

  /** Projection shown on the shared pass-and-play screen (secrets hidden during human turns). */
  private broadcast() {
    const recipient = this.tableMode === "pass_and_play" ? SHARED_TABLE : this.localPlayerId;
    const proj = projectStateForPlayer(this.server, recipient);
    this.state = proj;
    this.emit({ type: "STATE_SYNC", state: proj });
  }

  /** Projection for a single player (used by the privacy curtain to reveal a secret roll). */
  getPlayerView(playerId: string): ClientStateProjection | null {
    return projectStateForPlayer(this.server, playerId);
  }

  /** Configure the Pass & Play roster: `humanCount` humans (2–8), `botCount` bots (0 to 8-humanCount).
   *  Preserves typed human names and existing bots; truncates/appends as needed. */
  /** Enable / disable same-device pass-and-play mode. */
  setTableMode(mode: "off" | "solo" | "pass_and_play") {
    this.tableMode = mode;
    this.broadcast();
  }

  /** Configure the Pass & Play roster: `humanCount` humans (2–8), `botCount` bots (0 to 8-humanCount).
   *  Preserves typed human names and existing bots; truncates/appends with unused names & colors. */
  configurePassAndPlay(humanCount: number, botCount: number) {
    if (this.server.phase !== "LOBBY") return;
    const hc = Math.max(2, Math.min(8, Math.round(humanCount)));
    const maxBots = 8 - hc;
    const bc = Math.max(0, Math.min(maxBots, Math.round(botCount)));

    const existingHumans = this.server.players.filter((pl) => !pl.isBot);
    const newHumans: PlayerPublic[] = [];
    for (let i = 0; i < hc; i++) {
      const existing = existingHumans[i];
      const name = existing?.name?.trim() || `Player ${i + 1}`;
      const color = this.passAndPlayColors[i % this.passAndPlayColors.length];
      newHumans.push({
        id: `p${i + 1}`,
        name,
        avatarColor: color,
        isBot: false,
        position: 1,
        hasShield: false,
        connected: true,
        isHost: false,
      });
    }

    const existingBots = this.server.players.filter((pl) => pl.isBot);
    const newBots: PlayerPublic[] = existingBots.slice(0, bc).map((b) => ({ ...b }));
    const usedNames = new Set(newBots.map((b) => b.name));
    const usedColors = new Set([...newHumans, ...newBots].map((pl) => pl.avatarColor));

    while (newBots.length < bc) {
      const pick = this.botPool.find((entry) => !usedNames.has(entry.name)) ?? this.botPool[newBots.length % this.botPool.length];
      let name = pick.name;
      let suffix = 1;
      while (usedNames.has(name)) {
        name = `${pick.name} ${suffix++}`;
      }
      usedNames.add(name);
      const color = this.passAndPlayColors.find((c) => !usedColors.has(c)) ?? this.passAndPlayColors[(newHumans.length + newBots.length) % this.passAndPlayColors.length];
      usedColors.add(color);
      newBots.push({
        id: `bot${Math.random().toString(36).slice(2, 8)}`,
        name,
        avatarColor: color,
        isBot: true,
        botPersona: pick.persona,
        position: 1,
        hasShield: false,
        connected: true,
        isHost: false,
      });
    }

    let next = { ...this.server, players: [] as PlayerPublic[], stats: {} as typeof this.server.stats };
    for (const pl of [...newHumans, ...newBots]) {
      next = addPlayerToLobby(next, pl);
    }
    this.server = next;
    this.tableMode = "pass_and_play";
    this.broadcast();
  }

  /** Remove a single Pass & Play bot by ID (lobby only). */
  removePassAndPlayBot(botId: string) {
    if (this.server.phase !== "LOBBY") return;
    if (this.server.players.length <= 2) return;
    const target = this.server.players.find((pl) => pl.id === botId);
    if (!target || !target.isBot) return;
    const nextStats = { ...this.server.stats };
    delete nextStats[botId];
    this.server = {
      ...this.server,
      players: this.server.players.filter((pl) => pl.id !== botId),
      stats: nextStats,
    };
    this.broadcast();
  }

  isTableMode() { return this.tableMode !== "off"; }
  isPassAndPlay() { return this.tableMode === "pass_and_play"; }

  /** Add a human player to the lobby roster (pass-and-play). Lobby only, max 6. */
  addHumanPlayer(id: string, name: string, avatarColor: string) {
    if (this.server.phase !== "LOBBY") return;
    if (this.server.players.length >= 6) return;
    if (this.server.players.some(p => p.id === id)) return;
    const clean = name.trim().slice(0, 20) || "Player";
    const p: PlayerPublic = { id, name: clean, avatarColor, isBot: false, position: 1, hasShield: false, connected: true, isHost: false };
    this.server = addPlayerToLobby(this.server, p);
    this.broadcast();
  }

  /** Rename a player in the lobby. Lobby only. */
  renamePlayer(id: string, name: string) {
    if (this.server.phase !== "LOBBY") return;
    const clean = name.trim().slice(0, 20) || "Player";
    this.server = {
      ...this.server,
      players: this.server.players.map(p => p.id === id ? { ...p, name: clean } : p),
    };
    this.broadcast();
  }

  /** Let playerId call CAP during CHALLENGING (pass-and-play device hand-off). */
  callCapAs(playerId: string) {
    if (this.server.phase !== "CHALLENGING") return;
    this.server = callCap(this.server, playerId);
    this.broadcast();
    this.checkResolve();
  }

  /** Let playerId pass during CHALLENGING (pass-and-play device hand-off). */
  passChallengeAs(playerId: string) {
    if (this.server.phase !== "CHALLENGING") return;
    this.server = passChallenge(this.server, playerId);
    this.broadcast();
    this.checkResolve();
  }

  /** Every non-bot, non-active player passes the challenge. */
  passAllHumans() {
    if (this.server.phase !== "CHALLENGING") return;
    let s = this.server;
    for (const p of this.server.players) {
      if (p.isBot || p.id === s.turn.playerId) continue;
      if (s.turn.passedPlayerIds.includes(p.id)) continue;
      s = passChallenge(s, p.id);
    }
    this.server = s;
    this.broadcast();
    this.checkResolve();
  }

  private clearTimers() {
    if (this.phaseTimer) { clearTimeout(this.phaseTimer); this.phaseTimer = null; }
    for (const t of this.botTimers) clearTimeout(t);
    this.botTimers = [];
  }

  private schedulePhaseTimeout() {
    this.clearTimers();
    if (this.server.phase === "LOBBY" || this.server.phase === "GAME_OVER") return;
    // Auto-resolution phases always run on a timer.
    if (this.server.phase === "REVEALING" || this.server.phase === "RESOLVING") {
      const ms = this.server.turn.phaseEndsAt - Date.now();
      this.phaseTimer = setTimeout(() => {
        this.server = applyTimeout(this.server);
        this.broadcast();
        this.schedulePhaseTimeout();
        this.scheduleBots();
      }, Math.max(0, ms));
      return;
    }
    // Pass & Play: humans act manually during ROLLING / DECLARING / CHALLENGING.
    // Bots act via scheduleBots. No auto-timeout on human turns.
    if (this.tableMode === "pass_and_play") return;
    // Solo / bots: auto-timeout decision phases.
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

  private currentActor(): string {
    return this.tableMode === "pass_and_play" ? this.server.turn.playerId : this.localPlayerId;
  }

  private canAct(playerId: string): boolean {
    if (this.server.phase === "LOBBY" || this.server.phase === "GAME_OVER") return false;
    if (this.server.turn.playerId !== playerId) return false;
    if (this.tableMode === "pass_and_play") return !this.isBot(playerId); // humans act manually in pass-and-play
    return playerId === this.localPlayerId;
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
          const actor = this.currentActor();
          if (this.canAct(actor)) {
            const r = 1 + Math.floor(Math.random() * 6);
            this.server = applyRoll(this.server, actor, r);
          }
        }
        break;
      case "DECLARE_ROLL":
        if (this.server.phase === "DECLARING") {
          const actor = this.currentActor();
          if (this.canAct(actor)) {
            this.server = declareRoll(this.server, actor, ev.claimedRoll);
          }
        }
        break;
      case "CALL_CAP":
        if (this.server.phase === "CHALLENGING") {
          const actor = this.currentActor();
          if (this.canAct(actor)) {
            this.server = callCap(this.server, actor);
            this.checkResolve();
          }
        }
        break;
      case "PASS_CHALLENGE":
        if (this.server.phase === "CHALLENGING") {
          const actor = this.currentActor();
          if (this.canAct(actor)) {
            this.server = passChallenge(this.server, actor);
            this.checkResolve();
          }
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
