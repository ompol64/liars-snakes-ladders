import { createLobby, addPlayerToLobby, startGame, returnToLobby, applyRoll, declareRoll, callCap, passChallenge, projectStateForPlayer, updateLobbySettings, } from "../shared/engine.js";
const AMBIG = "0O1I";
function genCode() {
    let code = "";
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    for (let i = 0; i < 5; i++)
        code += chars[Math.floor(Math.random() * chars.length)];
    return code;
}
export class RoomManager {
    rooms = new Map();
    clients = new Map();
    timers = new Map();
    createRoom(ws, name, avatarColor) {
        let code = genCode();
        while (this.rooms.has(code))
            code = genCode();
        const state = createLobby(code);
        this.rooms.set(code, state);
        const playerId = "p_" + Math.random().toString(36).slice(2, 8);
        const token = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
        const p = { id: playerId, name, avatarColor, isBot: false, position: 1, hasShield: false, connected: true, isHost: true };
        this.rooms.set(code, addPlayerToLobby(state, p));
        this.clients.set(playerId, { ws, playerId, roomCode: code, reconnectToken: token });
        return { roomCode: code, playerId, token };
    }
    joinRoom(ws, code, name, avatarColor, sessionToken) {
        const state = this.rooms.get(code);
        if (!state)
            return { ok: false, error: "Room not found" };
        if (state.phase !== "LOBBY")
            return { ok: false, error: "Game already started" };
        const playerId = "p_" + Math.random().toString(36).slice(2, 8);
        const token = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
        const p = { id: playerId, name, avatarColor, isBot: false, position: 1, hasShield: false, connected: true, isHost: false };
        this.rooms.set(code, addPlayerToLobby(state, p));
        this.clients.set(playerId, { ws, playerId, roomCode: code, reconnectToken: token });
        return { ok: true, roomCode: code, playerId, token };
    }
    reconnect(ws, code, token) {
        for (const [pid, c] of this.clients) {
            if (c.roomCode === code && c.reconnectToken === token) {
                c.ws = ws;
                const st = this.rooms.get(code);
                if (st) {
                    const players = st.players.map((p) => p.id === pid ? { ...p, connected: true } : p);
                    this.rooms.set(code, { ...st, players });
                }
                return { ok: true, playerId: pid };
            }
        }
        return { ok: false, error: "Invalid reconnect token" };
    }
    handleEvent(playerId, ev) {
        const c = this.clients.get(playerId);
        if (!c)
            return;
        const state = this.rooms.get(c.roomCode);
        if (!state)
            return;
        const player = state.players.find((p) => p.id === playerId);
        if (!player)
            return;
        let next = state;
        switch (ev.type) {
            case "UPDATE_SETTINGS":
                if (player.isHost)
                    next = updateLobbySettings(state, ev.boardSize, ev.turnSpeed);
                break;
            case "ADD_BOT": {
                if (!player.isHost || state.players.length >= 6)
                    break;
                const id = "bot" + Math.random().toString(36).slice(2, 6);
                const persona = ev.persona;
                const name = persona === "greedy" ? "Greedy Greg" : persona === "paranoid" ? "Paranoid Priya" : "Chaos Kai";
                const color = persona === "greedy" ? "#f59e0b" : persona === "paranoid" ? "#10b981" : "#ef4444";
                const p = { id, name, avatarColor: color, isBot: true, botPersona: persona, position: 1, hasShield: false, connected: true, isHost: false };
                next = addPlayerToLobby(state, p);
                break;
            }
            case "REMOVE_PLAYER":
                if (player.isHost && ev.targetId !== playerId)
                    next = { ...state, players: state.players.filter((p) => p.id !== ev.targetId) };
                break;
            case "START_GAME":
                if (player.isHost)
                    next = startGame(state);
                break;
            case "ROLL_DIE":
                if (state.phase === "ROLLING" && state.turn.playerId === playerId) {
                    const r = 1 + Math.floor(Math.random() * 6);
                    next = applyRoll(state, playerId, r);
                }
                break;
            case "DECLARE_ROLL":
                if (state.phase === "DECLARING" && state.turn.playerId === playerId)
                    next = declareRoll(state, playerId, ev.claimedRoll);
                break;
            case "CALL_CAP":
                if (state.phase === "CHALLENGING")
                    next = callCap(state, playerId);
                break;
            case "PASS_CHALLENGE":
                if (state.phase === "CHALLENGING")
                    next = passChallenge(state, playerId);
                break;
            case "REMATCH":
                next = startGame(returnToLobby(state));
                break;
            case "RETURN_TO_LOBBY":
                next = returnToLobby(state);
                break;
        }
        this.rooms.set(c.roomCode, next);
        this.broadcast(c.roomCode);
    }
    broadcast(roomCode) {
        const state = this.rooms.get(roomCode);
        if (!state)
            return;
        for (const [pid, c] of this.clients) {
            if (c.roomCode !== roomCode)
                continue;
            if (c.ws.readyState !== 1)
                continue;
            const proj = projectStateForPlayer(state, pid);
            c.ws.send(JSON.stringify({ type: "STATE_SYNC", state: proj }));
        }
    }
    destroy() {
        for (const t of this.timers.values())
            t.forEach(clearTimeout);
        this.timers.clear();
        this.rooms.clear();
        this.clients.clear();
    }
}
