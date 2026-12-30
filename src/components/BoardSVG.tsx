import { useMemo } from "react";
import { BOARD_LAYOUTS, getLadderMap, getSnakeMap, squareToXY } from "../../shared/boards.ts";
import type { BoardSize, PenaltyDrop, PlayerPublic } from "../../shared/types.ts";
import { computeSnakeCurve, getPawnOffsets } from "../utils/snakeMath.ts";

interface Props {
  boardSize: BoardSize;
  players: PlayerPublic[];
  activePlayerId: string;
  ghostSquare: number | null;
  ghostType: "win" | "ladder" | "snake" | "bluff" | "honest" | null;
  penaltyDrop: PenaltyDrop | null;
}

const SNAKE_PALETTES = [
  { hi: "#34d399", mid: "#059669", lo: "#064e3b", belly: "#a7f3d0", eye: "#fef08a" },
  { hi: "#fb7185", mid: "#e11d48", lo: "#881337", belly: "#fecdd3", eye: "#fde047" },
  { hi: "#c084fc", mid: "#9333ea", lo: "#4c1d95", belly: "#e9d5ff", eye: "#fef08a" },
  { hi: "#fbbf24", mid: "#d97706", lo: "#78350f", belly: "#fde68a", eye: "#fff7ed" },
];

const GHOST_STYLE: Record<
  NonNullable<Props["ghostType"]>,
  { stroke: string; fill: string; pill: string; text: string }
