import type { ClientStateProjection } from "../../shared/types.ts";

export function DieFace({ value, size = 48, className = "" }: { value: number; size?: number; className?: string }) {
  const pipPositions: Record<number, [number, number][]> = {
    1: [[0.5, 0.5]],
    2: [[0.25, 0.25], [0.75, 0.75]],
    3: [[0.25, 0.25], [0.5, 0.5], [0.75, 0.75]],
    4: [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]],
    5: [[0.25, 0.25], [0.75, 0.25], [0.5, 0.5], [0.25, 0.75], [0.75, 0.75]],
    6: [[0.25, 0.2], [0.75, 0.2], [0.25, 0.5], [0.75, 0.5], [0.25, 0.8], [0.75, 0.8]],
  };
  const pips = pipPositions[value] ?? [];
  const r = size * 0.09;
  return (
    <svg width={size} height={size} viewBox="0 0 1 1" className={className}>
      <rect x={0.05} y={0.05} width={0.9} height={0.9} rx={0.15} fill="#f8fafc" stroke="#0f172a" strokeWidth={0.04} />
      {pips.map(([cx, cy], i) => (
        <circle key={i} cx={cx} cy={cy} r={r} fill="#0f172a" />
      ))}
    </svg>
  );
}

export default function RevealOverlay({ state }: { state: ClientStateProjection }) {
  if (state.phase !== "REVEALING" && state.phase !== "RESOLVING") return null;
  const t = state.turn;
  const active = state.players.find((p) => p.id === t.playerId);
  const challenger = t.challengerId ? state.players.find((p) => p.id === t.challengerId) : null;

  return (
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
      <div className="bg-slate-900/90 border border-slate-700 rounded-2xl px-4 py-3 text-center shadow-2xl max-w-xs">
        {state.phase === "REVEALING" && (
          <>
            <div className="cap-slam text-2xl font-black text-red-400 mb-2">CAP!</div>
            <div className="flex items-center justify-center gap-4 mb-2 text-xs font-bold">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: active?.avatarColor }} />
                <span className="text-slate-200">{active?.name}</span>
              </div>
              <span className="text-slate-500">vs</span>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: challenger?.avatarColor }} />
                <span className="text-slate-200">{challenger?.name}</span>
              </div>
            </div>
            {t.actualRoll !== undefined && t.claimedRoll !== null && (
              <div className="flex items-center justify-center gap-3 mb-2">
                <div className="flex flex-col items-center">
                  <span className="text-[10px] text-slate-400 font-bold">CLAIMED</span>
                  <DieFace value={t.claimedRoll} size={40} />
                </div>
                <div className="flex flex-col items-center">
                  <span className="text-[10px] text-slate-400 font-bold">ACTUAL</span>
                  <DieFace value={t.actualRoll} size={40} />
                </div>
              </div>
            )}
            <div className={`text-sm font-black ${t.wasLie ? "text-red-400" : "text-emerald-400"}`}>
              {t.wasLie ? "CAUGHT BLUFFING!" : "CLEAN ROLL!"}
            </div>
            {!t.wasLie && <div className="text-[10px] text-cyan-300 font-bold mt-1">+ Snake Shield</div>}
          </>
        )}
        {state.phase === "RESOLVING" && (
          <div className="text-sm font-bold text-slate-200">
            {t.penaltyDrop ? (
              <>
                <span className="text-red-400">{t.penaltyDrop.reason === "LIAR_CAUGHT" ? "-10 Penalty Drop" : "-8 False CAP + Shield"}</span>
                <div className="text-xs text-slate-400 mt-1">{t.penaltyDrop.from} → {t.penaltyDrop.to}</div>
              </>
            ) : (
              <span>Move Resolved</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
