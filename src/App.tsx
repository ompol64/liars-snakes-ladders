import { useEffect, useRef, useState } from "react";
import { getLadderMap, getSnakeMap } from "../shared/boards";
import { computeLanding } from "../shared/engine";
import type { BoardSize, BotPersona, ClientStateProjection, TurnSpeed } from "../shared/types";
import {
  isMuted,
  playCap,
  playClaim,
  playFalseCap,
  playLadder,
  playLiarCaught,
  playPass,
  playReaction,
  playRoll,
  playShieldBlock,
  playSnake,
  playTick,
  playWin,
  toggleMuted,
  unlockAudio,
} from "./audio/sfx";
import ActionBar from "./components/ActionBar";
import BoardSVG from "./components/BoardSVG";
import ConfettiBurst from "./components/ConfettiBurst";
import Lobby from "./components/Lobby";
import RevealOverlay from "./components/RevealOverlay";
import { LocalTransport, type GameTransport } from "./net/transport";
import { WsTransport, type ConnectionStatus } from "./net/wsTransport";

const AVATAR_COLORS = ["#8b5cf6", "#f59e0b", "#10b981", "#f43f5e", "#3b82f6", "#ec4899"];
const NAME_KEY = "lsl_player_name";

interface FloatingReaction {
  id: string;
  emoji: string;
  fromId: string;
  offsetX: number;
}

interface Callout {
  id: number;
  text: string;
  tone: "crimson" | "cyan" | "emerald" | "amber";
}

function getInitialName(): string {
  try {
    return localStorage.getItem(NAME_KEY) || "Player";
  } catch {
    return "Player";
  }
}

function getInitialRoomParam(): string {
  try {
    const raw = new URLSearchParams(window.location.search).get("room") || "";
    return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  } catch {
    return "";
  }
}

