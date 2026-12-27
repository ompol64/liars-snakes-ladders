# CLAUDE.md — Engineering Rules for Liar's Snakes & Ladders

## Priority Order
1. Read `docs/GAME_SPEC.md` and `docs/ARCHITECTURE.md` before writing code.
2. Correctness & anti-cheat projection invariants ALWAYS beat visual shortcuts.
3. Build incrementally—complete and verify only the requested phase; do not jump ahead.

## Strict Coding Rules
- **Pure Game Logic:** Keep all board math, overshoot bounce, penalty drops, shield logic, and win checks in `shared/engine.ts` with zero imports from React, `window`, or WebSocket SDKs.
- **Zero Client Trust:** Never roll `Math.random()` dice inside React components for gameplay; always go through `LocalTransport` or `SocketTransport`.
- **Anti-Cheat First:** Whenever touching `server/room.ts` or projection helpers, ensure opponents never receive `actualRoll` before a `CAP!` reveal and never receive `statsByPlayer` before `GAME_OVER`.
- **Single Source of Board Truth:** Serpentine coordinate calculation (`square -> {x, y}`) lives in one shared tested helper used by `BoardSVG` and pawn animations.
- **No Unrequested Dependencies:** Do not add heavy animation engines, databases, auth providers, or third-party MP3 assets. Use SVG + CSS transitions + Web Audio API synthesis + HTML5 `<canvas>` for the receipt PNG.
- **Check Installed SDK Types:** When implementing PartyServer (`partyserver` / `partysocket` on Cloudflare Workers) or Socket.IO, inspect installed TypeScript definitions in `node_modules` first rather than relying on deprecated legacy PartyKit APIs.

## UI & Mobile Ergonomics
- Design **portrait mobile (`390x844`) FIRST**, then scale gracefully to desktop (`max-w-lg` centered board stage with side feed on wide screens).
- Keep the **CAP!** button huge, crimson, thumb-reachable, and unmistakable during `CHALLENGING`.
- Every timed phase renders a smooth shrinking progress bar driven by `phaseEndsAt`.
- Keep copy ultra-short (`"YOUR ROLL"`, `"BLUFF OR HONEST?"`, `"FINAL CAP!"`)—no tutorial walls.

## Definition of Done
- TypeScript compiles cleanly with zero `any` leaks on wire events.
- Verify core edge cases: Square `1` penalty clamp, overshoot bounce-back on `64`/`100`, Snake Shield blocking board snakes but NOT Penalty Snakes, winning claim triggering the 8s `FINAL CAP!` window, and `consecutiveSixes` cap at 2 bonus rolls.
- Finish each phase with passing tests, passing `npm run build`, and concise manual test steps.
