# ARCHITECTURE: Liar's Snakes & Ladders

## 1. Recommended Stack
- **Frontend:** React + TypeScript + Vite + Tailwind CSS (mobile-first portrait layout; scales cleanly on desktop).
- **Board Rendering:** Responsive **SVG board** (smooth CSS pawn hop curves, zero canvas hit-test bugs) + HTML5 **Canvas** solely for exporting the `Liar Receipt` PNG.
- **Audio:** Browser **Web Audio API** synthesizer helper (`src/audio/sfx.ts`) — zero external audio dependencies.
- **Real-time Server (Authoritative Room Pattern):**
  - **Recommended:** **PartyServer** (`partyserver` + `partysocket`) on Cloudflare Workers Durable Objects (free-tier friendly, hibernation support; NOTE: hosted PartyKit shut down Oct 23, 2026 — do NOT use legacy `*.partykit.dev` or `npx partykit deploy` APIs).
  - **Alternative:** **Node.js + Express + Socket.IO** room manager on an always-on host.
- **Decoupling Rule:** Keep the pure game engine in `/shared/engine.ts` with zero DOM or network dependencies so the exact same reducer runs in **Local Bot Mode** (Phase 1) and the **Authoritative Server** (Phase 2).

## 2. Suggested Folder Structure
```text
/
├── CLAUDE.md
├── docs/
│   ├── GAME_SPEC.md
│   └── ARCHITECTURE.md
├── shared/
│   ├── types.ts         # Player, RoomPhase, ClientEvent, ServerEvent
│   ├── boards.ts        # Verified 64-square & 100-square snake/ladder maps
│   ├── engine.ts        # Pure state transitions (deterministic, zero side effects)
│   └── bots.ts          # Bot decision heuristics + quip pools
├── server/
│   └── room.ts          # Authoritative WebSocket room + timers + projection filter
└── src/
    ├── App.tsx
    ├── net/transport.ts # Unified interface: LocalTransport | SocketTransport
    ├── components/
    │   ├── Lobby.tsx
    │   ├── BoardSVG.tsx
    │   ├── ActionBar.tsx      # Roll / Claim 1-6 / CAP! / PASS controls
    │   ├── SpotlightModal.tsx # 1.8s heartbeat CAP reveal
    │   ├── ReactionOverlay.tsx
    │   └── LiarReceipt.tsx    # Canvas PNG generator + share buttons
    └── audio/sfx.ts
```

## 3. Core Data Shapes (`shared/types.ts`)
```ts
export type RoomPhase =
  | "LOBBY"
  | "ROLLING"
  | "DECLARING"
  | "CHALLENGING"
  | "REVEALING"
  | "RESOLVING"
  | "GAME_OVER";

export interface PlayerPublic {
  id: string;
  name: string;
  avatarColor: string;
  isBot: boolean;
  botPersona?: "greedy" | "paranoid" | "chaos";
  position: number;
  hasShield: boolean;
  connected: boolean;
  isHost: boolean;
}

export interface PlayerStats {
  liesAttempted: number;
  liesSucceeded: number;
  liesCaught: number;
  bluffsCaught: number;
  falseCaps: number;
  snakesRidden: number;
  laddersClimbed: number;
  highestSquareBeforeDrop: number;
}

export interface ActiveTurnView {
  playerId: string;
  phase: RoomPhase;
  phaseEndsAt: number;
  hasRolled: boolean;
  claimedRoll: number | null;
  previewLanding: number | null;
  isWinningClaim: boolean;
  passedPlayerIds: string[];
  challengerId: string | null;
  consecutiveSixes: number;
  actualRoll?: number;
  wasLie?: boolean;
  penaltyDrop?: {
    playerId: string;
    from: number;
    to: number;
    reason: "LIAR_CAUGHT" | "FALSE_CAP";
  } | null;
}

export interface ClientStateProjection {
  roomCode: string;
  boardSize: 64 | 100;
  phase: RoomPhase;
  turnNumber: number;
  players: PlayerPublic[];
  turn: ActiveTurnView;
  winnerId: string | null;
  receipt?: {
    statsByPlayer: Record<string, PlayerStats>;
    pettiestMoment: string;
  };
}
```

## 4. Authoritative Server Projection Rule (ANTI-CHEAT INVARIANT)
Before sending ANY state update to `recipientId`, pass `serverState` through `projectStateForPlayer(serverState, recipientId)`:
1. If phase is `DECLARING` or `CHALLENGING`: include `actualRoll` **ONLY** when `recipientId === serverState.turn.playerId`; strip it for everyone else.
2. If phase is `REVEALING` AND `challengerId !== null`: expose `actualRoll` and `wasLie` to all players.
3. If phase is `RESOLVING` AND `challengerId === null` (everyone passed): **DO NOT** expose `actualRoll` to non-active players.
4. Strip `receipt` / `statsByPlayer` from every payload until `phase === "GAME_OVER"`.
5. Never accept client-supplied positions, dice values, or timers—clients emit intents only.

## 5. Wire Protocol (JSON Events)
**Client -> Server (`ClientEvent`):**
- `JOIN_ROOM` `{ name, avatarColor, sessionToken }`
- `UPDATE_SETTINGS` `{ boardSize, turnSpeed }` (host only, lobby only)
- `ADD_BOT` `{ persona }` / `REMOVE_PLAYER` `{ targetId }` (host only, lobby only)
- `START_GAME` `{}` (host only, >= 2 players)
- `ROLL_DIE` `{}` (active player only, phase `ROLLING`)
- `DECLARE_ROLL` `{ claimedRoll: 1..6 }` (active player only, phase `DECLARING`)
- `CALL_CAP` `{}` (non-active player only, phase `CHALLENGING`, first accepted wins)
- `PASS_CHALLENGE` `{}` (non-active player only, phase `CHALLENGING`)
- `SEND_REACTION` `{ emoji, targetPlayerId }` (rate-limited server-side)
- `REMATCH` `{}` (host only, phase `GAME_OVER`)

**Server -> Client (`ServerEvent`):**
- `STATE_SYNC` `{ state: ClientStateProjection }`
- `REACTION_BROADCAST` `{ fromId, targetId, emoji, id }`
- `BOT_QUIP` `{ botId, text }`
- `ERROR` `{ message }`

## 6. Mobile Reconnection & Resilience
- Client persists a random `sessionToken` per room in `localStorage`.
- On reconnect, server matches `sessionToken` to the existing player seat, restores `connected = true`, and emits `STATE_SYNC`.
- Phase timeout automatically triggers safe fallbacks (auto-roll / auto-declare honest / auto-pass) so a dropped mobile connection never freezes the room.
- Rooms with 0 connected humans for > 10 minutes hibernate or clean up cleanly.
