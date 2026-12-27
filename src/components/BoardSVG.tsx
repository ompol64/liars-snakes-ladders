import { BOARD_LAYOUTS, squareToXY } from "../../shared/boards.ts";
import type { BoardSize } from "../../shared/types.ts";

interface Player { id: string; name: string; avatarColor: string; position: number; hasShield: boolean; }
interface Props {
  boardSize: BoardSize;
  players: Player[];
  activePlayerId: string | null;
  ghostSquare?: number | null;
  ghostType?: "win" | "ladder" | "snake" | "bluff" | "honest" | null;
  penaltyDrop?: { from: number; to: number } | null;
}

const GHOST_COLORS: Record<string, string> = {
  win: "#fbbf24",
  ladder: "#10b981",
  snake: "#f43f5e",
  bluff: "#d946ef",
  honest: "#0ea5e9",
};

export default function BoardSVG({ boardSize, players, activePlayerId, ghostSquare, ghostType, penaltyDrop }: Props) {
  const cols = boardSize === 64 ? 8 : 10;
  const cell = 800 / cols;

  const tiles = Array.from({ length: boardSize }, (_, i) => i + 1);

  const bySquare: Record<number, Player[]> = {};
  for (const p of players) {
    (bySquare[p.position] ??= []).push(p);
  }

  const ladderMap = new Map(BOARD_LAYOUTS[boardSize].ladders);
  const snakeMap = new Map(BOARD_LAYOUTS[boardSize].snakes);

  return (
    <svg viewBox="0 0 800 800" className="block w-full h-full max-w-full max-h-full aspect-square rounded-2xl bg-slate-900">
      <defs>
        <marker id="penalty-arrow" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto" markerUnits="strokeWidth">
          <path d="M0,0 L0,6 L9,3 z" fill="#ef4444" />
        </marker>
      </defs>

      {/* outer frame */}
      <rect x={1} y={1} width={798} height={798} fill="none" stroke="#334155" strokeWidth={2} rx={12} />

      {/* tiles */}
      {tiles.map(sq => {
        const { x, y } = squareToXY(sq, boardSize, 800);
        const col = Math.floor((x - cell / 2) / cell);
        const row = Math.floor((y - cell / 2) / cell);
        const dark = (col + row) % 2 === 0;
        const isStart = sq === 1;
        const isFinish = sq === boardSize;
        return (
          <g key={sq}>
            <rect x={x - cell / 2 + 2} y={y - cell / 2 + 2} width={cell - 4} height={cell - 4}
              fill={dark ? "#1e293b" : "#0f172a"} stroke="#334155" strokeWidth={1} rx={4} />
            <text x={x - cell / 2 + 8} y={y - cell / 2 + 16} fontSize={13} fontWeight="bold"
              fill={isStart ? "#22d3ee" : isFinish ? "#fbbf24" : "#cbd5e1"}>
              {sq}
            </text>
            {isFinish && (
              <text x={x} y={y + 6} textAnchor="middle" fontSize={22} fill="#fbbf24">👑</text>
            )}
            {isStart && (
              <text x={x} y={y + 6} textAnchor="middle" fontSize={14} fill="#22d3ee">START</text>
            )}
          </g>
        );
      })}

      {/* ladders */}
      {BOARD_LAYOUTS[boardSize].ladders.map(([from, to], i) => {
        const a = squareToXY(from, boardSize, 800);
        const b = squareToXY(to, boardSize, 800);
        const dx = b.x - a.x, dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        const nx = -dy / len, ny = dx / len;
        const off = 7;
        const rungs = 6;
        return (
          <g key={`ladder-${i}`}>
            {/* shadow rails */}
            <line x1={a.x + nx * off + 1} y1={a.y + ny * off + 1} x2={b.x + nx * off + 1} y2={b.y + ny * off + 1} stroke="#000" strokeWidth={4} opacity={0.4} />
            <line x1={a.x - nx * off + 1} y1={a.y - ny * off + 1} x2={b.x - nx * off + 1} y2={b.y - ny * off + 1} stroke="#000" strokeWidth={4} opacity={0.4} />
            {/* rails */}
            <line x1={a.x + nx * off} y1={a.y + ny * off} x2={b.x + nx * off} y2={b.y + ny * off} stroke="#fbbf24" strokeWidth={3} />
            <line x1={a.x - nx * off} y1={a.y - ny * off} x2={b.x - nx * off} y2={b.y - ny * off} stroke="#fbbf24" strokeWidth={3} />
            {Array.from({ length: rungs }).map((_, r) => {
              const t = (r + 1) / (rungs + 1);
              const x = a.x + dx * t, y = a.y + dy * t;
              return <line key={r} x1={x + nx * off} y1={y + ny * off} x2={x - nx * off} y2={y - ny * off} stroke="#f59e0b" strokeWidth={2} />;
            })}
          </g>
        );
      })}

      {/* snakes */}
      {BOARD_LAYOUTS[boardSize].snakes.map(([from, to], i) => {
        const a = squareToXY(from, boardSize, 800);
        const b = squareToXY(to, boardSize, 800);
        // control points for S-curve, clamped to 36..764
        const clamp = (v: number) => Math.min(764, Math.max(36, v));
        const cx1 = clamp(a.x + (b.x - a.x) * 0.25 + 60);
        const cy1 = clamp(a.y + (b.y - a.y) * 0.1 - 80);
        const cx2 = clamp(a.x + (b.x - a.x) * 0.75 - 60);
        const cy2 = clamp(a.y + (b.y - a.y) * 0.9 + 80);
        const colors = ["#ef4444", "#8b5cf6", "#ec4899", "#f97316"];
        const color = colors[i % colors.length];
        const path = `M ${a.x} ${a.y} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${b.x} ${b.y}`;
        return (
          <g key={`snake-${i}`}>
            {/* outer shadow/outline */}
            <path d={path} fill="none" stroke="#000" strokeWidth={10} strokeLinecap="round" opacity={0.35} />
            {/* body */}
            <path d={path} fill="none" stroke={color} strokeWidth={7} strokeLinecap="round" />
            {/* belly dashes */}
            <path d={path} fill="none" stroke="#fca5a5" strokeWidth={2} strokeDasharray="4 8" strokeLinecap="round" opacity={0.7} />
            {/* head */}
            <circle cx={a.x} cy={a.y} r={10} fill={color} stroke="#1e293b" strokeWidth={2} />
            <circle cx={a.x - 3} cy={a.y - 3} r={2} fill="white" />
            <circle cx={a.x + 3} cy={a.y - 3} r={2} fill="white" />
            <line x1={a.x} y1={a.y + 8} x2={a.x - 5} y2={a.y + 15} stroke={color} strokeWidth={2} strokeLinecap="round" />
            <line x1={a.x} y1={a.y + 8} x2={a.x + 5} y2={a.y + 15} stroke={color} strokeWidth={2} strokeLinecap="round" />
            {/* tail */}
            <circle cx={b.x} cy={b.y} r={4} fill={color} />
          </g>
        );
      })}

      {/* ghost preview */}
      {ghostSquare && ghostType && (() => {
        const { x, y } = squareToXY(ghostSquare, boardSize, 800);
        const color = GHOST_COLORS[ghostType];
        const jumpTarget = ladderMap.get(ghostSquare) ?? snakeMap.get(ghostSquare);
        return (
          <g className="ghost-pulse">
            <rect x={x - cell / 2 + 3} y={y - cell / 2 + 3} width={cell - 6} height={cell - 6}
              fill={color} fillOpacity={0.35} stroke={color} strokeWidth={3} rx={6} />
            <circle cx={x} cy={y} r={cell / 2 - 4} fill="none" stroke={color} strokeWidth={2} strokeDasharray="4 3" />
            {jumpTarget !== undefined && (
              <>
                <line x1={x} y1={y} x2={squareToXY(jumpTarget, boardSize, 800).x} y2={squareToXY(jumpTarget, boardSize, 800).y}
                  stroke={color} strokeWidth={2} strokeDasharray="6 4" />
                <text x={x} y={y - cell / 2 - 4} textAnchor="middle" fontSize={11} fontWeight="bold" fill={color}>
                  {ladderMap.has(ghostSquare) ? `Ladder → ${jumpTarget}` : `Snake → ${jumpTarget}`}
                </text>
              </>
            )}
          </g>
        );
      })()}

      {/* penalty drop arrow */}
      {penaltyDrop && (() => {
        const a = squareToXY(penaltyDrop.from, boardSize, 800);
        const b = squareToXY(penaltyDrop.to, boardSize, 800);
        const drop = penaltyDrop.from - penaltyDrop.to;
        const badge = drop >= 10 ? "-10" : "-8";
        return (
          <g>
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#ef4444" strokeWidth={3} strokeDasharray="8 4" markerEnd="url(#penalty-arrow)" />
            <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 8} textAnchor="middle" fontSize={14} fontWeight="bold" fill="#ef4444">
              {badge}
            </text>
          </g>
        );
      })()}

      {/* pawns topmost */}
      {Object.entries(bySquare).map(([sqStr, ps]) => {
        const sq = Number(sqStr);
        const { x, y } = squareToXY(sq, boardSize, 800);
        const n = ps.length;
        return ps.map((p, i) => {
          const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
          const radius = n > 1 ? 16 : 0;
          const offX = Math.cos(angle) * radius;
          const offY = Math.sin(angle) * radius;
          const isActive = p.id === activePlayerId;
          return (
            <g key={p.id} transform={`translate(${x + offX}, ${y + offY})`} style={{ transition: "transform 420ms cubic-bezier(0.22, 1, 0.36, 1)" }}>
              {isActive && (
                <circle r={18} fill="none" stroke="#fbbf24" strokeWidth={3} className="ghost-pulse" />
              )}
              {p.hasShield && (
                <circle r={22} fill="none" stroke="#22d3ee" strokeWidth={2} />
              )}
              <circle r={13} fill={p.avatarColor} stroke="white" strokeWidth={2} />
              <text textAnchor="middle" y={4} fontSize={11} fill="white" fontWeight="bold">
                {p.name.charAt(0).toUpperCase()}
              </text>
            </g>
          );
        });
      })}
    </svg>
  );
}
