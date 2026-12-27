import type { BoardSize } from "./types.ts";

export const BOARD_LAYOUTS: Record<BoardSize, { ladders: [number, number][]; snakes: [number, number][] }> = {
  64: {
    ladders: [[4, 14], [9, 31], [20, 38], [28, 46], [40, 53], [51, 60]],
    snakes: [[17, 7], [26, 11], [34, 19], [44, 25], [52, 32], [58, 39], [63, 42]],
  },
  100: {
    ladders: [[2, 38], [7, 14], [8, 31], [15, 26], [21, 42], [28, 84], [36, 44], [51, 67], [71, 91], [78, 98], [87, 94]],
    snakes: [[16, 6], [46, 25], [49, 11], [62, 19], [64, 60], [74, 53], [89, 68], [92, 88], [95, 75], [99, 78]],
  },
};

export function getLadderMap(size: BoardSize): Map<number, number> {
  return new Map(BOARD_LAYOUTS[size].ladders);
}
export function getSnakeMap(size: BoardSize): Map<number, number> {
  return new Map(BOARD_LAYOUTS[size].snakes);
}

export function squareToXY(square: number, boardSize: BoardSize, canvasSize = 800): { x: number; y: number } {
  const cols = boardSize === 64 ? 8 : 10;
  const cell = canvasSize / cols;
  const idx = square - 1;
  const rowFromBottom = Math.floor(idx / cols); // 0 bottom
  const row = (cols - 1) - rowFromBottom; // canvas top-origin
  const posInRow = idx % cols;
  const col = rowFromBottom % 2 === 0 ? posInRow : (cols - 1) - posInRow;
  return { x: col * cell + cell / 2, y: row * cell + cell / 2 };
}