> = {
  win: { stroke: "#fbbf24", fill: "rgba(251,191,36,0.22)", pill: "#f59e0b", text: "#111827" },
  ladder: { stroke: "#34d399", fill: "rgba(16,185,129,0.22)", pill: "#10b981", text: "#052e16" },
  snake: { stroke: "#fb7185", fill: "rgba(244,63,94,0.22)", pill: "#f43f5e", text: "#fff1f2" },
  bluff: { stroke: "#c084fc", fill: "rgba(168,85,247,0.22)", pill: "#8b5cf6", text: "#f5f3ff" },
  honest: { stroke: "#93c5fd", fill: "rgba(96,165,250,0.18)", pill: "#3b82f6", text: "#eff6ff" },
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

export default function BoardSVG({
  boardSize,
  players,
  activePlayerId,
  ghostSquare,
  ghostType,
  penaltyDrop,
}: Props) {
  const cols = boardSize === 64 ? 8 : 10;
  const cell = 800 / cols;
  const layout = BOARD_LAYOUTS[boardSize];
  const ladderMap = useMemo(() => getLadderMap(boardSize), [boardSize]);
  const snakeMap = useMemo(() => getSnakeMap(boardSize), [boardSize]);

  const tiles = useMemo(() => {
    const out: { sq: number; row: number; col: number; x: number; y: number; alt: boolean }[] = [];
    for (let sq = 1; sq <= boardSize; sq++) {
      const idx = sq - 1;
      const rowFromBottom = Math.floor(idx / cols);
      const row = cols - 1 - rowFromBottom;
      const posInRow = idx % cols;
      const col = rowFromBottom % 2 === 0 ? posInRow : cols - 1 - posInRow;
      out.push({ sq, row, col, x: col * cell, y: row * cell, alt: (row + col) % 2 === 0 });
    }
    return out;
  }, [boardSize, cols, cell]);

  const snakes = useMemo(
    () => layout.snakes.map(([from, to], idx) => ({ ...computeSnakeCurve(from, to, boardSize), palIdx: idx % SNAKE_PALETTES.length })),
    [layout.snakes, boardSize],
  );

  const pawns = useMemo(() => {
    const bySquare = new Map<number, PlayerPublic[]>();
    for (const p of players) {
      const arr = bySquare.get(p.position) ?? [];
      arr.push(p);
      bySquare.set(p.position, arr);
    }
    const baseRadius = cols === 8 ? 22 : 18.5;
    const out: { player: PlayerPublic; x: number; y: number; r: number }[] = [];
    for (const [sq, group] of bySquare) {
      const center = squareToXY(sq, boardSize, 800);
      const scale = group.length === 1 ? 1 : group.length === 2 ? 0.84 : group.length <= 4 ? 0.72 : group.length <= 6 ? 0.5 : 0.45;
      const r = baseRadius * scale;
      const offsets = getPawnOffsets(group.length, cell * (group.length === 2 ? 0.22 : 0.2));
      group.forEach((player, i) => {
        out.push({ player, x: center.x + offsets[i].x, y: center.y + offsets[i].y, r });
      });
    }
    return out.sort((a, b) => (a.player.id === activePlayerId ? 1 : b.player.id === activePlayerId ? -1 : 0));
  }, [players, boardSize, cols, cell, activePlayerId]);

  const jumpDest =
    ghostSquare !== null
      ? (ladderMap.get(ghostSquare) ?? snakeMap.get(ghostSquare) ?? null)
      : null;

  const penaltyCurve = useMemo(() => {
    if (!penaltyDrop) return null;
    const a = squareToXY(penaltyDrop.from, boardSize, 800);
    const b = squareToXY(penaltyDrop.to, boardSize, 800);
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy) || 1;
    const cx = Math.max(40, Math.min(760, mx + (-dy / dist) * 58));
    const cy = Math.max(40, Math.min(760, my + (dx / dist) * 58));
    const midX = 0.25 * a.x + 0.5 * cx + 0.25 * b.x;
    const midY = 0.25 * a.y + 0.5 * cy + 0.25 * b.y;
    return {
      path: `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`,
      midX,
      midY,
      delta: penaltyDrop.to - penaltyDrop.from,
      reason: penaltyDrop.reason,
    };
  }, [penaltyDrop, boardSize]);

  const jumpArc = useMemo(() => {
    if (ghostSquare === null || jumpDest === null) return null;
    const a = squareToXY(ghostSquare, boardSize, 800);
    const b = squareToXY(jumpDest, boardSize, 800);
    const cx = Math.max(40, Math.min(760, (a.x + b.x) / 2 + (b.y < a.y ? -32 : 32)));
    const cy = Math.max(40, Math.min(760, (a.y + b.y) / 2));
    return {
      path: `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`,
      labelX: Math.max(52, Math.min(748, b.x)),
      labelY: Math.max(36, Math.min(768, b.y - cell * 0.3)),
      dest: jumpDest,
      isLadder: jumpDest > ghostSquare,
    };
  }, [ghostSquare, jumpDest, boardSize, cell]);

  return (
    <svg
      viewBox="-16 -16 832 832"
      className="w-full h-full max-w-[min(100%,calc(100dvh-250px))] max-h-[min(100%,calc(100dvh-250px))] aspect-square select-none drop-shadow-[0_24px_45px_rgba(0,0,0,0.72)]"
      role="img"
      aria-label={`Liar's Snakes and Ladders ${boardSize} square board`}
    >
      <defs>
        <clipPath id="board-clip">
          <rect x="0" y="0" width="800" height="800" rx="18" />
        </clipPath>

        <linearGradient id="frame-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#262f52" />
          <stop offset="50%" stopColor="#121830" />
          <stop offset="100%" stopColor="#232b4c" />
        </linearGradient>

        <linearGradient id="brass-rail" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="45%" stopColor="#d97706" />
          <stop offset="100%" stopColor="#92400e" />
        </linearGradient>

        <linearGradient id="ladder-rung" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fef3c7" />
          <stop offset="50%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#92400e" />
        </linearGradient>

        <radialGradient id="board-light" cx="50%" cy="22%" r="72%">
          <stop offset="0%" stopColor="rgba(167,139,250,0.14)" />
          <stop offset="55%" stopColor="rgba(15,23,42,0)" />
          <stop offset="100%" stopColor="rgba(2,6,23,0.46)" />
        </radialGradient>

        <radialGradient id="win-shrine" cx="50%" cy="50%" r="60%">
          <stop offset="0%" stopColor="rgba(251,191,36,0.52)" />
          <stop offset="65%" stopColor="rgba(245,158,11,0.18)" />
          <stop offset="100%" stopColor="rgba(245,158,11,0.04)" />
        </radialGradient>

        {SNAKE_PALETTES.map((pal, i) => (
          <linearGradient key={i} id={`snake-grad-${i}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={pal.hi} />
            <stop offset="48%" stopColor={pal.mid} />
            <stop offset="100%" stopColor={pal.lo} />
          </linearGradient>
        ))}

        {players.map((p) => (
          <radialGradient key={p.id} id={`pawn-grad-${p.id.replace(/[^a-zA-Z0-9_-]/g, "")}`} cx="32%" cy="26%" r="72%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.62" />
            <stop offset="28%" stopColor={p.avatarColor} stopOpacity="1" />
            <stop offset="100%" stopColor="#020617" stopOpacity="0.55" />
          </radialGradient>
        ))}

        <marker id="penalty-arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#fb7185" />
        </marker>
        <marker id="jump-arrow-up" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#34d399" />
        </marker>
        <marker id="jump-arrow-down" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#fb7185" />
        </marker>

        <filter id="soft-shadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="4" stdDeviation="4" floodColor="#020617" floodOpacity="0.65" />
        </filter>
      </defs>

      {/* Bevelled Obsidian Frame */}
      <rect x="-14" y="-14" width="828" height="828" rx="28" fill="url(#frame-grad)" stroke="rgba(251,191,36,0.34)" strokeWidth="2.5" />
      <rect x="-5" y="-5" width="810" height="810" rx="21" fill="none" stroke="rgba(2,6,23,0.9)" strokeWidth="6" />
      {/* Corner brass rivets */}
      {[
        [-3, -3],
        [803, -3],
        [-3, 803],
        [803, 803],
      ].map(([cx, cy], idx) => (
        <circle key={idx} cx={cx} cy={cy} r="4.5" fill="url(#brass-rail)" opacity="0.82" />
      ))}

      {/* Tiles Layer */}
      <g clipPath="url(#board-clip)">
        {tiles.map((t) => {
          const isWin = t.sq === boardSize;
          const isStart = t.sq === 1;
          const isLadderBase = ladderMap.has(t.sq);
          const isSnakeHead = snakeMap.has(t.sq);
          return (
            <g key={t.sq}>
              <rect
                x={t.x}
                y={t.y}
                width={cell}
                height={cell}
                fill={t.alt ? "#141c35" : "#1c2647"}
              />
              <rect
                x={t.x + 1.5}
                y={t.y + 1.5}
                width={cell - 3}
                height={cell - 3}
                rx="6"
                fill="none"
                stroke="rgba(255,255,255,0.045)"
                strokeWidth="1"
              />
              {isStart && (
                <>
                  <rect
                    x={t.x + 5}
                    y={t.y + 5}
                    width={cell - 10}
                    height={cell - 10}
                    rx="10"
                    fill="rgba(16,185,129,0.12)"
                    stroke="rgba(52,211,153,0.38)"
                    strokeWidth="1.5"
                    strokeDasharray="4 3"
                  />
                  <text
                    x={t.x + cell / 2}
                    y={t.y + cell - 9}
                    textAnchor="middle"
                    fill="#6ee7b7"
                    fontSize={cols === 8 ? 11 : 9.5}
                    fontWeight="800"
                    letterSpacing="1.1"
                  >
                    START
                  </text>
                </>
              )}
              {isWin && (
                <>
                  <rect x={t.x + 2} y={t.y + 2} width={cell - 4} height={cell - 4} rx="8" fill="url(#win-shrine)" stroke="#fbbf24" strokeWidth="2.5" />
                  <g transform={`translate(${t.x + cell / 2}, ${t.y + cell / 2 - 4})`} className="crown-bob">
                    <path
                      d="M -17 10 L -14 -8 L -5 -1 L 0 -13 L 5 -1 L 14 -8 L 17 10 Z"
                      fill="url(#brass-rail)"
                      stroke="#78350f"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                    />
                    <rect x="-15" y="10" width="30" height="5" rx="2.5" fill="#fde68a" opacity="0.85" />
                  </g>
                </>
              )}
              {isLadderBase && (
                <path
                  d={`M ${t.x + cell - 16} ${t.y + 18} L ${t.x + cell - 11} ${t.y + 12} L ${t.x + cell - 6} ${t.y + 18}`}
                  fill="none"
                  stroke="#34d399"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity="0.72"
                />
              )}
              {isSnakeHead && (
                <circle cx={t.x + cell - 11} cy={t.y + 13} r="3" fill="#fb7185" opacity="0.65" />
              )}
              <text
                x={t.x + 8}
                y={t.y + (cols === 8 ? 22 : 19)}
                fill={isWin ? "#fef08a" : isStart ? "#a7f3d0" : "#b8c7e0"}
                fontSize={cols === 8 ? 16 : 13.5}
                fontWeight="700"
                opacity={isWin ? 1 : 0.78}
              >
                {t.sq}
              </text>
            </g>
          );
        })}

        {/* Subtle overhead spotlight gradient */}
        <rect x="0" y="0" width="800" height="800" fill="url(#board-light)" pointerEvents="none" />

        {/* Brass / Timber Ladders Layer */}
        <g filter="url(#soft-shadow)">
          {layout.ladders.map(([from, to]) => {
            const a = squareToXY(from, boardSize, 800);
            const b = squareToXY(to, boardSize, 800);
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const len = Math.hypot(dx, dy) || 1;
            const ux = dx / len;
            const uy = dy / len;
            const nx = (-uy * (cols === 8 ? 13 : 11));
            const ny = (ux * (cols === 8 ? 13 : 11));
            const rungCount = Math.max(3, Math.floor(len / (cols === 8 ? 38 : 34)));
            const rungs = Array.from({ length: rungCount }, (_, i) => {
              const t = (i + 0.7) / (rungCount + 0.4);
              const px = a.x + dx * t;
              const py = a.y + dy * t;
              return { x1: px + nx, y1: py + ny, x2: px - nx, y2: py - ny };
            });

            return (
              <g key={`lad-${from}-${to}`}>
                {/* Rails dark rim */}
                <line x1={a.x + nx} y1={a.y + ny} x2={b.x + nx} y2={b.y + ny} stroke="#451a03" strokeWidth="9.5" strokeLinecap="round" opacity="0.65" />
                <line x1={a.x - nx} y1={a.y - ny} x2={b.x - nx} y2={b.y - ny} stroke="#451a03" strokeWidth="9.5" strokeLinecap="round" opacity="0.65" />
                {/* Rungs */}
                {rungs.map((r, i) => (
                  <g key={i}>
                    <line x1={r.x1} y1={r.y1} x2={r.x2} y2={r.y2} stroke="#451a03" strokeWidth="7" strokeLinecap="round" opacity="0.7" />
                    <line x1={r.x1} y1={r.y1} x2={r.x2} y2={r.y2} stroke="url(#ladder-rung)" strokeWidth="4.4" strokeLinecap="round" />
                  </g>
                ))}
                {/* Brass rails */}
                <line x1={a.x + nx} y1={a.y + ny} x2={b.x + nx} y2={b.y + ny} stroke="url(#brass-rail)" strokeWidth="6" strokeLinecap="round" />
                <line x1={a.x - nx} y1={a.y - ny} x2={b.x - nx} y2={b.y - ny} stroke="url(#brass-rail)" strokeWidth="6" strokeLinecap="round" />
                {/* Specular glint */}
                <line x1={a.x + nx - 1} y1={a.y + ny - 1} x2={b.x + nx - 1} y2={b.y + ny - 1} stroke="#fef9c3" strokeWidth="1.4" strokeLinecap="round" opacity="0.68" />
                <line x1={a.x - nx - 1} y1={a.y - ny - 1} x2={b.x - nx - 1} y2={b.y - ny - 1} stroke="#fef9c3" strokeWidth="1.4" strokeLinecap="round" opacity="0.68" />
              </g>
            );
          })}
        </g>

        {/* Sculpted Iridescent S-Curve Snakes Layer */}
        <g filter="url(#soft-shadow)">
          {snakes.map((s) => {
            const pal = SNAKE_PALETTES[s.palIdx];
            return (
              <g key={`snk-${s.from}-${s.to}`}>
                {/* Dark outline */}
                <path d={s.path} fill="none" stroke="#090d1f" strokeWidth="21" strokeLinecap="round" opacity="0.82" />
                {/* Jewel gradient body */}
                <path d={s.path} fill="none" stroke={`url(#snake-grad-${s.palIdx})`} strokeWidth="14.5" strokeLinecap="round" />
                {/* Belly diamond scale dashes */}
                <path d={s.path} fill="none" stroke={pal.belly} strokeWidth="5.2" strokeLinecap="round" strokeDasharray="3 15" opacity="0.55" />
                {/* Specular dorsal stripe */}
                <path d={s.path} fill="none" stroke="#ffffff" strokeWidth="1.7" strokeLinecap="round" strokeDasharray="16 14" opacity="0.24" />
                {/* Tapered tail tip */}
                <circle cx={s.end.x} cy={s.end.y} r="4.5" fill={pal.lo} stroke="#090d1f" strokeWidth="1.5" />
                {/* Sculpted Head */}
                <g transform={`translate(${s.start.x.toFixed(1)}, ${s.start.y.toFixed(1)}) rotate(${s.headAngleDeg.toFixed(1)})`}>
                  {/* Forked crimson tongue */}
                  <path
                    d="M 13 0 L 23 0 L 28 -4 M 23 0 L 28 4"
                    fill="none"
                    stroke="#fb7185"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {/* Head silhouette */}
                  <ellipse cx="2" cy="0" rx="13.5" ry="10.2" fill={pal.mid} stroke="#090d1f" strokeWidth="2.4" />
                  <ellipse cx="1" cy="-2.8" rx="8" ry="3.2" fill="#ffffff" opacity="0.2" />
                  {/* Eyes + slit pupils */}
                  <circle cx="5.5" cy="-4.6" r="3.2" fill={pal.eye} stroke="#090d1f" strokeWidth="1" />
                  <circle cx="5.5" cy="4.6" r="3.2" fill={pal.eye} stroke="#090d1f" strokeWidth="1" />
                  <ellipse cx="6.2" cy="-4.6" rx="1.1" ry="2.2" fill="#090d1f" />
                  <ellipse cx="6.2" cy="4.6" rx="1.1" ry="2.2" fill="#090d1f" />
                  {/* Nostrils */}
                  <circle cx="11.2" cy="-2" r="0.9" fill="#090d1f" />
                  <circle cx="11.2" cy="2" r="0.9" fill="#090d1f" />
                </g>
              </g>
            );
          })}
        </g>

        {/* Ghost Square Preview + Jump Arc */}
        {ghostSquare !== null && ghostType && (() => {
          const st = GHOST_STYLE[ghostType];
          const center = squareToXY(ghostSquare, boardSize, 800);
          return (
            <g pointerEvents="none">
              <rect
                x={center.x - cell * 0.44}
                y={center.y - cell * 0.44}
                width={cell * 0.88}
                height={cell * 0.88}
                rx="12"
                fill={st.fill}
                stroke={st.stroke}
                strokeWidth="3.5"
                className="ghost-pulse"
              />
              {jumpArc && (
                <>
                  <path
                    d={jumpArc.path}
                    fill="none"
                    stroke={jumpArc.isLadder ? "#34d399" : "#fb7185"}
                    strokeWidth="3.5"
                    strokeDasharray="7 6"
                    strokeLinecap="round"
                    markerEnd={jumpArc.isLadder ? "url(#jump-arrow-up)" : "url(#jump-arrow-down)"}
                    opacity="0.92"
                  />
                  <g transform={`translate(${jumpArc.labelX}, ${jumpArc.labelY})`}>
                    <rect x="-26" y="-12" width="52" height="22" rx="11" fill={jumpArc.isLadder ? "#10b981" : "#f43f5e"} stroke="#070b18" strokeWidth="2" />
                    <text x="0" y="3" textAnchor="middle" fill={jumpArc.isLadder ? "#052e16" : "#fff1f2"} fontSize="12" fontWeight="800">
                      → {jumpArc.dest}
                    </text>
                  </g>
                </>
              )}
            </g>
          );
        })()}

        {/* Penalty Drop Trajectory */}
        {penaltyCurve && (
          <g pointerEvents="none">
            <path
              d={penaltyCurve.path}
              fill="none"
              stroke="#070b18"
              strokeWidth="9"
              strokeLinecap="round"
              opacity="0.6"
            />
            <path
              d={penaltyCurve.path}
              fill="none"
              stroke="#fb7185"
              strokeWidth="5"
              strokeDasharray="9 6"
              strokeLinecap="round"
              markerEnd="url(#penalty-arrow)"
              className="penalty-dash"
            />
            <g transform={`translate(${penaltyCurve.midX}, ${penaltyCurve.midY})`}>
              <rect x="-32" y="-14" width="64" height="26" rx="13" fill="#e11d48" stroke="#fecdd3" strokeWidth="2" />
              <text x="0" y="4" textAnchor="middle" fill="#fff1f2" fontSize="13.5" fontWeight="800">
                {penaltyCurve.delta}
              </text>
            </g>
          </g>
        )}

        {/* 3D Glossy Enamel Pawns — TOPMOST layer */}
        {pawns.map(({ player, x, y, r }) => {
          const isActive = player.id === activePlayerId;
          const gradId = `pawn-grad-${player.id.replace(/[^a-zA-Z0-9_-]/g, "")}`;
          return (
            <g
              key={player.id}
              style={{
                transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`,
                transition: "transform 420ms cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            >
              {/* Contact shadow */}
              <ellipse cx="0" cy={r * 0.85} rx={r * 0.82} ry={r * 0.34} fill="#020617" opacity="0.62" />

              {/* Active turn pulsing WARM GOLD ring (NEVER cyan) */}
              {isActive && (
                <circle
                  cx="0"
                  cy="0"
                  r={r + 6.5}
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth="3.5"
                  className="active-halo-pulse"
                />
              )}

              {/* Snake Shield ring — CYAN exclusively */}
              {player.hasShield && (
                <circle
                  cx="0"
                  cy="0"
                  r={r + (isActive ? 10.5 : 5)}
                  fill="rgba(34,211,238,0.08)"
                  stroke="#22d3ee"
                  strokeWidth="2.8"
                  strokeDasharray="6 3"
                />
              )}

              {/* Enamel body */}
              <circle cx="0" cy="0" r={r} fill={`url(#${gradId})`} stroke={isActive ? "#fef3c7" : "#f8fafc"} strokeWidth="2.4" />
              {/* Glossy top-left sheen */}
              <ellipse cx={-r * 0.28} cy={-r * 0.32} rx={r * 0.42} ry={r * 0.24} fill="#ffffff" opacity="0.45" transform={`rotate(-28 ${-r * 0.28} ${-r * 0.32})`} />

              {/* Centered initials */}
              <text
                x="0"
                y={r * 0.28}
                textAnchor="middle"
                fill="#ffffff"
                fontSize={Math.max(10, r * 0.72)}
                fontWeight="800"
                style={{ textShadow: "0 1px 2px rgba(0,0,0,0.7)" }}
              >
                {initials(player.name)}
              </text>

              {/* Corner shield crystal glint */}
              {player.hasShield && (
                <g transform={`translate(${r * 0.68}, ${-r * 0.68})`}>
                  <path
                    d="M 0 -7 L 6 -4 L 6 1.5 C 6 5 3 7.5 0 8.5 C -3 7.5 -6 5 -6 1.5 L -6 -4 Z"
                    fill="#0891b2"
                    stroke="#a5f3fc"
                    strokeWidth="1.4"
                  />
                </g>
              )}
            </g>
          );
        })}
      </g>
    </svg>
  );
}
