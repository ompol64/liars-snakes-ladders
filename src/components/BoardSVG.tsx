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
  win: "rgba(34,197,94,0.5)",
  ladder: "rgba(251,191,36,0.5)",
  snake: "rgba(239,68,68,0.5)",
  bluff: "rgba(239,68,68,0.35)",
  honest: "rgba(59,130,246,0.35)",
};

export default function BoardSVG({ boardSize, players, activePlayerId, ghostSquare, ghostType, penaltyDrop }: Props) {
  const cols = boardSize === 64 ? 8 : 10;
  const cell = 800 / cols;

  const tiles = Array.from({ length: boardSize }, (_, i) => i + 1);

  // group pawns by square
  const bySquare: Record<number, Player[]> = {};
  for (const p of players) {
    (bySquare[p.position] ??= []).push(p);
  }

  return (
    <svg viewBox="0 0 800 800" className="block w-full h-full max-w-full max-h-full aspect-square rounded-2xl bg-slate-900">
      {/* tiles */}
      {tiles.map(sq => {
        const { x, y } = squareToXY(sq, boardSize, 800);
        const col = Math.floor((x - cell/2) / cell);
        const row = Math.floor((y - cell/2) / cell);
        const dark = (col + row) % 2 === 0;
        return (
          <g key={sq}>
            <rect x={x - cell/2} y={y - cell/2} width={cell} height={cell}
              fill={dark ? "#1e293b" : "#0f172a"} stroke="#334155" strokeWidth={1} />
            <text x={x - cell/2 + 6} y={y - cell/2 + 14} fontSize={10} fill="#94a3b8">{sq}</text>
            {sq === boardSize && (
              <text x={x} y={y + 4} textAnchor="middle" fontSize={20} fill="#fbbf24">👑</text>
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
        const off = 6;
        const rungs = 5;
        return (
          <g key={`ladder-${i}`}>
            <line x1={a.x + nx*off} y1={a.y + ny*off} x2={b.x + nx*off} y2={b.y + ny*off} stroke="#fbbf24" strokeWidth={3} />
            <line x1={a.x - nx*off} y1={a.y - ny*off} x2={b.x - nx*off} y2={b.y - ny*off} stroke="#fbbf24" strokeWidth={3} />
            {Array.from({ length: rungs }).map((_, r) => {
              const t = (r + 1) / (rungs + 1);
              const x = a.x + dx * t, y = a.y + dy * t;
              return <line key={r} x1={x + nx*off} y1={y + ny*off} x2={x - nx*off} y2={y - ny*off} stroke="#fbbf24" strokeWidth={2} />;
            })}
          </g>
        );
      })}

      {/* snakes */}
      {BOARD_LAYOUTS[boardSize].snakes.map(([from, to], i) => {
        const a = squareToXY(from, boardSize, 800);
        const b = squareToXY(to, boardSize, 800);
        const cx = Math.min(764, Math.max(36, (a.x + b.x) / 2 + 40));
        const cy = Math.min(764, Math.max(36, (a.y + b.y) / 2 - 40));
        const colors = ["#ef4444", "#8b5cf6", "#ec4899", "#f97316"];
        const color = colors[i % colors.length];
        return (
          <g key={`snake-${i}`}>
            <path d={`M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}`} fill="none" stroke={color} strokeWidth={6} strokeLinecap="round" />
            <circle cx={b.x} cy={b.y} r={5} fill={color} />
            <circle cx={a.x} cy={a.y} r={8} fill={color} />
            <circle cx={a.x - 3} cy={a.y - 2} r={1.5} fill="white" />
            <circle cx={a.x + 3} cy={a.y - 2} r={1.5} fill="white" />
            <line x1={a.x} y1={a.y + 6} x2={a.x - 4} y2={a.y + 12} stroke={color} strokeWidth={2} />
            <line x1={a.x} y1={a.y + 6} x2={a.x + 4} y2={a.y + 12} stroke={color} strokeWidth={2} />
          </g>
        );
      })}

      {/* ghost preview */}
      {ghostSquare && ghostType && (() => {
        const { x, y } = squareToXY(ghostSquare, boardSize, 800);
        return <rect x={x - cell/2 + 4} y={y - cell/2 + 4} width={cell - 8} height={cell - 8}
          fill={GHOST_COLORS[ghostType]} stroke="white" strokeDasharray="4 2" rx={6} />;
      })()}

      {/* penalty drop line */}
      {penaltyDrop && (() => {
        const a = squareToXY(penaltyDrop.from, boardSize, 800);
        const b = squareToXY(penaltyDrop.to, boardSize, 800);
        return <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="red" strokeWidth={2} strokeDasharray="6 4" />;
      })()}

      {/* pawns topmost */}
      {Object.entries(bySquare).map(([sqStr, ps]) => {
        const sq = Number(sqStr);
        const { x, y } = squareToXY(sq, boardSize, 800);
        return ps.map((p, i) => {
          const offX = (i - (ps.length - 1) / 2) * 14;
          const offY = (i % 2) * 6;
          const isActive = p.id === activePlayerId;
          return (
            <g key={p.id}>
              {isActive && <circle cx={x + offX} cy={y + offY} r={16} fill="none" stroke="#fbbf24" strokeWidth={3} />}
              {p.hasShield && <circle cx={x + offX} cy={y + offY} r={20} fill="none" stroke="#22d3ee" strokeWidth={2} />}
              <circle cx={x + offX} cy={y + offY} r={12} fill={p.avatarColor} stroke="white" strokeWidth={2} />
              <text x={x + offX} y={y + offY + 4} textAnchor="middle" fontSize={10} fill="white" fontWeight="bold">
                {p.name.charAt(0).toUpperCase()}
              </text>
            </g>
          );
        });
      })}
    </svg>
  );
}
