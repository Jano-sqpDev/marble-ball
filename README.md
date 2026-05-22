# 🪨 Granite Maze

A gyroscope-controlled marble labyrinth game for iPhone.

## Setup & Run

### Prerequisites
- Node.js (v18+) installed on your computer
- iPhone with the **Expo Go** app installed (free from App Store)
- Both your computer and iPhone on the **same Wi-Fi network**

### Steps

1. **Install dependencies:**
   ```bash
   cd marble-game
   npm install
   ```

2. **Start the dev server:**
   ```bash
   npx expo start
   ```

3. **On your iPhone:**
   - Open the **Expo Go** app
   - Tap **"Scan QR Code"**
   - Scan the QR code shown in your terminal

4. The game will load on your iPhone! Tilt to play.

---

## How to Play

- **Tilt your phone** to steer the heavy granite ball
- **Navigate** from the starting corner to the glowing gold goal
- **Avoid the holes** — falling in costs a life ❤️
- **45 seconds** to complete each level — running out costs a life
- **3 lives** — lose them all and it's Game Over
- Each level gets harder with more holes
- The ball starts alternating corners each level

## Game Features

- Realistic heavy ball physics with gyroscope delay
- Pseudo-3D granite marble with specular highlights
- Wood-grain board with depth
- Randomly generated holes each level
- Lives system, countdown timer, level counter
- Flash effect on damage
- Dark atmospheric UI

---

## Dependencies

- `expo` — framework
- `expo-sensors` — gyroscope access
- `react-native-svg` — SVG graphics for the game
- `expo-haptics` — optional vibration feedback
