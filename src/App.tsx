import { useEffect, useRef, useState } from "react";
import { computeLanding } from "../shared/engine";
import { getLadderMap, getSnakeMap } from "../shared/boards";
import type { BotPersona, ClientStateProjection, BoardSize, TurnSpeed } from "../shared/types";
import ActionBar from "./components/ActionBar";
import BoardSVG from "./components/BoardSVG";
import RevealOverlay from "./components/RevealOverlay";
import Lobby from "./components/Lobby";
import { LocalTransport } from "./net/transport";
import { unlockAudio, isMuted, toggleMuted } from "./audio/sfx";
import {
  playRoll, playClaim, playCap, playPass, playLiarCaught, playFalseCap,
  playLadder, playSnake, playShieldBlock, playWin, playTick, playReaction,
} from "./audio/sfx";

export default function App() {
  const transportRef = useRef<LocalTransport | null>(null);
  const [state, setState] = useState<ClientStateProjection | null>(null);
  const [selectedClaim, setSelectedClaim] = useState<number | null>(null);
  const [quip, setQuip] = useState<{ botId: string; text: string } | null>(null);
  const [muted, setMuted] = useState<boolean>(isMuted());
  const [reactions, setReactions] = useState<{ id: string; emoji: string; fromId: string }[]>([]);
  const [shake, setShake] = useState(false);

  const prevRef = useRef<{ phase: string; positions: Record<string, number>; penaltyDrop: string | null; turnNumber: number; passedCount: number } | null>(null);

  useEffect(() => {
    const transport = new LocalTransport();
    transportRef.current = transport;
    let quipTimer: ReturnType<typeof setTimeout> | null = null;
    let tickInterval: ReturnType<typeof setInterval> | null = null;

    const unsub = transport.onEvent((event) => {
      if (event.type === "STATE_SYNC") {
        setState(event.state);
      } else if (event.type === "BOT_QUIP") {
        setQuip({ botId: event.botId, text: event.text });
        if (quipTimer) clearTimeout(quipTimer);
        quipTimer = setTimeout(() => setQuip(null), 2400);
      } else if (event.type === "REACTION_BROADCAST") {
        setReactions((r) => [...r, { id: event.id, emoji: event.emoji, fromId: event.fromId }]);
        playReaction();
        setTimeout(() => setReactions((r) => r.filter((x) => x.id !== event.id)), 1600);
      }
    });

    return () => {
      if (quipTimer) clearTimeout(quipTimer);
      if (tickInterval) clearInterval(tickInterval);
      unsub();
      transport.destroy();
      transportRef.current = null;
    };
  }, []);

  // sound effects on transitions
  useEffect(() => {
    if (!state) return;
    const prev = prevRef.current;
    const positions: Record<string, number> = {};
    state.players.forEach((p) => (positions[p.id] = p.position));
    const penaltyKey = state.turn.penaltyDrop ? `${state.turn.penaltyDrop.from}->${state.turn.penaltyDrop.to}` : null;

    // phase transition sounds
    if (prev && prev.phase !== state.phase) {
      if (prev.phase === "ROLLING" && state.phase === "DECLARING") playRoll();
      if (prev.phase === "DECLARING" && state.phase === "CHALLENGING") playClaim(state.turn.isWinningClaim);
      if (state.phase === "REVEALING") playCap();
      if (state.phase === "RESOLVING" && state.turn.penaltyDrop) {
        if (state.turn.penaltyDrop.reason === "LIAR_CAUGHT") playLiarCaught();
        else playFalseCap();
      }
      if (state.phase === "GAME_OVER") playWin();
    }

    // passed count increase while staying in CHALLENGING on same turn
    if (prev && state.phase === "CHALLENGING" && prev.phase === "CHALLENGING" && prev.turnNumber === state.turnNumber) {
      if (state.turn.passedPlayerIds.length > prev.passedCount) {
        playPass();
      }
    }

    // position changes -> ladder/snake sounds (compare to prev positions)
    if (prev) {
      state.players.forEach((p) => {
        const prevPos = prev.positions[p.id];
        if (prevPos !== undefined && prevPos !== p.position) {
          const ladderMap = getLadderMap(state.boardSize);
          const snakeMap = getSnakeMap(state.boardSize);
          // detect ladder climb
          for (const [from, to] of ladderMap.entries()) {
            if (prevPos === from && p.position === to) playLadder();
          }
          for (const [from, to] of snakeMap.entries()) {
            if (prevPos === from && p.position === to) {
              if (p.hasShield) playShieldBlock();
              else playSnake();
            }
          }
        }
      });
    }

    // penalty drop shake
    if (prev && prev.penaltyDrop !== penaltyKey && penaltyKey) {
      setShake(true);
      setTimeout(() => setShake(false), 400);
    }

    prevRef.current = { phase: state.phase, positions, penaltyDrop: penaltyKey, turnNumber: state.turnNumber, passedCount: state.turn.passedPlayerIds.length };
  }, [state]);

  // urgency tick in final 3s of CHALLENGING
  useEffect(() => {
    if (!state || state.phase !== "CHALLENGING") return;
    const interval = setInterval(() => {
      const msLeft = state.turn.phaseEndsAt - Date.now();
      if (msLeft <= 3000 && msLeft > 0) playTick();
    }, 1000);
    return () => clearInterval(interval);
  }, [state?.phase, state?.turn.phaseEndsAt]);

  useEffect(() => {
    if (!state) return;
    if (state.phase === "DECLARING" && state.turn.playerId === "human" && state.turn.actualRoll !== undefined) {
      setSelectedClaim(state.turn.actualRoll);
    } else if (state.phase !== "DECLARING") {
      setSelectedClaim(null);
    }
  }, [state?.phase, state?.turnNumber, state?.turn.playerId, state?.turn.actualRoll]);

  const send = transportRef.current;
  if (!state || !send) {
    return (
      <div className="h-dvh w-full bg-slate-950 text-slate-300 flex items-center justify-center font-bold">
        Loading table…
      </div>
    );
  }

  const localPlayerId = send.localPlayerId;
  const activePlayer = state.players.find((p) => p.id === state.turn.playerId);

  let previewSquare: number | null = null;
  let previewType: "win" | "ladder" | "snake" | "bluff" | "honest" | null = null;
  const ladderMap = getLadderMap(state.boardSize);
  const snakeMap = getSnakeMap(state.boardSize);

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

  const ghostType = previewType;

  const quipPlayer = quip ? state.players.find((p) => p.id === quip.botId) : null;

  const handlePointerDown = () => unlockAudio();

  return (
    <div className="h-dvh w-full bg-slate-950 text-slate-100 flex justify-center overflow-hidden" onPointerDown={handlePointerDown}>
      <div className="h-full w-full max-w-md flex flex-col overflow-hidden bg-slate-950 border-x border-slate-900">
        {state.phase === "LOBBY" ? (
          <Lobby
            boardSize={state.boardSize}
            turnSpeed={state.turnSpeed}
            players={state.players}
            onUpdateSettings={(bs: BoardSize, ts: TurnSpeed) => send.send({ type: "UPDATE_SETTINGS", boardSize: bs, turnSpeed: ts })}
            onAddBot={(p: BotPersona) => send.send({ type: "ADD_BOT", persona: p })}
            onRemovePlayer={(targetId: string) => send.send({ type: "REMOVE_PLAYER", targetId })}
            onStart={() => send.send({ type: "START_GAME" })}
            onPlayVsBots={() => send.send({ type: "START_GAME" })}
          />
        ) : (
          <>
            <header className="shrink-0 px-3 pt-2.5 pb-2 bg-slate-900/90 border-b border-slate-800">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-black tracking-wider uppercase text-slate-300">
                  Room {state.roomCode}
                </span>
                <div className="flex items-center gap-2">
                  <button onClick={() => { const m = toggleMuted(); setMuted(m); }} className="text-slate-300 text-xs">
                    {muted ? "🔇" : "🔊"}
                  </button>
                  <span className="text-xs font-bold text-slate-400">
                    Turn {state.turnNumber} • {state.boardSize} sq
                  </span>
                </div>
              </div>
              <div className="flex gap-1.5 overflow-x-auto">
                {state.players.map((p) => {
                  const isTurn = p.id === state.turn.playerId && state.phase !== "GAME_OVER";
                  return (
                    <div
                      key={p.id}
                      className={`shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-bold ${
                        isTurn ? "bg-slate-800 border-white text-white" : "bg-slate-900 border-slate-700 text-slate-300"
                      }`}
                    >
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.avatarColor }} />
                      <span>{p.name.split(" ")[0]}</span>
                      <span className="text-slate-400 font-mono">#{p.position}</span>
                      {p.hasShield && (
                        <svg width={12} height={12} viewBox="0 0 24 24" className="text-cyan-300">
                          <path d="M12 2 L20 6 L20 13 C20 18 16 21 12 22 C8 21 4 18 4 13 L4 6 Z" fill="none" stroke="currentColor" strokeWidth={2} />
                        </svg>
                      )}
                    </div>
                  );
                })}
              </div>
            </header>

            <main className="relative flex-1 min-h-0 flex items-center justify-center p-2.5">
              {quip && (
                <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 px-3 py-1 rounded-full bg-slate-900/95 border border-slate-600 text-xs font-bold text-amber-200 shadow-lg whitespace-nowrap pointer-events-none">
                  {quipPlayer?.name ?? quip.botId}: &ldquo;{quip.text}&rdquo;
                </div>
              )}
              {/* floating reactions */}
              <div className="absolute inset-0 pointer-events-none overflow-hidden">
                {reactions.map((r) => (
                  <div key={r.id} className="absolute bottom-4 left-1/2 float-up text-2xl" style={{ marginLeft: Math.random() * 40 - 20 }}>
                    {r.emoji}
                  </div>
                ))}
              </div>
              <div className={shake ? "board-shake" : ""}>
                <BoardSVG
                  boardSize={state.boardSize}
                  players={state.players}
                  activePlayerId={state.turn.playerId}
                  ghostSquare={previewSquare}
                  ghostType={ghostType}
                  penaltyDrop={
                    state.phase === "REVEALING" || state.phase === "RESOLVING"
                      ? (state.turn.penaltyDrop ?? null)
                      : null
                  }
                />
                <RevealOverlay state={state} />
              </div>
            </main>

            {/* reaction bar */}
            {state.phase !== "GAME_OVER" && (
              <div className="shrink-0 flex justify-center gap-2 py-1.5 bg-slate-900/60 border-t border-slate-800">
                {["😂","👀","🔥","🧢","💀"].map((e) => (
                  <button key={e} onClick={() => send.send({ type: "SEND_REACTION", emoji: e, targetPlayerId: state.turn.challengerId ?? state.turn.playerId })} className="text-lg px-2">
                    {e}
                  </button>
                ))}
              </div>
            )}

            <div className="shrink-0">
              <ActionBar
                state={state}
                localPlayerId={localPlayerId}
                selectedClaim={selectedClaim}
                onSelectClaim={setSelectedClaim}
                onRoll={() => send.send({ type: "ROLL_DIE" })}
                onDeclare={(claimedRoll) => send.send({ type: "DECLARE_ROLL", claimedRoll })}
                onCallCap={() => send.send({ type: "CALL_CAP" })}
                onPass={() => send.send({ type: "PASS_CHALLENGE" })}
                onRematch={() => send.send({ type: "REMATCH" })}
                onReturnLobby={() => send.send({ type: "RETURN_TO_LOBBY" })}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
