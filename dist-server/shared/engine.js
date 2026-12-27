import { getLadderMap, getSnakeMap } from "./boards.js";
const emptyStats = () => ({
    liesAttempted: 0, liesSucceeded: 0, liesCaught: 0, bluffsCaught: 0,
    falseCaps: 0, snakesRidden: 0, laddersClimbed: 0, highestSquareBeforeDrop: 0,
});
export function createLobby(roomCode) {
    return {
        roomCode, boardSize: 64, turnSpeed: "fast", phase: "LOBBY", turnNumber: 0,
        players: [], stats: {}, turn: makeTurn("", "LOBBY", 0), winnerId: null,
        pettiestMoment: "", consecutiveSixes: 0,
    };
}
function makeTurn(playerId, phase, endsAt, consecutiveSixes = 0) {
    return {
        playerId, phase, phaseEndsAt: endsAt, hasRolled: false, actualRoll: null,
        claimedRoll: null, previewLanding: null, isWinningClaim: false,
        passedPlayerIds: [], challengerId: null, consecutiveSixes,
        wasLie: null, penaltyDrop: null, lastResolution: null, actualRollRevealed: false,
    };
}
export function updateLobbySettings(s, boardSize, turnSpeed) {
    if (s.phase !== "LOBBY")
        return s;
    return { ...s, boardSize, turnSpeed };
}
export function addPlayerToLobby(s, p) {
    if (s.phase !== "LOBBY")
        return s;
    return { ...s, players: [...s.players, p], stats: { ...s.stats, [p.id]: emptyStats() } };
}
export function removePlayerFromLobby(s, targetId) {
    if (s.phase !== "LOBBY")
        return s;
    return { ...s, players: s.players.filter(p => p.id !== targetId) };
}
export function startGame(s) {
    if (s.players.length < 2)
        return s;
    const first = s.players[0].id;
    const ends = Date.now() + getPhaseDurationMs("ROLLING", s.turnSpeed);
    return {
        ...s, phase: "ROLLING", turnNumber: 1,
        players: s.players.map(p => ({ ...p, position: 1, hasShield: false })),
        stats: Object.fromEntries(s.players.map(p => [p.id, emptyStats()])),
        turn: makeTurn(first, "ROLLING", ends),
        winnerId: null, pettiestMoment: "", receipt: undefined,
        consecutiveSixes: 0,
    };
}
export function returnToLobby(s) {
    return { ...s, phase: "LOBBY", turnNumber: 0, winnerId: null, pettiestMoment: "",
        players: s.players.map(p => ({ ...p, position: 1, hasShield: false })),
        turn: makeTurn("", "LOBBY", 0) };
}
export function getPhaseDurationMs(phase, speed, isWinningClaim = false) {
    const fast = speed === "fast";
    switch (phase) {
        case "ROLLING": return 12000;
        case "DECLARING": return 15000;
        case "CHALLENGING": return isWinningClaim ? (fast ? 8000 : 8000) : (fast ? 6000 : 8000);
        case "REVEALING": return 1800;
        case "RESOLVING": return 1200;
        default: return 0;
    }
}
export function computeLanding(square, roll, boardSize) {
    const target = square + roll;
    if (target <= boardSize)
        return target;
    const over = target - boardSize;
    return boardSize - over;
}
export function applyRoll(s, playerId, actualRoll) {
    if (s.phase !== "ROLLING" || s.turn.playerId !== playerId)
        return s;
    const ends = Date.now() + getPhaseDurationMs("DECLARING", s.turnSpeed);
    return {
        ...s, phase: "DECLARING",
        turn: { ...s.turn, phase: "DECLARING", phaseEndsAt: ends, hasRolled: true, actualRoll },
    };
}
export function declareRoll(s, playerId, claimedRoll) {
    if (s.phase !== "DECLARING" || s.turn.playerId !== playerId)
        return s;
    const pos = s.players.find(p => p.id === playerId).position;
    const isWinning = computeLanding(pos, claimedRoll, s.boardSize) === s.boardSize;
    const preview = computeLanding(pos, claimedRoll, s.boardSize);
    const ends = Date.now() + getPhaseDurationMs("CHALLENGING", s.turnSpeed, isWinning);
    const wasLie = s.turn.actualRoll !== claimedRoll;
    let stats = s.stats;
    if (wasLie) {
        const st = { ...s.stats[playerId] };
        st.liesAttempted += 1;
        stats = { ...s.stats, [playerId]: st };
    }
    return {
        ...s, stats, phase: "CHALLENGING",
        turn: { ...s.turn, phase: "CHALLENGING", phaseEndsAt: ends, claimedRoll, previewLanding: preview, isWinningClaim: isWinning, wasLie },
    };
}
export function callCap(s, playerId) {
    if (s.phase !== "CHALLENGING" || playerId === s.turn.playerId)
        return s;
    if (s.turn.challengerId !== null)
        return s;
    const ends = Date.now() + getPhaseDurationMs("REVEALING", s.turnSpeed);
    return {
        ...s, phase: "REVEALING",
        turn: { ...s.turn, phase: "REVEALING", phaseEndsAt: ends, challengerId: playerId },
    };
}
export function passChallenge(s, playerId) {
    if (s.phase !== "CHALLENGING" || playerId === s.turn.playerId)
        return s;
    if (s.turn.passedPlayerIds.includes(playerId))
        return s;
    const passed = [...s.turn.passedPlayerIds, playerId];
    return { ...s, turn: { ...s.turn, passedPlayerIds: passed } };
}
export function finishReveal(s) {
    const t = s.turn;
    const activeId = t.playerId;
    const actual = t.actualRoll;
    const claimed = t.claimedRoll;
    const wasLie = actual !== claimed;
    const challengerId = t.challengerId;
    const players = s.players.map(p => ({ ...p }));
    const stats = { ...s.stats };
    if (wasLie) {
        const liar = players.find(p => p.id === activeId);
        const from = liar.position;
        let to = Math.max(1, from - 10);
        const snake = getSnakeMap(s.boardSize).get(to);
        if (snake !== undefined)
            to = snake;
        liar.position = to;
        if (challengerId) {
            const cs = { ...stats[challengerId] };
            cs.bluffsCaught += 1;
            stats[challengerId] = cs;
        }
        const as = { ...stats[activeId] };
        if (from > as.highestSquareBeforeDrop)
            as.highestSquareBeforeDrop = from;
        as.liesCaught += 1;
        stats[activeId] = as;
        const drop = { playerId: activeId, from, to, reason: "LIAR_CAUGHT" };
        return {
            ...s, players, stats, phase: "RESOLVING",
            turn: { ...t, phase: "RESOLVING", phaseEndsAt: Date.now() + getPhaseDurationMs("RESOLVING", s.turnSpeed), wasLie: true, penaltyDrop: drop, actualRollRevealed: true },
        };
    }
    else {
        let challengerFrom = 0;
        if (challengerId) {
            const ch = players.find(p => p.id === challengerId);
            challengerFrom = ch.position;
            let to = Math.max(1, challengerFrom - 8);
            const snake = getSnakeMap(s.boardSize).get(to);
            if (snake !== undefined)
                to = snake;
            ch.position = to;
            const cs = { ...stats[challengerId] };
            cs.falseCaps += 1;
            if (challengerFrom > cs.highestSquareBeforeDrop)
                cs.highestSquareBeforeDrop = challengerFrom;
            stats[challengerId] = cs;
            const pm = `${ch.name} falsely capped ${s.players.find(p => p.id === activeId)?.name}`;
            s = { ...s, pettiestMoment: pm };
        }
        const active = players.find(p => p.id === activeId);
        const realLanding = computeLanding(active.position, actual, s.boardSize);
        let finalPos = realLanding;
        const ladder = getLadderMap(s.boardSize).get(realLanding);
        const snake = getSnakeMap(s.boardSize).get(realLanding);
        const as = { ...stats[activeId] };
        if (ladder !== undefined) {
            finalPos = ladder;
            as.laddersClimbed += 1;
        }
        else if (snake !== undefined) {
            if (active.hasShield) {
                active.hasShield = false;
            }
            else {
                finalPos = snake;
                as.snakesRidden += 1;
            }
        }
        stats[activeId] = as;
        active.position = finalPos;
        if (active.position !== s.boardSize) {
            active.hasShield = true;
        }
        const drop = challengerId ? { playerId: challengerId, from: challengerFrom, to: players.find(p => p.id === challengerId).position, reason: "FALSE_CAP" } : null;
        return {
            ...s, players, stats, phase: "RESOLVING",
            turn: { ...t, phase: "RESOLVING", phaseEndsAt: Date.now() + getPhaseDurationMs("RESOLVING", s.turnSpeed), wasLie: false, penaltyDrop: drop, actualRollRevealed: true },
        };
    }
}
export function advanceAfterResolve(s) {
    const t = s.turn;
    const activeId = t.playerId;
    const players = s.players.map(p => ({ ...p }));
    const active = players.find(p => p.id === activeId);
    const stats = { ...s.stats };
    let bonus = false;
    const claimed = t.claimedRoll ?? 0;
    const actual = t.actualRoll ?? 0;
    const capCalled = t.challengerId !== null;
    const wasLie = t.wasLie === true;
    if (!capCalled && t.lastResolution === null) {
        const pos = active.position;
        const landing = computeLanding(pos, claimed, s.boardSize);
        let finalPos = landing;
        const ladder = getLadderMap(s.boardSize).get(landing);
        const snake = getSnakeMap(s.boardSize).get(landing);
        const as = { ...stats[activeId] };
        if (ladder !== undefined) {
            finalPos = ladder;
            as.laddersClimbed += 1;
        }
        else if (snake !== undefined) {
            if (active.hasShield) {
                active.hasShield = false;
            }
            else {
                finalPos = snake;
                as.snakesRidden += 1;
            }
        }
        stats[activeId] = as;
        active.position = finalPos;
        // liesSucceeded tracking handled below
        void claimed;
        // liesSucceeded if bluff succeeded (wasLie) on unchallenged
        if (wasLie) {
            const as3 = { ...stats[activeId] };
            as3.liesSucceeded += 1;
            stats[activeId] = as3;
        }
        if (claimed === 6)
            bonus = true;
        if (active.position === s.boardSize) {
            return finishGame(s, players, stats, activeId);
        }
    }
    if (capCalled && !wasLie) {
        if (actual === 6)
            bonus = true;
    }
    if (active.position === s.boardSize && capCalled && !wasLie) {
        return finishGame(s, players, stats, activeId);
    }
    // general exact-win check outside !capCalled
    if (active.position === s.boardSize) {
        return finishGame(s, players, stats, activeId);
    }
    let consec = t.consecutiveSixes;
    if (bonus) {
        consec = Math.min(2, consec + 1);
        if (consec >= 2)
            bonus = false;
    }
    else {
        consec = 0;
    }
    if (bonus && consec <= 2) {
        const ends = Date.now() + 12000;
        return {
            ...s, players, stats, phase: "ROLLING",
            turn: makeTurn(activeId, "ROLLING", ends, consec),
            consecutiveSixes: consec,
        };
    }
    const idx = s.players.findIndex(p => p.id === activeId);
    const nextIdx = (idx + 1) % s.players.length;
    const nextId = s.players[nextIdx].id;
    const ends = Date.now() + 12000;
    return {
        ...s, players, stats, phase: "ROLLING", turnNumber: s.turnNumber + 1,
        turn: makeTurn(nextId, "ROLLING", ends, 0),
        consecutiveSixes: 0,
    };
}
function finishGame(s, players, stats, winnerId) {
    return {
        ...s, players, stats, phase: "GAME_OVER", winnerId,
        turn: { ...s.turn, phase: "GAME_OVER", phaseEndsAt: 0 },
        receipt: {
            statsByPlayer: stats,
            pettiestMoment: s.pettiestMoment,
            winnerId,
            totalTurns: s.turnNumber,
        },
    };
}
export function applyTimeout(s) {
    if (s.phase === "ROLLING") {
        const r = 1 + Math.floor(Math.random() * 6);
        return applyRoll(s, s.turn.playerId, r);
    }
    if (s.phase === "DECLARING") {
        const actual = s.turn.actualRoll ?? 1;
        return declareRoll(s, s.turn.playerId, actual);
    }
    if (s.phase === "CHALLENGING") {
        if (s.turn.challengerId === null) {
            return advanceAfterResolve({ ...s, phase: "RESOLVING", turn: { ...s.turn, phase: "RESOLVING" } });
        }
        return s;
    }
    if (s.phase === "REVEALING") {
        return finishReveal(s);
    }
    if (s.phase === "RESOLVING") {
        return advanceAfterResolve(s);
    }
    return s;
}
export function projectStateForPlayer(serverState, recipientId) {
    const s = serverState;
    const turn = s.turn;
    const challenged = turn.challengerId !== null;
    const turnView = {
        playerId: turn.playerId,
        phase: turn.phase,
        phaseEndsAt: turn.phaseEndsAt,
        hasRolled: turn.hasRolled,
        claimedRoll: turn.claimedRoll,
        previewLanding: turn.previewLanding,
        isWinningClaim: turn.isWinningClaim,
        passedPlayerIds: turn.passedPlayerIds,
        challengerId: turn.challengerId,
        consecutiveSixes: turn.consecutiveSixes,
    };
    if (turn.phase === "DECLARING" || turn.phase === "CHALLENGING") {
        if (recipientId === turn.playerId) {
            turnView.actualRoll = turn.actualRoll ?? undefined;
            turnView.wasLie = turn.wasLie ?? undefined;
        }
    }
    else if (turn.phase === "REVEALING") {
        if (challenged) {
            turnView.actualRoll = turn.actualRoll ?? undefined;
            turnView.wasLie = turn.wasLie ?? undefined;
        }
        if (challenged)
            turnView.penaltyDrop = turn.penaltyDrop;
    }
    else if (turn.phase === "RESOLVING") {
        if (challenged) {
            turnView.actualRoll = turn.actualRoll ?? undefined;
            turnView.wasLie = turn.wasLie ?? undefined;
        }
        turnView.penaltyDrop = turn.penaltyDrop;
    }
    const receipt = s.phase === "GAME_OVER" ? s.receipt : undefined;
    return {
        roomCode: s.roomCode,
        boardSize: s.boardSize,
        phase: s.phase,
        turnNumber: s.turnNumber,
        players: s.players,
        turn: turnView,
        turnSpeed: s.turnSpeed,
        winnerId: s.winnerId,
        receipt,
    };
}
