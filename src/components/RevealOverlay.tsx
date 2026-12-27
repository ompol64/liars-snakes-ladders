import type { ClientStateProjection } from "../../shared/types.ts";

interface DieFaceProps {
  value: number;
  size?: number;
  className?: string;
  accent?: "ivory" | "gold" | "crimson" | "emerald";
}

const PIP_LAYOUTS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};

const ACCENT_RING: Record<NonNullable<DieFaceProps["accent"]>, { border: string; pip: string; bg1: string; bg2: string }> = {
  ivory: { border: "#cbd5e1", pip: "#0f172a", bg1: "#ffffff", bg2: "#e2e8f0" },
  gold: { border: "#f59e0b", pip: "#78350f", bg1: "#fffbeb", bg2: "#fde68a" },
  crimson: { border: "#f43f5e", pip: "#9f1239", bg1: "#fff1f2", bg2: "#fecdd3" },
  emerald: { border: "#10b981", pip: "#065f46", bg1: "#ecfdf5", bg2: "#a7f3d0" },
};

export function DieFace({ value, size = 48, className = "", accent = "ivory" }: DieFaceProps) {
  const safeVal = value >= 1 && value <= 6 ? value : 1;
  const pips = PIP_LAYOUTS[safeVal];
  const st = ACCENT_RING[accent];
  const id = `die-bg-${accent}-${size}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      className={`shrink-0 drop-shadow-[0_6px_12px_rgba(0,0,0,0.5)] ${className}`}
      aria-label={`Die showing ${safeVal}`}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={st.bg1} />
          <stop offset="100%" stopColor={st.bg2} />
        </linearGradient>
      </defs>
      <rect x="4" y="6" width="92" height="92" rx="22" fill="rgba(2,6,23,0.45)" />
      <rect x="4" y="2" width="92" height="92" rx="22" fill={`url(#${id})`} stroke={st.border} strokeWidth="5" />
      <rect x="11" y="8" width="78" height="20" rx="10" fill="#ffffff" opacity="0.55" />
      {pips.map(([cx, cy], idx) => (
        <g key={idx}>
          <circle cx={cx} cy={cy + 1.5} r="9.5" fill="rgba(255,255,255,0.65)" />
          <circle cx={cx} cy={cy} r="9" fill={safeVal === 1 && accent === "ivory" ? "#e11d48" : st.pip} />
        </g>
      ))}
    </svg>
  );
}

export default function RevealOverlay({ state }: { state: ClientStateProjection }) {
  if (state.phase !== "REVEALING" && state.phase !== "RESOLVING") return null;

  const claimant = state.players.find((p) => p.id === state.turn.playerId);
  const challenger = state.turn.challengerId
    ? state.players.find((p) => p.id === state.turn.challengerId)
    : null;
  const penalty = state.turn.penaltyDrop ?? null;
  const isLiar = state.turn.wasLie === true || penalty?.reason === "LIAR_CAUGHT";

  if (state.phase === "REVEALING") {
    return (
      <div className="absolute inset-0 z-20 flex flex-col items-center justify-center rounded-2xl bg-[#070b18]/78 backdrop-blur-[3px] p-4 pointer-events-none">
        <div className="cap-slam px-5 py-1.5 rounded-xl bg-gradient-to-r from-rose-600 to-amber-500 text-white font-black text-2xl tracking-wider border-2 border-amber-200/80 shadow-[0_0_30px_rgba(244,63,94,0.55)] mb-3">
          CAP!
        </div>

        <div className="w-full max-w-[290px] rounded-2xl bg-[#0f1630]/95 border border-white/15 p-3.5 shadow-[0_20px_48px_rgba(0,0,0,0.65)]">
          <div className="flex items-center justify-between gap-2 text-xs font-bold mb-3">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="w-3 h-3 rounded-full shrink-0 ring-2 ring-white/40" style={{ backgroundColor: challenger?.avatarColor ?? "#94a3b8" }} />
              <span className="text-slate-100 truncate">{challenger?.name ?? "Challenger"}</span>
            </div>
            <span className="text-amber-300 font-black px-1.5 py-0.5 rounded bg-amber-500/15">VS</span>
            <div className="flex items-center gap-1.5 min-w-0 justify-end">
              <span className="text-slate-100 truncate">{claimant?.name ?? "Player"}</span>
              <span className="w-3 h-3 rounded-full shrink-0 ring-2 ring-white/40" style={{ backgroundColor: claimant?.avatarColor ?? "#94a3b8" }} />
            </div>
          </div>

          <div className="flex items-center justify-around gap-3 py-1">
            <div className="flex flex-col items-center gap-1">
              <DieFace value={state.turn.claimedRoll ?? 1} size={58} accent="ivory" />
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">Claimed</span>
            </div>
            <span className="text-slate-500 font-black text-lg">→</span>
            <div className="flex flex-col items-center gap-1">
              <DieFace
                value={state.turn.actualRoll ?? state.turn.claimedRoll ?? 1}
                size={58}
                accent={isLiar ? "crimson" : "emerald"}
                className="die-tumble"
              />
              <span className={`text-[10px] font-bold uppercase tracking-wider ${isLiar ? "text-rose-300" : "text-emerald-300"}`}>
                Actual
              </span>
            </div>
          </div>

          <div
            className={`mt-3 text-center rounded-xl py-2 px-3 border font-black text-xs tracking-wide ${
              isLiar
                ? "bg-rose-500/20 border-rose-400/50 text-rose-200"
                : "bg-emerald-500/15 border-cyan-400/50 text-emerald-200"
            }`}
          >
            {isLiar ? (
              <span>CAUGHT BLUFFING! -10 PENALTY</span>
            ) : (
              <span>
                CLEAN ROLL! -8 &amp; <span className="text-cyan-300">SHIELD</span>
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  // RESOLVING compact floating callout
  if (!penalty) return null;
  const victim = state.players.find((p) => p.id === penalty.playerId);
  const liarDrop = penalty.reason === "LIAR_CAUGHT";

  return (
    <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 z-20 flex justify-center pointer-events-none px-4">
      <div
        className={`cap-slam px-4 py-2 rounded-2xl border-2 shadow-2xl text-center ${
          liarDrop
            ? "bg-rose-950/95 border-rose-400 text-rose-100"
            : "bg-slate-900/95 border-cyan-400 text-cyan-100"
        }`}
      >
        <div className="text-[11px] font-black uppercase tracking-wider">
          {liarDrop ? `${penalty.to - penalty.from} LIAR PENALTY` : `${penalty.to - penalty.from} FALSE CAP + SHIELD`}
        </div>
        <div className="text-xs font-bold opacity-90 mt-0.5 font-mono">
          {victim?.name ?? "Player"}: {penalty.from} → {penalty.to}
        </div>
      </div>
    </div>
  );
}
