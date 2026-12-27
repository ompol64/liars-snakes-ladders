export type BoardSize = 64 | 100;
export type TurnSpeed = "fast" | "relaxed";
export type BotPersona = "greedy" | "paranoid" | "chaos";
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
  botPersona?: BotPersona;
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

export interface PenaltyDrop {
  playerId: string;
  from: number;
  to: number;
  reason: "LIAR_CAUGHT" | "FALSE_CAP";
}

export interface MoveResolution {
  playerId: string;
  from: number;
  to: number;
  claimedRoll: number;
  actualRoll: number;
  wasLie: boolean;
  capCalled: boolean;
  challengerId: string | null;
  penaltyDrop: PenaltyDrop | null;
  landedOn: "snake" | "ladder" | "none";
  bonusTurn: boolean;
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
  penaltyDrop?: PenaltyDrop | null;
}

export interface GameReceipt {
  statsByPlayer: Record<string, PlayerStats>;
  pettiestMoment: string;
  winnerId: string;
  totalTurns: number;
}

export interface ClientStateProjection {
  roomCode: string;
  boardSize: BoardSize;
  phase: RoomPhase;
  turnNumber: number;
  players: PlayerPublic[];
  turn: ActiveTurnView;
  turnSpeed: TurnSpeed;
  winnerId: string | null;
  receipt?: GameReceipt;
}

export interface InternalTurnState {
  playerId: string;
  phase: RoomPhase;
  phaseEndsAt: number;
  hasRolled: boolean;
  actualRoll: number | null;
  claimedRoll: number | null;
  previewLanding: number | null;
  isWinningClaim: boolean;
  passedPlayerIds: string[];
  challengerId: string | null;
  consecutiveSixes: number;
  wasLie: boolean | null;
  penaltyDrop: PenaltyDrop | null;
  lastResolution: MoveResolution | null;
  actualRollRevealed: boolean;
}

export interface ServerState {
  roomCode: string;
  boardSize: BoardSize;
  turnSpeed: TurnSpeed;
  phase: RoomPhase;
  turnNumber: number;
  players: PlayerPublic[];
  stats: Record<string, PlayerStats>;
  turn: InternalTurnState;
  winnerId: string | null;
  receipt?: GameReceipt;
  pettiestMoment: string;
  consecutiveSixes: number;
}

export type ClientEvent =
  | { type: "JOIN_ROOM"; name: string; avatarColor: string; sessionToken: string }
  | { type: "UPDATE_SETTINGS"; boardSize: BoardSize; turnSpeed: TurnSpeed }
  | { type: "ADD_BOT"; persona: BotPersona }
  | { type: "REMOVE_PLAYER"; targetId: string }
  | { type: "START_GAME" }
  | { type: "ROLL_DIE" }
  | { type: "DECLARE_ROLL"; claimedRoll: number }
  | { type: "CALL_CAP" }
  | { type: "PASS_CHALLENGE" }
  | { type: "SEND_REACTION"; emoji: string; targetPlayerId: string }
  | { type: "REMATCH" }
  | { type: "RETURN_TO_LOBBY" };

export type ServerEvent =
  | { type: "STATE_SYNC"; state: ClientStateProjection }
  | { type: "REACTION_BROADCAST"; fromId: string; targetId: string; emoji: string; id: string }
  | { type: "BOT_QUIP"; botId: string; text: string }
  | { type: "ERROR"; message: string };
