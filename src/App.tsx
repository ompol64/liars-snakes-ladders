import { useEffect, useRef, useState } from "react";
import { computeLanding } from "../shared/engine";
import type { BotPersona, ClientStateProjection, BoardSize, TurnSpeed } from "../shared/types";
import ActionBar from "./components/ActionBar";
import BoardSVG from "./components/BoardSVG";
import Lobby from "./components/Lobby";
import { LocalTransport } from "./net/transport";

export default function App() {
  const transportRef = useRef<LocalTransport | null>(null);
  const [state, setState] = useState<ClientStateProjection | null>(null);
  const [selectedClaim, setSelectedClaim] = useState<number | null>(null);
  const [quip, setQuip] = useState<{ botName: string; text: string } | null>(null);

  useEffect(() => {
    const transport = new LocalTransport();
    transportRef.current = transport;
    let quipTimer: ReturnType<typeof setTimeout> | null = null;

    const unsub = transport.onEvent((event) => {
      if (event.type === "STATE_SYNC") {
        setState(event.state);
      } else if (event.type === "BOT_QUIP") {
        setQuip({ botName: event.botId, text: event.text });
        if (quipTimer) clearTimeout(quipTimer);
        quipTimer = setTimeout(() => setQuip(null), 2400);
      }
    });

    return () => {
      if (quipTimer) clearTimeout(quipTimer);
      unsub();
      transport.destroy();
      transportRef.current = null;
    };
  }, []);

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
  if (state.phase === "DECLARING" && state.turn.playerId === localPlayerId && activePlayer) {
    const claim = selectedClaim ?? state.turn.actualRoll ?? null;
    if (claim !== null) {
      previewSquare = computeLanding(activePlayer.position, claim, state.boardSize);
      const isBluff = state.turn.actualRoll !== undefined && claim !== state.turn.actualRoll;
      if (previewSquare === state.boardSize) previewType = "win";
      else previewType = isBluff ? "bluff" : "honest";
    }
  } else if (state.phase === "CHALLENGING") {
    previewSquare = state.turn.previewLanding;
    previewType = state.turn.isWinningClaim ? "win" : null;
  }

  const ghostType = previewType;

  return (
    <div className="h-dvh w-full bg-slate-950 text-slate-100 flex justify-center overflow-hidden">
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
                <span className="text-xs font-bold text-slate-400">
                  Turn {state.turnNumber} • {state.boardSize} sq
                </span>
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
                      {p.hasShield && <span title="Snake Shield">🛡</span>}
                    </div>
                  );
                })}
              </div>
            </header>

            <main className="relative flex-1 min-h-0 flex items-center justify-center p-2.5">
              {quip && (
                <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 px-3 py-1 rounded-full bg-slate-900/95 border border-slate-600 text-xs font-bold text-amber-200 shadow-lg whitespace-nowrap pointer-events-none">
                  {quip.botName}: &ldquo;{quip.text}&rdquo;
                </div>
              )}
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
            </main>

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
