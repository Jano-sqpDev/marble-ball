# CLAUDE.md — Marble Labyrinth

> Project memory for Claude Code. Updated automatically by Dev Compound after each session.

---

## 1. What the App Does

**Concept:** A tilt-controlled marble labyrinth game for iPhone. The player tilts their phone to steer a heavy granite marble across a wooden board, navigating from a starting corner to a glowing gold goal while avoiding randomly generated holes.

**Target User:** Casual mobile gamers, iPhone users. Simple pick-up-and-play, no internet required.

**Core Gameplay Loop:**
- Tilt phone → roll marble from start corner to goal corner
- Avoid holes (falling in = lose a life)
- 45-second countdown per level (time out = lose a life)
- 3 lives total → game over
- Each level harder (more holes)
- Ball starting corner alternates left/right each level

**Genre:** Hyper-casual / hybrid-casual

---

## 2. Tech Stack

| Layer | Choice |
|-------|--------|
| Framework | React Native + Expo SDK 54 |
| Language | JavaScript (JSX) — NOT TypeScript yet |
| Sensor | `expo-sensors` — Accelerometer (NOT Gyroscope) |
| Graphics | `react-native-svg` |
| Haptics | `expo-haptics` (installed, not wired up yet) |
| Package manager | npm |
| Dev testing | Expo Go on iPhone (QR scan) |

**Exact pinned versions — DO NOT BUMP without checking SDK 54 matrix:**
```json
{
  "expo": "~54.0.0",
  "expo-sensors": "~14.0.0",
  "expo-status-bar": "~2.0.0",
  "expo-haptics": "~14.0.0",
  "react": "19.1.0",
  "react-native": "0.81.5",
  "react-native-svg": "15.8.0"
}
```

`package.json` also requires:
```json
"overrides": { "react": "19.1.0", "react-dom": "19.1.0" }
```

---

## 3. Project Structure
marble-game/
├── App.js          ← entire game (all screens, physics, rendering)
├── package.json
├── app.json        ← Expo config (icon + splash NOT configured yet)
├── babel.config.js
└── README.md

Single-file architecture by design — intentional at this stage.

---

## 4. Game States

`gameState` drives which screen renders:

| State | Screen | Description |
|-------|--------|-------------|
| `'menu'` | Main Menu | Title, Play button, creator credit |
| `'calibrate'` | Calibration | Player sets natural holding angle |
| `'playing'` | Game Board | Active gameplay |
| `'gameover'` | Game Over | Score, restart button |

---

## 5. Physics Constants

```js
GRAVITY_SCALE = 180
DAMPING = 0.985
GYRO_DELAY = 0.18
BALL_RADIUS = 18
HOLE_RADIUS = 22
GOAL_RADIUS = 28
```

Controls mapping: `accelRef.current = { x: y, y: x }` — Y axis is POSITIVE (not negated). Up/down was previously reversed and has been fixed.

---

## 6. What's Already Built ✅

- Full game loop: menu → calibrate → play → gameover → repeat
- Accelerometer tilt controls with calibration
- Dynamic baseline calibration (any grip angle works)
- Hole collision detection
- Goal detection → next level
- Lives system + countdown timer (orange <15s, red <8s)
- SVG rendering (pseudo-3D marble, wood board, recessed holes, glowing goal)
- Level generation with hole-free zones around start/goal
- Creator credit on menu: "Created by Janusz Murawski / janusz@sqpdev.com"
- npm installs cleanly with overrides block

---

## 7. What Still Needs Building 📋

- [ ] Sound effects (rolling, hole fall, level complete)
- [ ] Haptic feedback — expo-haptics installed but NOT wired up
- [ ] Particle effects (hole fall, goal celebration)
- [ ] Meta-progression (marble skin unlocks, coins, cosmetics)
- [ ] High score / leaderboard (local storage minimum)
- [ ] App icon + splash screen (app.json assets unconfigured)
- [ ] Pause / resume button
- [ ] Settings screen (sensitivity adjustment)
- [ ] Difficulty tuning (physics constants + hole density)
- [ ] App Store prep (Apple Developer, metadata, screenshots)

---

## 8. Known Issues & Traps ⚠️

- **Sensor on simulator:** Accelerometer won't work in iOS Simulator — ALWAYS test on real iPhone via Expo Go
- **JSX newline bug:** `{'\n'}` strings inside JSX get mangled by string replacement. Use `{"text\\nmore text"}` syntax instead
- **Dependency sensitivity:** Expo SDK 54 + RN 0.81 versions are tightly coupled. Wrong RN version previously caused `PlatformConstants` crash. Never bump versions without checking compatibility matrix first
- **No TypeScript yet:** App.js is pure JavaScript. If migrating to TS, do it as a dedicated phase

---

## 9. Key Architecture Decisions

| Decision | Choice | Reason |
|----------|--------|--------|
| Single file | App.js contains everything | Simpler for iterative dev at this stage |
| Accelerometer over Gyroscope | Switched mid-build | Gyroscope drifts; Accelerometer gives absolute tilt angle |
| SVG over Canvas | react-native-svg | Better RN integration for this use case |
| Calibration screen | Added after initial build | Flat-phone baseline wrong for most users |
| overrides in package.json | React 19 + npm peer dep fix | Required for Expo SDK 54 + RN 0.81 |

---

## 10. Monetization Plan (Research)

- Free download
- IAP cosmetics: $0.99–$2.99 (marble skins, trail effects)
- Remove ads: $1.99
- Optional monthly pass: $2.99/mo
- Key retention driver: meta-progression (skin unlocks) — without this, users churn after first session

**Competitors to study:** Rolling Sky, Ball Blast, Marble It Up

---

## 11. How to Run

```bash
# Requirements: Node.js 18+, iPhone with Expo Go, same Wi-Fi

cd marble-game
npm install
npx expo start
# Scan QR with Expo Go on iPhone
```

---

## 12. Claude Code Rules for This Project

- NEVER bump dependency versions without checking SDK 54 compatibility matrix
- ALWAYS test sensor features on real iPhone, not simulator
- ALWAYS take iOS simulator screenshot after any UI change
- When adding features, add to single App.js UNLESS refactor is explicitly requested
- expo-haptics is installed — wire it up when implementing haptics feature
- Maintain creator credit "Janusz Murawski / janusz@sqpdev.com" on menu screen

---

## 13. Next Recommended Session

**Suggested priority order:**
1. Wire up expo-haptics (installed, zero effort to activate)
2. Add sound effects (expo-av)
3. Add local high score storage (AsyncStorage)
4. Meta-progression foundation (coin system + skin unlock structure)
5. App icon + splash screen
6. App Store prep

---

*Last updated: May 2026*
*Auto-updated by Dev Compound after each session*
