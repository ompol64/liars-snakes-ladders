import { useEffect, useRef, useState } from "react";
import { getLadderMap, getSnakeMap } from "../../shared/boards.ts";
import { computeLanding } from "../../shared/engine.ts";
import type { ClientStateProjection } from "../../shared/types.ts";
import { computeReceiptHighlights, shareOrDownloadReceipt } from "../utils/receiptCanvas.ts";
import { DieFace } from "./RevealOverlay.tsx";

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
  isOnline?: boolean;
  isHost?: boolean;
  /** Pass & Play: same-device table mode */
  isPassAndPlay?: boolean;
  onCallCapAs?: (playerId: string) => void;
  onPassAs?: (playerId: string) => void;
  onPassAllHumans?: () => void;
  timersPaused?: boolean;
}

function describeJump(sq: number, boardSize: ClientStateProjection["boardSize"]): string {
  const ladder = getLadderMap(boardSize).get(sq);
  if (ladder !== undefined) return ` (Ladder → ${ladder}!)`;
  const snake = getSnakeMap(boardSize).get(sq);
  if (snake !== undefined) return ` (Snake → ${snake}!)`;
  if (sq === boardSize) return " (WIN!)";
  return "";
}

export default function ActionBar({
  state,
  localPlayerId,
  selectedClaim,
  onSelectClaim,
  onRoll,
  onDeclare,
  onCallCap,
  onPass,
  onRematch,
  onReturnLobby,
  isOnline = false,
  isHost = true,
  isPassAndPlay = false,
  onCallCapAs,
  onPassAs,
  onPassAllHumans,
  timersPaused = false,
}: Props) {
  const [now, setNow] = useState(() => Date.now());
  const [receiptStatus, setReceiptStatus] = useState<string | null>(null);
  const [receiptBusy, setReceiptBusy] = useState(false);
  const durationRef = useRef<{ key: string; maxMs: number }>({ key: "", maxMs: 8000 });

  const timerKey = `${state.turnNumber}-${state.phase}-${state.turn.isWinningClaim ? 1 : 0}`;
  const rawLeft = Math.max(0, state.turn.phaseEndsAt - now);
  if (durationRef.current.key !== timerKey) {
    const fallback = state.turn.isWinningClaim
      ? 8000
      : state.turnSpeed === "fast"
        ? 5500
        : 9000;
    durationRef.current = { key: timerKey, maxMs: Math.max(rawLeft, fallback) };
  }
  const pct = Math.max(0, Math.min(100, (rawLeft / Math.max(1, durationRef.current.maxMs)) * 100));

  useEffect(() => {
    if (state.phase === "LOBBY" || state.phase === "GAME_OVER" || timersPaused) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 80);
    return () => clearInterval(id);
  }, [state.phase, state.turn.phaseEndsAt, timersPaused]);

  const active = state.players.find((p) => p.id === state.turn.playerId);
  const isMyTurn = state.turn.playerId === localPlayerId;
  const ladderMap = getLadderMap(state.boardSize);
  const snakeMap = getSnakeMap(state.boardSize);
  const timerColor =
    pct > 50 ? "from-emerald-400 to-emerald-500" : pct > 24 ? "from-amber-400 to-orange-500" : "from-rose-500 to-red-600";

  const TimerBar = () => {
    if (timersPaused) {
      return (
        <div className="flex items-center gap-2.5 px-3 py-1.5 mb-2 rounded-full bg-white/[0.04] border border-white/10">
          <span className="w-2.5 h-2.5 rounded-full animate-pulse" style={{ backgroundColor: active?.avatarColor ?? "#fbbf24" }} />
          <span className="text-[10px] font-bold text-amber-300 uppercase">Human turn — no timer</span>
        </div>
      );
    }
    return (
      <div className="h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden mb-2.5">
        <div
          className={`h-full rounded-full bg-gradient-to-r ${timerColor} transition-[width] duration-75 ease-linear`}
          style={{ width: `${pct}%` }}
        />
      </div>
    );
  };

  if (state.phase === "GAME_OVER") {
    const winner = state.players.find((p) => p.id === (state.receipt?.winnerId ?? state.winnerId));
    const highlights = computeReceiptHighlights(state.players, state.receipt);

    const handleReceipt = async () => {
      if (receiptBusy) return;
      setReceiptBusy(true);
      setReceiptStatus(null);
      try {
        const res = await shareOrDownloadReceipt(state);
        setReceiptStatus(res === "shared" ? "Shared!" : "PNG Saved!");
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") {
          setReceiptStatus(null);
        } else {
          setReceiptStatus("Export failed — try again.");
        }
      } finally {
        setReceiptBusy(false);
      }
    };

    return (
      <div className="safe-pb px-3.5 pt-3 pb-3 bg-[#0a1024]/95 border-t border-amber-400/25 backdrop-blur-md">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-10 h-10 rounded-full flex items-center justify-center font-black text-sm text-white ring-2 ring-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.45)] shrink-0"
              style={{ backgroundColor: winner?.avatarColor ?? "#f59e0b" }}
            >
              {(winner?.name ?? "?").slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-black tracking-widest text-amber-300 uppercase">
                Crowned Winner
              </div>
              <div className="text-base font-black text-white truncate">{winner?.name ?? "Champion"}</div>
            </div>
          </div>
          <span className="text-[11px] font-mono font-bold text-slate-400 shrink-0">
            {state.receipt?.totalTurns ?? state.turnNumber} turns
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5 mb-2.5 text-[11px]">
          <div className="rounded-xl bg-white/[0.04] border border-white/10 px-2.5 py-1.5">
            <div className="text-[9px] font-black tracking-wider text-rose-300">PINOCCHIO</div>
            <div className="font-bold text-slate-100 truncate">
              {highlights.pinocchio ? `${highlights.pinocchio.player.name} (${highlights.pinocchio.value})` : "All Honest"}
            </div>
          </div>
          <div className="rounded-xl bg-white/[0.04] border border-white/10 px-2.5 py-1.5">
            <div className="text-[9px] font-black tracking-wider text-emerald-300">LIE DETECTOR</div>
            <div className="font-bold text-slate-100 truncate">
              {highlights.detective ? `${highlights.detective.player.name} (${highlights.detective.value})` : "None"}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <button
            onClick={handleReceipt}
            disabled={receiptBusy}
            className="btn-tactile w-full py-2.5 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-600 border-b-4 border-violet-900 text-white font-black text-sm shadow-[0_6px_20px_rgba(139,92,246,0.35)] disabled:opacity-60"
          >
            {receiptBusy ? "Rendering Receipt…" : receiptStatus ? receiptStatus : "Share / Save Receipt PNG"}
          </button>
          {(!isOnline || isHost) ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={onRematch}
                className="btn-tactile py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 border-b-4 border-amber-800 text-slate-950 font-black text-sm"
              >
                REMATCH
              </button>
              <button
                onClick={onReturnLobby}
                className="btn-tactile py-2.5 rounded-xl bg-slate-800 border-b-4 border-slate-950 text-slate-200 font-bold text-sm"
              >
                Lobby
              </button>
            </div>
          ) : (
            <div className="text-center text-xs font-bold text-slate-400 py-2 rounded-xl bg-white/[0.03] border border-white/10">
              Waiting for host to start rematch…
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="safe-pb px-3.5 pt-2.5 pb-3 bg-[#0a1024]/95 border-t border-white/10 backdrop-blur-md">
      <TimerBar />

      {state.phase === "ROLLING" &&
        (isMyTurn ? (
          <div className="flex items-center gap-3">
            <div className="flex-1 min-w-0">
              <div className="text-xs font-black text-amber-300 uppercase tracking-wider">{isPassAndPlay && active ? `${active.name}'s Turn` : "Your Turn"}</div>
              <div className="text-xs text-slate-400 truncate">
                Square #{active?.position ?? 1}
                {state.turn.consecutiveSixes > 0 ? ` • Bonus roll (${state.turn.consecutiveSixes}/2)` : " • Roll secretly"}
              </div>
            </div>
            <button
              onClick={onRoll}
              className="btn-tactile shrink-0 px-7 py-3 rounded-2xl bg-gradient-to-b from-amber-300 to-amber-500 border-b-4 border-amber-800 text-slate-950 font-black text-base tracking-wide shadow-[0_8px_22px_rgba(245,158,11,0.4)]"
            >
              ROLL
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-center gap-2.5 py-2.5 text-sm font-bold text-slate-300">
            <span className="w-2.5 h-2.5 rounded-full animate-pulse" style={{ backgroundColor: active?.avatarColor ?? "#fbbf24" }} />
            <span>{active?.name ?? "Player"} is rolling…</span>
          </div>
        ))}

      {state.phase === "DECLARING" &&
        (isMyTurn && state.turn.actualRoll !== undefined ? (
          <div>
            <div className="flex items-center gap-3 mb-2">
              <DieFace value={state.turn.actualRoll} size={46} accent="gold" className="die-tumble" />
              <div className="flex-1 min-w-0">
                <div className="text-xs font-black text-slate-100">
                  {isPassAndPlay && active ? `${active.name}'s secret roll: ` : "Secret roll: "}<span className="text-amber-300">{state.turn.actualRoll}</span>
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {selectedClaim !== null && active
                    ? `Declare ${selectedClaim} → #${computeLanding(active.position, selectedClaim, state.boardSize)}${describeJump(computeLanding(active.position, selectedClaim, state.boardSize), state.boardSize)}`
                    : "Tap a claim 1–6 (bluff or honest)"}
                </div>
              </div>
              <button
                onClick={() => onDeclare(selectedClaim ?? state.turn.actualRoll ?? 1)}
                className="btn-tactile shrink-0 px-4 py-2.5 rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 border-b-4 border-emerald-900 text-slate-950 font-black text-xs uppercase tracking-wide"
              >
                Claim {selectedClaim ?? state.turn.actualRoll}
              </button>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {[1, 2, 3, 4, 5, 6].map((n) => {
                const landing = active ? computeLanding(active.position, n, state.boardSize) : n;
                const isHonest = n === state.turn.actualRoll;
                const isSelected = (selectedClaim ?? state.turn.actualRoll) === n;
                const tag =
                  landing === state.boardSize
                    ? "WIN"
                    : ladderMap.has(landing)
                      ? `↗${ladderMap.get(landing)}`
                      : snakeMap.has(landing)
                        ? `↘${snakeMap.get(landing)}`
                        : `#${landing}`;
                return (
                  <button
                    key={n}
                    onClick={() => onSelectClaim(n)}
                    className={`btn-tactile flex flex-col items-center py-1.5 rounded-xl border text-xs font-black transition-colors ${
                      isSelected
                        ? isHonest
                          ? "bg-emerald-500/25 border-emerald-400 text-white"
                          : "bg-violet-500/30 border-violet-400 text-white"
                        : "bg-white/[0.04] border-white/10 text-slate-300"
                    }`}
                  >
                    <span className="text-sm leading-none">{n}</span>
                    <span className={`text-[9px] mt-0.5 font-mono ${isHonest ? "text-emerald-300" : "text-violet-300"}`}>
                      {isHonest ? "TRUE" : tag}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-center gap-2.5 py-2.5 text-sm font-bold text-slate-300">
            <span className="w-2.5 h-2.5 rounded-full animate-pulse" style={{ backgroundColor: active?.avatarColor ?? "#a78bfa" }} />
            <span>{active?.name ?? "Player"} is deciding a claim…</span>
          </div>
        ))}

      {state.phase === "CHALLENGING" && (() => {
        const claimed = state.turn.claimedRoll ?? 1;
        const landing = state.turn.previewLanding ?? active?.position ?? 1;
        const jumpText = describeJump(landing, state.boardSize);
        const alreadyPassed = state.turn.passedPlayerIds.includes(localPlayerId);
        const secs = Math.max(0, Math.ceil(rawLeft / 1000));
        const humans = state.players.filter((p) => !p.isBot && p.id !== state.turn.playerId);
        const bots = state.players.filter((p) => p.isBot && p.id !== state.turn.playerId);
        const waitingHumans = humans.filter((p) => !state.turn.passedPlayerIds.includes(p.id));

        return (
          <div>
            {state.turn.isWinningClaim && (
              <div className="mb-2 px-3 py-1 rounded-lg bg-gradient-to-r from-amber-500/25 via-rose-500/25 to-amber-500/25 border border-amber-400/50 text-center text-[11px] font-black tracking-wider text-amber-200 animate-pulse">
                FINAL CAP — {secs}s!
              </div>
            )}

            <div className="flex items-center gap-2.5 mb-2.5">
              <DieFace value={claimed} size={38} accent={state.turn.isWinningClaim ? "gold" : "ivory"} />
              <div className="text-xs leading-snug text-slate-200 min-w-0">
                <span className="font-black text-white">{active?.name ?? "Player"}</span>{" "}
                claimed <span className="font-black text-amber-300">{claimed}</span> →{" "}
                <span className="font-mono font-bold">#{landing}</span>
                {jumpText && (
                  <span className={jumpText.includes("Snake") ? "font-black text-rose-300" : jumpText.includes("Ladder") ? "font-black text-emerald-300" : "font-black text-amber-300"}>
                    {jumpText}
                  </span>
                )}
              </div>
            </div>

            {isPassAndPlay ? (
              <div className="flex flex-col gap-2">
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider text-center">
                  {waitingHumans.length > 0
                    ? `Challengers — ${waitingHumans.length} waiting`
                    : "All humans passed — waiting for bots…"}
                </div>
                <div
                  className={`grid gap-1.5 ${
                    humans.length > 3 ? "grid-cols-2 max-h-52 overflow-y-auto no-scrollbar" : "grid-cols-1"
                  }`}
                >
                  {humans.map((p) => {
                    const passed = state.turn.passedPlayerIds.includes(p.id);
                    return humans.length > 3 ? (
                      <div
                        key={p.id}
                        className="flex flex-col gap-1 p-1.5 rounded-xl bg-white/[0.04] border border-white/10"
                      >
                        <div className="flex items-center justify-between gap-1 min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: p.avatarColor }}
                            />
                            <span className="text-[11px] font-bold text-white truncate">{p.name}</span>
                          </div>
                          {passed && (
                            <span className="text-[9px] font-bold text-slate-400 uppercase shrink-0">Passed</span>
                          )}
                        </div>
                        {!passed && (
                          <div className="grid grid-cols-2 gap-1">
                            <button
                              onClick={() => onCallCapAs?.(p.id)}
                              className="btn-tactile py-1 rounded-lg bg-gradient-to-b from-rose-500 to-rose-700 border-b-2 border-rose-950 text-white font-black text-[10px] tracking-wide"
                            >
                              CAP!
                            </button>
                            <button
                              onClick={() => onPassAs?.(p.id)}
                              className="btn-tactile py-1 rounded-lg bg-slate-800 border-b-2 border-slate-950 text-slate-200 font-bold text-[10px]"
                            >
                              Pass
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div
                        key={p.id}
                        className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.04] border border-white/10"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: p.avatarColor }}
                        />
                        <span className="flex-1 min-w-0 text-xs font-bold text-white truncate">{p.name}</span>
                        {passed ? (
                          <span className="text-[10px] font-bold text-slate-400 uppercase px-2 py-0.5 rounded bg-white/[0.04]">
                            Passed
                          </span>
                        ) : (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              onClick={() => onCallCapAs?.(p.id)}
                              className="btn-tactile px-3 py-1.5 rounded-lg bg-gradient-to-b from-rose-500 to-rose-700 border-b-2 border-rose-950 text-white font-black text-[11px] tracking-wide"
                            >
                              CAP!
                            </button>
                            <button
                              onClick={() => onPassAs?.(p.id)}
                              className="btn-tactile px-3 py-1.5 rounded-lg bg-slate-800 border-b-2 border-slate-950 text-slate-200 font-bold text-[11px]"
                            >
                              Pass
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {waitingHumans.length >= 2 && onPassAllHumans && (
                  <button
                    onClick={onPassAllHumans}
                    className="btn-tactile w-full py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs font-bold text-slate-200 hover:text-white"
                  >
                    All Humans Pass
                  </button>
                )}
                {bots.length > 0 && (
                  <div className="flex flex-wrap justify-center gap-1.5 pt-0.5">
                    {bots.map((b) => {
                      const botPassed = state.turn.passedPlayerIds.includes(b.id);
                      return (
                        <span
                          key={b.id}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.03] border border-white/10 text-[10px] font-bold text-slate-400"
                        >
                          <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: b.avatarColor }} />
                          <span>{b.name}: {botPassed ? "Passed" : "thinking…"}</span>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <>
                {isMyTurn ? (
                  <div className="text-center text-xs font-bold text-slate-400 py-2 rounded-xl bg-white/[0.03] border border-white/10">
                    Holding breath… {state.turn.passedPlayerIds.length}/{Math.max(1, state.players.length - 1)} passed
                  </div>
                ) : alreadyPassed ? (
                  <div className="text-center text-xs font-bold text-slate-400 py-2 rounded-xl bg-white/[0.03] border border-white/10">
                    You passed — waiting for table ({secs}s)…
                  </div>
                ) : (
                  <div className="grid grid-cols-[1.35fr_1fr] gap-2">
                    <button
                      onClick={onCallCap}
                      className="btn-tactile py-3 rounded-2xl bg-gradient-to-b from-rose-500 to-rose-700 border-b-4 border-rose-950 text-white font-black text-base tracking-wide shadow-[0_8px_22px_rgba(244,63,94,0.42)]"
                    >
                      CAP!
                    </button>
                    <button
                      onClick={onPass}
                      className="btn-tactile py-3 rounded-2xl bg-slate-800 border-b-4 border-slate-950 text-slate-200 font-bold text-sm"
                    >
                      PASS
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        );
      })()}

      {(state.phase === "REVEALING" || state.phase === "RESOLVING") && (
        <div className="py-2 text-center text-xs font-black tracking-wider uppercase text-amber-200/90">
          {state.phase === "REVEALING" ? "Revealing the die…" : "Updating the board…"}
        </div>
      )}
    </div>
  );
}