export default function App() {
  const transportRef = useRef<GameTransport | null>(null);
  const cleanupTransportRef = useRef<(() => void) | null>(null);
  const prevRef = useRef<{
    phase: string;
    positions: Record<string, number>;
    shields: Record<string, boolean>;
    penaltyDrop: string | null;
    turnNumber: number;
    passedCount: number;
  } | null>(null);
  const reactionTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const quipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const calloutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [mode, setMode] = useState<"local" | "online">("local");
  const [state, setState] = useState<ClientStateProjection | null>(null);
  const [localPlayerId, setLocalPlayerId] = useState("human");
  const [pnpCurtain, setPnpCurtain] = useState<"roll" | "declare" | null>(null);
  const [curtainPlayerId, setCurtainPlayerId] = useState<string | null>(null);
  const [onlineStatus, setOnlineStatus] = useState<ConnectionStatus>("idle");
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [onlinePending, setOnlinePending] = useState(false);
  const [initialJoinCode] = useState(getInitialRoomParam);
  const [savedName, setSavedName] = useState(getInitialName);
  const [roomCodeLabel, setRoomCodeLabel] = useState("");

  const [selectedClaim, setSelectedClaim] = useState<number | null>(null);
  const [quip, setQuip] = useState<{ botId: string; text: string } | null>(null);
  const [muted, setMuted] = useState<boolean>(isMuted());
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [callout, setCallout] = useState<Callout | null>(null);
  const [shake, setShake] = useState(false);
  const [sparkleKey, setSparkleKey] = useState(0);
  const [ticker, setTicker] = useState("Welcome to the table — bluff wisely.");

  const showCallout = (text: string, tone: Callout["tone"]) => {
    if (calloutTimerRef.current) clearTimeout(calloutTimerRef.current);
    setCallout({ id: Date.now(), text, tone });
    calloutTimerRef.current = setTimeout(() => setCallout(null), 1600);
  };

  const detachTransport = () => {
    if (cleanupTransportRef.current) {
      cleanupTransportRef.current();
      cleanupTransportRef.current = null;
    }
    if (transportRef.current) {
      transportRef.current.destroy();
      transportRef.current = null;
    }
    prevRef.current = null;
  };

  const mountLocal = () => {
    detachTransport();
    const local = new LocalTransport();
    transportRef.current = local;
    setMode("local");
    setOnlineStatus("idle");
    setOnlinePending(false);
    setRoomCodeLabel("LOCAL");
    setLocalPlayerId(local.localPlayerId);
    setTicker("Solo table ready — bots are watching.");

    const unsub = local.onEvent((event) => {      if (event.type === "STATE_SYNC") {
        setState(event.state);
        setLocalPlayerId(local.localPlayerId);
      } else if (event.type === "BOT_QUIP") {
        setQuip({ botId: event.botId, text: event.text });
        if (quipTimerRef.current) clearTimeout(quipTimerRef.current);
        quipTimerRef.current = setTimeout(() => setQuip(null), 2400);
      } else if (event.type === "REACTION_BROADCAST") {
        const offsetX = Math.floor(Math.random() * 140 - 70);
        setReactions((r) => [...r, { id: event.id, emoji: event.emoji, fromId: event.fromId, offsetX }]);
        playReaction();
        const t = setTimeout(() => setReactions((r) => r.filter((x) => x.id !== event.id)), 1600);
        reactionTimersRef.current.push(t);
      }
    });
    cleanupTransportRef.current = unsub;
  };

  const mountWs = (setup: (ws: WsTransport) => void) => {
    detachTransport();
    const ws = new WsTransport();
    transportRef.current = ws;
    setMode("online");
    setOnlineError(null);
    setOnlinePending(true);
    setTicker("Connecting to live room…");

    const unsubStatus = ws.onStatus((s) => setOnlineStatus(s));
    const unsubError = ws.onError((msg) => {
      setOnlineError(msg);
      if (!ws.localPlayerId) {
        setTimeout(() => {
          if (transportRef.current === ws && !ws.localPlayerId) {
            mountLocal();
            setOnlineError(msg);
          }
        }, 0);
      }
    });
    const unsubEvent = ws.onEvent((event) => {
      if (event.type === "STATE_SYNC") {
        setState(event.state);
        setLocalPlayerId(ws.localPlayerId);
        setRoomCodeLabel(ws.roomCode || event.state.roomCode);
        setOnlinePending(false);
        setOnlineError(null);
      } else if (event.type === "BOT_QUIP") {
        setQuip({ botId: event.botId, text: event.text });
        if (quipTimerRef.current) clearTimeout(quipTimerRef.current);
        quipTimerRef.current = setTimeout(() => setQuip(null), 2400);
      } else if (event.type === "REACTION_BROADCAST") {
        const offsetX = Math.floor(Math.random() * 140 - 70);
        setReactions((r) => [...r, { id: event.id, emoji: event.emoji, fromId: event.fromId, offsetX }]);
        playReaction();
        const t = setTimeout(() => setReactions((r) => r.filter((x) => x.id !== event.id)), 1600);
        reactionTimersRef.current.push(t);
      }
    });

    cleanupTransportRef.current = () => {
      unsubStatus();
      unsubError();
      unsubEvent();
    };

    setup(ws);
  };

  useEffect(() => {
    const saved = WsTransport.getSavedSession();
    const shouldResume =
      saved && (!initialJoinCode || initialJoinCode === saved.roomCode);

    if (shouldResume) {
      mountWs((ws) => {
        ws.resumeSavedSession(saved);
      });
    } else if (!initialJoinCode) {
      mountLocal();
      const local = transportRef.current as LocalTransport;
      local.setTableMode("pass_and_play");
      local.send({ type: "REMOVE_PLAYER", targetId: "greg" });
      local.send({ type: "REMOVE_PLAYER", targetId: "priya" });
      local.send({ type: "REMOVE_PLAYER", targetId: "human" });
      local.addHumanPlayer("p1", "Player 1", AVATAR_COLORS[0]);
      local.addHumanPlayer("p2", "Player 2", AVATAR_COLORS[1]);
    } else {
      mountLocal();
    }

    return () => {
      if (quipTimerRef.current) clearTimeout(quipTimerRef.current);
      if (calloutTimerRef.current) clearTimeout(calloutTimerRef.current);
      for (const t of reactionTimersRef.current) clearTimeout(t);
      reactionTimersRef.current = [];
      detachTransport();
    };
  }, []);

  // Sound effects, live ticker, impact callouts & board shake on transitions
  useEffect(() => {
    if (!state) return;
    const prev = prevRef.current;
    const positions: Record<string, number> = {};
    const shields: Record<string, boolean> = {};
    state.players.forEach((p) => {
      positions[p.id] = p.position;
      shields[p.id] = p.hasShield;
    });

    const penaltyKey = state.turn.penaltyDrop
      ? `${state.turn.penaltyDrop.from}->${state.turn.penaltyDrop.to}`
      : null;
    const activeName = state.players.find((p) => p.id === state.turn.playerId)?.name ?? "Player";
    const challengerName = state.turn.challengerId
      ? (state.players.find((p) => p.id === state.turn.challengerId)?.name ?? "Challenger")
      : null;

    if (prev && prev.phase !== state.phase) {
      if (prev.phase === "ROLLING" && state.phase === "DECLARING") {
        playRoll();
        setTicker(`${activeName} rolled in secret…`);
      }
      if (prev.phase === "DECLARING" && state.phase === "CHALLENGING") {
        playClaim(state.turn.isWinningClaim);
        const target = state.turn.previewLanding ?? "";
        setTicker(
          state.turn.isWinningClaim
            ? `FINAL CAP! ${activeName} claims ${state.turn.claimedRoll} → #${target}!`
            : `${activeName} claimed ${state.turn.claimedRoll} → #${target}`,
        );
      }
      if (state.phase === "REVEALING") {
        playCap();
        setTicker(`${challengerName ?? "Someone"} called CAP on ${activeName}!`);
      }
      if (state.phase === "RESOLVING" && state.turn.penaltyDrop) {
        if (state.turn.penaltyDrop.reason === "LIAR_CAUGHT") {
          playLiarCaught();
          showCallout(`${state.turn.penaltyDrop.to - state.turn.penaltyDrop.from} LIAR!`, "crimson");
          setTicker(`${challengerName ?? "Table"} caught ${activeName} bluffing!`);
        } else {
          playFalseCap();
          showCallout(`${state.turn.penaltyDrop.to - state.turn.penaltyDrop.from} + SHIELD`, "cyan");
          setTicker(`${activeName} told the truth — Snake Shield earned!`);
        }
      }
      if (state.phase === "GAME_OVER") {
        playWin();
        const winner = state.players.find((p) => p.id === (state.receipt?.winnerId ?? state.winnerId));
        setTicker(`${winner?.name ?? "Champion"} claimed the crown!`);
      }
    }

    if (
      prev &&
      state.phase === "CHALLENGING" &&
      prev.phase === "CHALLENGING" &&
      prev.turnNumber === state.turnNumber &&
      state.turn.passedPlayerIds.length > prev.passedCount
    ) {
      playPass();
    }

    if (prev && !penaltyKey) {
      const ladderMap = getLadderMap(state.boardSize);
      const snakeMap = getSnakeMap(state.boardSize);
      for (const p of state.players) {
        const prevPos = prev.positions[p.id];
        const prevShield = prev.shields[p.id];
        if (prevShield && !p.hasShield) {
          playShieldBlock();
          showCallout("SHIELD BLOCKED!", "cyan");
          setTicker(`${p.name}'s Snake Shield blocked a bite!`);
          break;
        }
        if (prevPos !== undefined && prevPos !== p.position) {
          const hitLadder = [...ladderMap.entries()].some(([, to]) => p.position === to && p.position - prevPos > 6);
          const hitSnake = [...snakeMap.entries()].some(([, to]) => p.position === to && prevPos > to);
          if (hitLadder) {
            playLadder();
            setSparkleKey((k) => k + 1);
            showCallout("LADDER CLIMB!", "emerald");
            setTicker(`${p.name} climbed a ladder to #${p.position}!`);
          } else if (hitSnake) {
            playSnake();
            showCallout("SNAKE BITE!", "crimson");
            setTicker(`${p.name} slid down a snake to #${p.position}!`);
          }
        }
      }
    }

    if (prev && prev.penaltyDrop !== penaltyKey && penaltyKey) {
      setShake(true);
      setTimeout(() => setShake(false), 400);
    }

    prevRef.current = {
      phase: state.phase,
      positions,
      shields,
      penaltyDrop: penaltyKey,
      turnNumber: state.turnNumber,
      passedCount: state.turn.passedPlayerIds.length,
    };
  }, [state]);

  // Urgency woody clock tick in final 3s of CHALLENGING
  useEffect(() => {
    if (!state || state.phase !== "CHALLENGING") return;
    const id = setInterval(() => {
      const msLeft = state.turn.phaseEndsAt - Date.now();
      if (msLeft <= 3000 && msLeft > 0) playTick();
    }, 1000);
    return () => clearInterval(id);
  }, [state?.phase, state?.turn.phaseEndsAt]);

  // Sync default claim to actual secret roll for local player (local OR online)
  useEffect(() => {
    if (!state) return;
    if (
      state.phase === "DECLARING" &&
      state.turn.playerId === localPlayerId &&
      state.turn.actualRoll !== undefined
    ) {
      setSelectedClaim(state.turn.actualRoll);
    } else if (state.phase !== "DECLARING") {
      setSelectedClaim(null);
    }
  }, [state?.phase, state?.turnNumber, state?.turn.playerId, state?.turn.actualRoll, localPlayerId]);

  const rememberName = (n: string) => {
    const clean = n.trim().slice(0, 20) || "Player";
    setSavedName(clean);
    try {
      localStorage.setItem(NAME_KEY, clean);
    } catch {
      // Ignore storage errors
    }
    return clean;
  };

  const handleCreateRoom = (rawName: string) => {
    const cleanName = rememberName(rawName);
    const color = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
    mountWs((ws) => ws.createRoom(cleanName, color));
  };

  const handleJoinRoom = (code: string, rawName: string) => {
    const cleanName = rememberName(rawName);
    const color = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
    mountWs((ws) => ws.joinRoom(code, cleanName, color));
  };

  const handleLeaveRoom = () => {
    if (transportRef.current instanceof WsTransport) {
      transportRef.current.leaveRoom();
    } else {
      WsTransport.clearSavedSession();
    }
    if (window.location.search.includes("room=")) {
      window.history.replaceState({}, "", window.location.pathname);
    }
    mountLocal();
  };

  const send = transportRef.current;
  if (!state || !send) {
    return (
      <div className="h-dvh w-full lounge-bg text-slate-300 flex items-center justify-center font-bold">
        Loading table…
      </div>
    );
  }

  const activePlayer = state.players.find((p) => p.id === state.turn.playerId);
  const localPlayer = state.players.find((p) => p.id === localPlayerId);
  const leaderPos = Math.max(...state.players.map((p) => p.position));
  const ladderMap = getLadderMap(state.boardSize);
  const snakeMap = getSnakeMap(state.boardSize);

  let previewSquare: number | null = null;
  let previewType: "win" | "ladder" | "snake" | "bluff" | "honest" | null = null;

  if (state.phase === "DECLARING" && state.turn.playerId === localPlayerId && activePlayer) {
    const claim = selectedClaim ?? state.turn.actualRoll ?? null;
    if (claim !== null) {
      previewSquare = computeLanding(activePlayer.position, claim, state.boardSize);
      const isBluff = state.turn.actualRoll !== undefined && claim !== state.turn.actualRoll;
      if (previewSquare === state.boardSize) previewType = "win";
      else if (ladderMap.has(previewSquare)) previewType = "ladder";
      else if (snakeMap.has(previewSquare)) previewType = "snake";
      else previewType = isBluff ? "bluff" : "honest";
    }
  } else if (state.phase === "CHALLENGING") {
    previewSquare = state.turn.previewLanding;
    if (state.turn.isWinningClaim) previewType = "win";
    else if (previewSquare !== null && ladderMap.has(previewSquare)) previewType = "ladder";
    else if (previewSquare !== null && snakeMap.has(previewSquare)) previewType = "snake";
    else previewType = state.turn.wasLie ? "bluff" : "honest";
  }

  const quipPlayer = quip ? state.players.find((p) => p.id === quip.botId) : null;
  const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${roomCodeLabel || state.roomCode}`;
  const isFinalCap = state.phase === "CHALLENGING" && state.turn.isWinningClaim;

  return (
    <div
      className="h-dvh w-full lounge-bg text-slate-100 flex justify-center overflow-hidden"
      onPointerDown={() => unlockAudio()}
    >
      <div
        className={`relative h-full w-full max-w-md flex flex-col overflow-hidden bg-[#070b18]/55 border-x border-white/[0.06] shadow-[0_0_80px_rgba(0,0,0,0.75)] ${
          isFinalCap ? "final-cap-vignette" : ""
        }`}
      >
        <ConfettiBurst trigger={state.phase === "GAME_OVER"} mode="win" count={52} />

        {/* Pass & Play privacy curtain: reveal secret roll only to the acting human. */}
        {transportRef.current instanceof LocalTransport &&
          transportRef.current.isPassAndPlay() &&
          state &&
          state.phase === "DECLARING" &&
          (() => {
            const activeP = state.players.find((p) => p.id === state.turn.playerId);
            const needsCurtain = Boolean(
              activeP && !activeP.isBot && (pnpCurtain === "declare" || curtainPlayerId !== state.turn.playerId)
            );
            if (!needsCurtain || !activeP) return null;
            const parts = activeP.name.trim().split(/\s+/);
            const initials = parts.length >= 2 ? (parts[0][0] + parts[1][0]).toUpperCase() : activeP.name.slice(0, 2).toUpperCase();
            return (
              <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#070b18]">
                <div className="text-center px-6">
                  <div
                    className="w-16 h-16 rounded-full border-2 border-white/30 flex items-center justify-center mx-auto mb-4 text-xl font-black text-white shadow-[0_0_40px_rgba(255,255,255,0.12)]"
                    style={{ backgroundColor: activeP.avatarColor }}
                  >
                    {initials}
                  </div>
                  <div className="text-[11px] font-bold tracking-widest text-slate-400 uppercase mb-1">
                    Pass the device to
                  </div>
                  <div className="text-2xl font-black text-white mb-2">{activeP.name}</div>
                  <p className="text-xs text-slate-300 mb-5 max-w-xs mx-auto">
                    Everyone else look away before revealing the secret roll.
                  </p>
                  <button
                    onClick={() => {
                      setCurtainPlayerId(activeP.id);
                      setPnpCurtain(null);
                    }}
                    className="btn-tactile px-6 py-3 rounded-2xl bg-gradient-to-b from-amber-400 to-amber-500 border-b-4 border-amber-800 text-slate-950 font-black text-base tracking-wide shadow-[0_8px_22px_rgba(245,158,11,0.4)]"
                  >
                    Show My Roll
                  </button>
                </div>
              </div>
            );
          })()}

        {state.phase === "LOBBY" || onlinePending ? (
          <Lobby
            mode={mode}
            roomCode={roomCodeLabel || state.roomCode}
            inviteUrl={inviteUrl}
            localPlayerId={localPlayerId}
            onlineStatus={onlineStatus}
            onOnlineStatus={setOnlineStatus}
            onlineError={onlineError}
            onlinePending={onlinePending}
            initialJoinCode={initialJoinCode}
            savedName={savedName}
            boardSize={state.boardSize}
            turnSpeed={state.turnSpeed}
            players={state.players}
            onUpdateSettings={(bs: BoardSize, ts: TurnSpeed) =>
              send.send({ type: "UPDATE_SETTINGS", boardSize: bs, turnSpeed: ts })
            }
            onAddBot={(p: BotPersona) => send.send({ type: "ADD_BOT", persona: p })}
            onRenamePlayer={(id: string, name: string) =>
              transportRef.current instanceof LocalTransport
                ? transportRef.current.renamePlayer(id, name)
                : null
            }
            onRemovePlayer={(targetId: string) => send.send({ type: "REMOVE_PLAYER", targetId })}
            onRemoveBot={(botId: string) =>
              transportRef.current instanceof LocalTransport
                ? transportRef.current.removePassAndPlayBot(botId)
                : null
            }
            onConfigurePassAndPlay={(humans: number, bots: number) =>
              transportRef.current instanceof LocalTransport
                ? transportRef.current.configurePassAndPlay(humans, bots)
                : null
            }
            onStartPnp={() => {
              if (transportRef.current instanceof LocalTransport) {
                transportRef.current.setTableMode("pass_and_play");
                setRoomCodeLabel("PNP");
                setPnpCurtain(null);
                setCurtainPlayerId(null);
                setTicker("Pass & Play — pass the device, no peeking.");
                transportRef.current.send({ type: "START_GAME" });
              }
            }}
            onStart={() => {
              if (mode === "online") {
                send.send({ type: "START_GAME" });
              } else if (transportRef.current instanceof LocalTransport && transportRef.current.isPassAndPlay()) {
                send.send({ type: "START_GAME" });
              } else {
                send.send({ type: "START_GAME" });
              }
            }}
            onSwitchSolo={() => {
              const local = transportRef.current as LocalTransport;
              local.setTableMode("solo");
              ["greg", "priya", "p1", "p2"].forEach((id) => local.send({ type: "REMOVE_PLAYER", targetId: id }));
              local.addHumanPlayer("human", "You", AVATAR_COLORS[0]);
              local.addHumanPlayer("greg", "Greedy Greg", "#f59e0b");
              local.addHumanPlayer("priya", "Paranoid Priya", "#10b981");
            }}
            onSwitchPnp={() => {
              const local = transportRef.current as LocalTransport;
              local.setTableMode("pass_and_play");
              ["greg", "priya", "human"].forEach((id) => local.send({ type: "REMOVE_PLAYER", targetId: id }));
              local.addHumanPlayer("p1", "Player 1", AVATAR_COLORS[0]);
              local.addHumanPlayer("p2", "Player 2", AVATAR_COLORS[1]);
            }}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={handleJoinRoom}
            onLeaveRoom={handleLeaveRoom}
            onClearOnlineError={() => setOnlineError(null)}
          />
        ) : (
          <>
            <header className="safe-pt shrink-0 px-3 pb-2 bg-[#0a1024]/88 border-b border-white/10 backdrop-blur-md">
              <div className="flex items-center justify-between mb-1.5 gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-[11px] font-extrabold tracking-wider uppercase px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-amber-300">
                    {mode === "online"
                      ? `ROOM ${state.roomCode}`
                      : transportRef.current instanceof LocalTransport && transportRef.current.isPassAndPlay()
                        ? "PASS & PLAY"
                        : "SOLO"}
                  </span>
                  <span className="text-[11px] font-bold text-slate-400 truncate">
                    T{state.turnNumber} • {state.boardSize} sq
                  </span>
                </div>
                <button
                  onClick={() => setMuted(toggleMuted())}
                  aria-label={muted ? "Unmute sound" : "Mute sound"}
                  className="btn-tactile flex items-center justify-center w-8 h-7 rounded-full bg-white/[0.06] border border-white/10 text-slate-200 hover:text-white"
                >
                  {muted ? (
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                      <line x1="23" y1="9" x2="17" y2="15" />
                      <line x1="17" y1="9" x2="23" y2="15" />
                    </svg>
                  ) : (
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                    </svg>
                  )}
                </button>
              </div>

              <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {state.players.map((p) => {
                  const isTurn = p.id === state.turn.playerId && state.phase !== "GAME_OVER";
                  const isLeader = p.position === leaderPos && p.position > 1;
                  return (
                    <div
                      key={p.id}
                      className={`shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold transition ${
                        isTurn
                          ? "bg-amber-400/15 border-amber-300 text-white shadow-[0_0_12px_rgba(251,191,36,0.28)]"
                          : "bg-white/[0.04] border-white/10 text-slate-300"
                      }`}
                    >
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.avatarColor }} />
                      <span>{/^Player\s+\d+$/i.test(p.name.trim()) ? p.name.trim() : /^(Greedy|Paranoid|Chaos)\s+/i.test(p.name.trim()) ? p.name.trim().split(/\s+/)[1] : p.name.split(" ")[0]}</span>
                      {isLeader && (
                        <svg width="10" height="10" viewBox="0 0 24 24" fill="#fbbf24" aria-hidden="true">
                          <path d="M3 18L5 7l5 4 2-6 2 6 5-4 2 11z" />
                        </svg>
                      )}
                      <span className="text-slate-400 font-mono">#{p.position}</span>
                      {p.hasShield && (
                        <svg width="12" height="12" viewBox="0 0 24 24" className="text-cyan-300" aria-label="Snake Shield">
                          <path d="M12 2 L20 6 L20 13 C20 18 16 21 12 22 C8 21 4 18 4 13 L4 6 Z" fill="rgba(34,211,238,0.2)" stroke="currentColor" strokeWidth="2.2" />
                        </svg>
                      )}
                    </div>
                  );
                })}
              </div>
            </header>

            {/* 1-line live bluff ticker */}
            <div className="shrink-0 px-3 py-1 bg-white/[0.025] border-b border-white/[0.06] text-center">
              <p className="text-[11px] font-semibold text-slate-300/90 truncate">{ticker}</p>
            </div>

            <main className="relative flex-1 min-h-0 flex items-center justify-center p-2">
              <ConfettiBurst trigger={sparkleKey} mode="sparkle" count={16} />

              {quip && (
                <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-[#0f1630]/95 border border-amber-300/40 text-xs font-bold text-amber-200 shadow-lg whitespace-nowrap pointer-events-none">
                  {quipPlayer?.name ?? quip.botId}: &ldquo;{quip.text}&rdquo;
                </div>
              )}

              {callout && (
                <div
                  key={callout.id}
                  className={`callout-pop absolute top-1/2 left-1/2 z-30 px-4 py-1.5 rounded-full border font-black text-sm tracking-wide shadow-2xl pointer-events-none whitespace-nowrap ${
                    callout.tone === "crimson"
                      ? "bg-rose-950/95 border-rose-400 text-rose-100"
                      : callout.tone === "cyan"
                        ? "bg-cyan-950/95 border-cyan-300 text-cyan-100"
                        : callout.tone === "emerald"
                          ? "bg-emerald-950/95 border-emerald-400 text-emerald-100"
                          : "bg-amber-950/95 border-amber-300 text-amber-100"
                  }`}
                >
                  {callout.text}
                </div>
              )}

              {/* Floating reactions */}
              <div className="absolute inset-0 pointer-events-none overflow-hidden z-20">
                {reactions.map((r) => (
                  <div
                    key={r.id}
                    className="absolute bottom-3 left-1/2 float-up text-2xl drop-shadow-md"
                    style={{ ["--rx" as string]: `${r.offsetX}px` }}
                  >
                    {r.emoji}
                  </div>
                ))}
              </div>

              <div className={`relative flex items-center justify-center w-full h-full ${shake ? "board-shake" : ""}`}>
                <BoardSVG
                  boardSize={state.boardSize}
                  players={state.players}
                  activePlayerId={state.turn.playerId}
                  ghostSquare={previewSquare}
                  ghostType={previewType}
                  penaltyDrop={
                    state.phase === "REVEALING" || state.phase === "RESOLVING"
                      ? (state.turn.penaltyDrop ?? null)
                      : null
                  }
                />
                <RevealOverlay state={state} />
              </div>
            </main>

            {state.phase !== "GAME_OVER" && (
              <div className="shrink-0 flex justify-center gap-2 py-1.5 bg-[#0a1024]/70 border-t border-white/[0.07]">
                {["😂", "👀", "🔥", "🧢", "💀"].map((e) => (
                  <button
                    key={e}
                    onClick={() =>
                      send.send({
                        type: "SEND_REACTION",
                        emoji: e,
                        targetPlayerId: state.turn.challengerId ?? state.turn.playerId,
                      })
                    }
                    className="btn-tactile w-9 h-8 rounded-full bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-base leading-none flex items-center justify-center"
                    aria-label={`Send ${e} reaction`}
                  >
                    {e}
                  </button>
                ))}
              </div>
            )}

            <div className="shrink-0">
              <ActionBar
                state={
                  mode === "local" &&
                  transportRef.current instanceof LocalTransport &&
                  transportRef.current.isPassAndPlay() &&
                  state.phase === "DECLARING" &&
                  pnpCurtain !== "declare" &&
                  curtainPlayerId === state.turn.playerId &&
                  state.players.some((p) => p.id === state.turn.playerId && !p.isBot)
                    ? (transportRef.current.getPlayerView(state.turn.playerId) ?? state)
                    : state
                }
                localPlayerId={
                  mode === "local" &&
                  transportRef.current instanceof LocalTransport &&
                  transportRef.current.isPassAndPlay() &&
                  state.players.some((p) => p.id === state.turn.playerId && !p.isBot)
                    ? state.turn.playerId
                    : localPlayerId
                }
                selectedClaim={selectedClaim}
                onSelectClaim={setSelectedClaim}
                onRoll={() => {
                  setSelectedClaim(null);
                  if (transportRef.current instanceof LocalTransport && transportRef.current.isPassAndPlay()) {
                    const isBonus = state.turn.consecutiveSixes > 0;
                    send.send({ type: "ROLL_DIE" });
                    setCurtainPlayerId(state.turn.playerId);
                    setPnpCurtain(isBonus ? null : "declare");
                  } else {
                    send.send({ type: "ROLL_DIE" });
                  }
                }}
                onDeclare={(claimedRoll) => {
                  send.send({ type: "DECLARE_ROLL", claimedRoll });
                  setPnpCurtain(null);
                  setCurtainPlayerId(null);
                  setSelectedClaim(null);
                }}
                onCallCap={() => {
                  if (transportRef.current instanceof LocalTransport && transportRef.current.isPassAndPlay()) {
                    transportRef.current.callCapAs(localPlayerId);
                  } else {
                    send.send({ type: "CALL_CAP" });
                  }
                }}
                onPass={() => {
                  if (transportRef.current instanceof LocalTransport && transportRef.current.isPassAndPlay()) {
                    transportRef.current.passChallengeAs(localPlayerId);
                  } else {
                    send.send({ type: "PASS_CHALLENGE" });
                  }
                }}
                onRematch={() => send.send({ type: "REMATCH" })}
                onReturnLobby={() => {
                  if (mode === "online" && !localPlayer?.isHost) return;
                  send.send({ type: "RETURN_TO_LOBBY" });
                }}
                isOnline={mode === "online"}
                isHost={localPlayer?.isHost ?? true}
                isPassAndPlay={transportRef.current instanceof LocalTransport && transportRef.current.isPassAndPlay()}
                onCallCapAs={(playerId: string) => transportRef.current instanceof LocalTransport && transportRef.current.callCapAs(playerId)}
                onPassAs={(playerId: string) => transportRef.current instanceof LocalTransport && transportRef.current.passChallengeAs(playerId)}
                onPassAllHumans={() => transportRef.current instanceof LocalTransport && transportRef.current.passAllHumans()}
                timersPaused={transportRef.current instanceof LocalTransport && transportRef.current.isPassAndPlay()}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
