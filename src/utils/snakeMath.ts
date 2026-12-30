import { squareToXY } from "../../shared/boards.ts";
import type { BoardSize } from "../../shared/types.ts";

export interface Point {
  x: number;
  y: number;
}

export interface SnakeCurve {
  from: number;
  to: number;
  start: Point;
  c1: Point;
  c2: Point;
  end: Point;
  path: string;
  headAngleDeg: number;
  perpDeviation1: number;
  perpDeviation2: number;
}

export const SNAKE_BOUND_MIN = 36;
export const SNAKE_BOUND_MAX = 764;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function perpDist(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  return Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / len;
}

export function computeSnakeCurve(from: number, to: number, boardSize: BoardSize): SnakeCurve {
  const start = squareToXY(from, boardSize, 800);
  const end = squareToXY(to, boardSize, 800);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const dist = Math.hypot(dx, dy) || 1;

  const nx = -dy / dist;
  const ny = dx / dist;
  const sign = (from + to) % 2 === 0 ? 1 : -1;
  const amp = clamp(dist * 0.42, 46, 94);

  const c1: Point = {
    x: clamp(start.x + dx * 0.28 + nx * amp * sign, SNAKE_BOUND_MIN, SNAKE_BOUND_MAX),
    y: clamp(start.y + dy * 0.28 + ny * amp * sign, SNAKE_BOUND_MIN, SNAKE_BOUND_MAX),
  };
  const c2: Point = {
    x: clamp(start.x + dx * 0.72 - nx * amp * sign, SNAKE_BOUND_MIN, SNAKE_BOUND_MAX),
    y: clamp(start.y + dy * 0.72 - ny * amp * sign, SNAKE_BOUND_MIN, SNAKE_BOUND_MAX),
  };

  // Head points outward away from the first body tangent
  const tx = c1.x - start.x;
  const ty = c1.y - start.y;
  const headAngleDeg = (Math.atan2(-ty, -tx) * 180) / Math.PI;

  return {
    from,
    to,
    start,
    c1,
    c2,
    end,
    path: `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} C ${c1.x.toFixed(1)} ${c1.y.toFixed(1)}, ${c2.x.toFixed(1)} ${c2.y.toFixed(1)}, ${end.x.toFixed(1)} ${end.y.toFixed(1)}`,
    headAngleDeg,
    perpDeviation1: perpDist(c1, start, end),
    perpDeviation2: perpDist(c2, start, end),
  };
}

export function getPawnOffsets(count: number, spread: number): Point[] {
  if (count <= 1) return [{ x: 0, y: 0 }];
  if (count === 2) {
    return [
      { x: -spread * 0.9, y: 0 },
      { x: spread * 0.9, y: 0 },
    ];
  }
  if (count === 3) {
    return [
      { x: 0, y: -spread * 0.85 },
      { x: -spread * 0.9, y: spread * 0.7 },
      { x: spread * 0.9, y: spread * 0.7 },
    ];
  }
  if (count === 4) {
    const s = spread * 0.82;
    return [
      { x: -s, y: -s },
      { x: s, y: -s },
      { x: -s, y: s },
      { x: s, y: s },
    ];
  }
  if (count === 5) {
    return [
      { x: -spread * 1.25, y: -spread * 0.25 },
      { x: 0, y: -spread * 0.25 },
      { x: spread * 1.25, y: -spread * 0.25 },
      { x: -spread * 0.65, y: spread * 1.05 },
      { x: spread * 0.65, y: spread * 1.05 },
    ];
  }
  if (count === 6) {
    return [
      { x: -spread * 1.25, y: -spread * 0.25 },
      { x: 0, y: -spread * 0.25 },
      { x: spread * 1.25, y: -spread * 0.25 },
      { x: -spread * 1.25, y: spread * 1.05 },
      { x: 0, y: spread * 1.05 },
      { x: spread * 1.25, y: spread * 1.05 },
    ];
  }
  if (count === 7) {
    return [
      { x: -spread * 1.1, y: -spread * 0.15 },
      { x: 0, y: -spread * 0.15 },
      { x: spread * 1.1, y: -spread * 0.15 },
      { x: -spread * 1.65, y: spread * 1.1 },
      { x: -spread * 0.55, y: spread * 1.1 },
      { x: spread * 0.55, y: spread * 1.1 },
      { x: spread * 1.65, y: spread * 1.1 },
    ];
  }
  if (count === 8) {
    return [
      { x: -spread * 1.65, y: -spread * 0.15 },
      { x: -spread * 0.55, y: -spread * 0.15 },
      { x: spread * 0.55, y: -spread * 0.15 },
      { x: spread * 1.65, y: -spread * 0.15 },
      { x: -spread * 1.65, y: spread * 1.1 },
      { x: -spread * 0.55, y: spread * 1.1 },
      { x: spread * 0.55, y: spread * 1.1 },
      { x: spread * 1.65, y: spread * 1.1 },
    ];
  }
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
    return { x: Math.cos(angle) * spread * 1.15, y: Math.sin(angle) * spread * 1.15 };
  });
}
