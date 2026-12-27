import type { ClientStateProjection } from "../../shared/types.ts";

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
  const pct = t.phaseEndsAt ? Math.min(100, (msLeft / 12000) * 100) : 0;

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
          <div className="text-center text-white font-bold">Your roll: {t.actualRoll ?? "?"}</div>
          <div className="grid grid-cols-6 gap-1">
            {[1,2,3,4,5,6].map(n => (
              <button key={n} onClick={() => onSelectClaim(n)}
                className={`py-2 rounded-lg font-bold ${selectedClaim===n?"bg-amber-500 text-black":"bg-slate-800 text-white"} ${n===t.actualRoll?"ring-2 ring-cyan-400":""}`}>
                {n}
              </button>
            ))}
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
            Claimed: {t.claimedRoll} • Landing: {t.previewLanding}
            {t.isWinningClaim && <div className="text-amber-400 font-black animate-pulse">FINAL CAP!</div>}
          </div>
          {!isHumanTurn && (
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
          <div className="text-center text-amber-400 font-black text-xl">Winner: {state.players.find(p=>p.id===state.winnerId)?.name}</div>
          <div className="text-center text-slate-400 text-sm">Turns: {state.receipt?.totalTurns}</div>
          {state.receipt?.pettiestMoment && <div className="text-center text-slate-400 text-xs">Pettiest: {state.receipt.pettiestMoment}</div>}
          <div className="flex gap-2">
            <button onClick={onRematch} className="flex-1 py-3 rounded-2xl bg-amber-500 text-black font-black">REMATCH</button>
            <button onClick={onReturnLobby} className="flex-1 py-3 rounded-2xl bg-white/10 text-white font-bold">Lobby</button>
          </div>
        </div>
      )}
    </div>
  );
}
