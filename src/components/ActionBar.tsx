import { useState } from "react";
import type { ClientStateProjection } from "../../shared/types.ts";
import { getLadderMap, getSnakeMap } from "../../shared/boards.ts";
import { DieFace } from "./RevealOverlay";
import { shareOrDownloadReceipt } from "../utils/receiptCanvas";
import { playTick } from "../audio/sfx";

interface Props {
  state: ClientStateProjection;
  localPlayerId: string;
  selectedClaim: number | null;
  onSelectClaim: (n: number | null) => void;
  onRoll: () => void;
  onDeclare: (claimedRoll: number) => void;
  onCallCap: () => void;
  onPass: () => void;
  onRematch: () => void;
  onReturnLobby: () => void;
}

export default function ActionBar(props: Props) {
  const { state, localPlayerId, selectedClaim, onSelectClaim, onRoll, onDeclare, onCallCap, onPass, onRematch, onReturnLobby } = props;
  const t = state.turn;
  const isHumanTurn = t.playerId === localPlayerId;
  const msLeft = Math.max(0, t.phaseEndsAt - Date.now());
  const total = t.isWinningClaim ? 8000 : state.turnSpeed === "fast" ? 6000 : 8000;
  const pct = t.phaseEndsAt ? Math.min(100, (msLeft / total) * 100) : 0;

  const [receiptStatus, setReceiptStatus] = useState<"idle" | "shared" | "saved" | "error">("idle");

  const activePlayer = state.players.find((p) => p.id === t.playerId);
  const ladderMap = getLadderMap(state.boardSize);
  const snakeMap = getSnakeMap(state.boardSize);

  const landingFor = (claim: number) => {
    if (!activePlayer) return null;
    const sq = activePlayer.position + claim;
    const boardSize = state.boardSize;
    const landing = sq <= boardSize ? sq : boardSize - (sq - boardSize);
    return landing;
  };

  return (
    <div className="px-3 py-3 bg-slate-900 border-t border-slate-800">
      <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden mb-3">
        <div className="h-full bg-amber-400 transition-all" style={{ width: `${pct}%` }} />
      </div>

      {state.phase === "ROLLING" && (
        isHumanTurn ? (
          <button onClick={onRoll} className="w-full py-4 rounded-2xl bg-amber-500 text-black font-black text-lg">ROLL DIE</button>
        ) : (
          <div className="text-center text-slate-400 font-bold">Bot rolling…</div>
        )
      )}

      {state.phase === "DECLARING" && isHumanTurn && (
        <div className="flex flex-col gap-2">
          <div className="text-center text-white font-bold flex items-center justify-center gap-2">
            Your roll: <DieFace value={t.actualRoll ?? 1} size={28} /> {t.actualRoll ?? "?"}
          </div>
          <div className="grid grid-cols-6 gap-1">
            {[1,2,3,4,5,6].map(n => {
              const landing = landingFor(n);
              const jump = landing !== null ? (ladderMap.get(landing) ?? snakeMap.get(landing)) : null;
              const isBluff = t.actualRoll !== null && n !== t.actualRoll;
              return (
                <button key={n} onClick={() => onSelectClaim(n)}
                  className={`py-2 rounded-lg font-bold flex flex-col items-center ${selectedClaim===n?"bg-amber-500 text-black":"bg-slate-800 text-white"}`}>
                  {n}
                  <span className="text-[9px] opacity-70">{isBluff ? "BLUFF" : "HONEST"}</span>
                  {landing !== null && <span className="text-[9px] opacity-60">{landing}{jump ? `→${jump}` : ""}</span>}
                </button>
              );
            })}
          </div>
          <button onClick={() => selectedClaim !== null && onDeclare(selectedClaim)}
            className="w-full py-3 rounded-2xl bg-white/10 text-white font-bold">
            CLAIM {selectedClaim ?? "?"} {selectedClaim === t.actualRoll ? "(HONEST)" : "(BLUFF)"}
          </button>
        </div>
      )}

      {state.phase === "DECLARING" && !isHumanTurn && (
        <div className="text-center text-slate-400 font-bold">Bot deciding…</div>
      )}

      {state.phase === "CHALLENGING" && (
        <div className="flex flex-col gap-2">
          <div className="text-center text-white text-sm">
            {activePlayer?.name} claimed {t.claimedRoll} → {t.previewLanding}
            {t.previewLanding !== null && (ladderMap.get(t.previewLanding) || snakeMap.get(t.previewLanding)) && (
              <span> ({ladderMap.has(t.previewLanding!) ? "Ladder" : "Snake"} → {ladderMap.get(t.previewLanding!) ?? snakeMap.get(t.previewLanding!)})</span>
            )}
            {t.isWinningClaim && <div className="text-amber-400 font-black animate-pulse final-cap-pulse mt-1">FINAL CAP — 8s!</div>}
          </div>
          {t.challengerId === null && !isHumanTurn && (
            <div className="flex gap-2">
              <button onClick={onCallCap} className="flex-1 py-4 rounded-2xl bg-red-600 text-white font-black text-lg">CAP!</button>
              <button onClick={onPass} className="flex-1 py-3 rounded-2xl bg-slate-700 text-white font-bold">PASS</button>
            </div>
          )}
        </div>
      )}

      {state.phase === "REVEALING" && (
        <div className="text-center text-white font-bold">
          {t.wasLie ? `CAUGHT! (-10 Penalty Snake) ${t.penaltyDrop?.from}→${t.penaltyDrop?.to}` : `CLEAN ROLL! (Challenger -8 + Shield)`}
        </div>
      )}

      {state.phase === "RESOLVING" && (
        <div className="text-center text-white font-bold">
          {t.penaltyDrop ? `Penalty drop ${t.penaltyDrop.from}→${t.penaltyDrop.to}` : "Resolving move…"}
        </div>
      )}

      {state.phase === "GAME_OVER" && (
        <div className="flex flex-col gap-2">
          <div className="text-center text-amber-400 font-black text-xl">👑 Winner: {state.players.find(p=>p.id===state.winnerId)?.name}</div>
          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="bg-slate-800 rounded-lg p-2 text-center">
              <div className="text-slate-400">Biggest Pinocchio</div>
              <div className="text-white font-bold">—</div>
            </div>
            <div className="bg-slate-800 rounded-lg p-2 text-center">
              <div className="text-slate-400">Lie Detector</div>
              <div className="text-white font-bold">—</div>
            </div>
            <div className="bg-slate-800 rounded-lg p-2 text-center">
              <div className="text-slate-400">Pettiest</div>
              <div className="text-white font-bold text-[10px]">{state.receipt?.pettiestMoment || "—"}</div>
            </div>
          </div>
          <button
            onClick={async () => {
              setReceiptStatus("idle");
              try {
                const r = await shareOrDownloadReceipt(state);
                setReceiptStatus(r === "shared" ? "shared" : "saved");
              } catch {
                setReceiptStatus("error");
              }
              setTimeout(() => setReceiptStatus("idle"), 2000);
            }}
            className="w-full py-3 rounded-2xl bg-violet-600 text-white font-bold"
          >
            {receiptStatus === "shared" ? "Shared!" : receiptStatus === "saved" ? "Saved!" : receiptStatus === "error" ? "Error" : "Share / Save Receipt PNG"}
          </button>
          <div className="flex gap-2">
            <button onClick={onRematch} className="flex-1 py-3 rounded-2xl bg-amber-500 text-black font-black">REMATCH</button>
            <button onClick={onReturnLobby} className="flex-1 py-3 rounded-2xl bg-white/10 text-white font-bold">Lobby</button>
          </div>
        </div>
      )}
    </div>
  );
}
