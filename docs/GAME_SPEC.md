# GAME_SPEC: Liar's Snakes & Ladders ("CAP OR CLIMB")

## 1. One-Line Pitch
Roll your dice secretly, declare ANY number from 1 to 6, and bluff your way up the board—if a friend slams **CAP!** and catches you lying, a penalty snake drags you down.

## 2. Core Design Pillars
- **Zero-friction entry:** Opening `?room=XXXX` drops players straight onto the board—no accounts, no login wall, no tutorial modal.
- **Fast viral pacing:** Default board is **64 squares (8x8 Blitz, ~3-5 min match)**. Classic **100 squares (10x10)** is a lobby toggle.
- **Solo-safe:** If someone opens the link alone, a 1-click **"Play vs Bots"** button starts immediately with trash-talking bots.
- **Drama over graphics:** Invest polish into sound effects, shake/zoom timing, emoji reactions, and bluff reveals rather than complex 3D assets.

## 3. Match Setup
- **Players:** 2 to 6 (human players and/or bots).
- **Lobby Controls:** Host picks Board Size (`64 Blitz` default / `100 Classic`), Turn Timer (`Fast` / `Relaxed`), and optional Bot fill.
- **Starting Square:** All pawns start on Square `1` and race to land on the exact final square (`64` or `100`).
- **Room Code:** 4 uppercase alphanumeric characters excluding ambiguous chars (`I, O, 0, 1`), e.g. `K7M2`.

## 4. Turn Loop (Strict State Machine)
Each turn moves cleanly through 6 phases:

1. **ROLL (`ROLLING`, 12s timer)**
   - Active player taps **Roll Die**.
   - Server generates `actualRoll` (`1-6`) authoritatively and sends it **ONLY** to the active player.
   - Opponents only see a shaking mystery die (`?`).
   - If timer expires: server auto-rolls for the player.

2. **DECLARE (`DECLARING`, 15s timer)**
   - Active player sees their real die value and taps **any number 1-6** to claim.
   - UI previews a translucent **ghost pawn** on the landing square for each hovered number (highlighting Ladder, Snake, or Victory tiles).
   - Helper badge marks the real die faintly **only on the active player's screen** so they never bluff by accident.
   - If timer expires: server auto-declares the honest roll.

3. **CHALLENGE WINDOW (`CHALLENGING`, 6s normal / 8s on winning claim)**
   - All OTHER players see the active player's **claimed number** and ghost preview.
   - Players have two buttons: **CAP! (Call Bluff)** or **PASS**.
   - **First player to press CAP!** locks the challenge immediately (single challenger per turn).
   - If all other players press **PASS** (or timer hits 0): skip straight to move resolution.
   - **FINAL CAP Rule:** If the claimed move would land exactly on the winning square (`64` or `100`), the screen flashes amber, heartbeat audio intensifies, and the timer extends to **8 seconds**.

4. **SPOTLIGHT REVEAL (`REVEALING`, 1.8s fixed animation — only if CAP was pressed)**
   - Screen dims, camera centers on the mystery die, heartbeat SFX plays for 1.5s, then die flips sharply to reveal `actualRoll`.
   - **Case A — LIAR CAUGHT (`claimedRoll !== actualRoll`):**
     - Banner: **`CAUGHT!`** + dramatic synth sting.
     - Liar does NOT get their claimed move or bonus roll.
     - **Penalty Snake** spawns at the liar's *starting* square and drops them **10 squares back** (clamped to Square `1`). If they land on a normal snake head there, they slide down that snake too.
     - Challenger increments `bluffsCaught`.
   - **Case B — FALSE CAP (`claimedRoll === actualRoll`):**
     - Banner: **`CLEAN ROLL!`** + buzzer sting.
     - Challenger gets bitten by a **Penalty Snake** dropping them **8 squares back** (clamped to Square `1`).
     - Active player proceeds to their real tile normally AND receives a **1-use Snake Shield** (blocks their next normal board snake bite, NOT a Penalty Snake from lying).

5. **MOVE & BOARD RESOLUTION (`RESOLVING`, ~1.2s)**
   - If **no CAP** was called: active player moves to their **claimed** square—even if it was a lie!
   - **Exact Win & Overshoot:** Landing past the final square bounces the pawn back by the overshoot amount (e.g., on `62`, rolling/claiming `5` moves `64 -> 63 -> 62 -> 61`, landing on `61`).
   - **Ladder:** Pawn climbs to top tile with ascending chime.
   - **Snake:** If player has a **Snake Shield**, shield breaks and negates the snake. Otherwise, pawn slides down to the tail.
   - **Bonus Roll on Claimed `6`:** If the player *declared* `6` AND survived without being caught lying, they get **1 bonus turn** (capped at 2 consecutive bonus turns).

6. **END CHECK (`GAME_OVER` or next turn)**
   - Reaching exact Square `64` (or `100`) after surviving the Final CAP window triggers `GAME_OVER` and unlocks the **Liar Receipt**.

## 5. Board Layouts (Deterministic & Verified)
### Default 64-Square Blitz (8x8 serpentine / boustrophedon layout)
- **Ladders (6):** `4->14`, `9->31`, `20->38`, `28->46`, `40->53`, `51->60`
- **Snakes (7):** `17->7`, `26->11`, `34->19`, `44->25`, `52->32`, `58->39`, `63->42`

*(Classic 100-Square map is stored as a second verified constant array where no tile is both a snake head and ladder base, and no snake tail lands on another snake head/ladder base.)*

## 6. Secret-Info & Fair Play Rules
- **NEVER reveal `bluffStreak` or `timesLied` to opponents during the match.**
- **Server holds all truth:** `actualRoll` never enters any opponent's WebSocket payload prior to `REVEALING` (and if everyone passes without CAP, `actualRoll` stays hidden forever).

## 7. Bot Personality Specs (For Solo / Fill Slots)
Three bot archetypes with curated quip arrays (no LLM API calls):
- **Greedy Greg:** Lies ~45% of the time if it reaches a ladder or avoids a snake; calls CAP rarely (~20%).
- **Paranoid Priya:** Mostly honest (~15% bluff rate); slams CAP aggressively (~50%) on `6`s, ladder hits, or winning claims.
- **Chaos Kai:** Randomly bluffs wild numbers (even fake snakes for reverse psychology) and spams slippers/skulls.
- **Human-like timing:** Bots wait 1.0-2.4s before declaring or pressing CAP.

## 8. Social Juice & Reactions
- **Spam-able table reactions** (throttled ~4/sec per user): flying Slipper, Skull, Clown, Cap, Sweat, Fire aimed at any player's avatar/pawn.
- **Procedural Web Audio SFX** (zero external MP3 files, with Mute toggle): dice rattle, tile hop pitch escalation, heartbeat pulse during CAP spotlight, siren on Caught, ascending harp on Ladder, slide whistle on Snake, airhorn on Win.
- **Haptics:** Light `navigator.vibrate(...)` on supported mobile browsers during CAP freeze and Penalty Snake bites.

## 9. End-Game "Liar Receipt" Share Card
Rendered onto an HTML5 `<canvas>` (1080x1350 PNG) with 1-tap **Copy Image / Download PNG / Copy Text Summary** and a huge **Rematch** button:
- Match winner & total turns
- Auto-calculated awards: **Biggest Pinocchio** (most successful lies), **Lie Detector** (most bluffs caught), **Biggest Clown** (most false CAPs), **Pettiest Moment**
- Subtle game URL watermark at the bottom for organic sharing.
