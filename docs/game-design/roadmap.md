# Marble Labyrinth — Game Design Roadmap

> Brainstormed: May 2026. Add to this document as new ideas emerge.

---

## 1. Ball & Physics Tweaks

- Ball radius: 21 (up from 18, ~15% bigger)
- Heavier feel: lower GRAVITY_SCALE, less DAMPING
- Harder to control — more momentum, harder to stop

---

## 2. Obstacles — Visual Overhaul

### Fire Skull 💀🔥 (replaces orange/fire diamond)
- Consequence: **Lose a life**
- Visual: Skull with flames — unmistakably deadly
- Nobody wants to touch a skull on fire

### Black Diamond ⬛ (updated)
- Consequence: **-25 points**
- Visual: Clean black diamond, slightly bigger, NO blue thunder
- Clearer visual hierarchy vs fire skull

**Design principle:** Two distinct shapes = two distinct consequences.
Players instantly understand skull = death, diamond = penalty.

---

## 3. Hole Placement Improvement

- Divide board into grid, one hole per cell (guaranteed spread)
- Small random offset per hole (keeps it feeling random)
- No more clustering in one area

---

## 4. Walls (level 5+)

### Static Walls (level 5-10)
- Simple 1×1 square blocks, randomly placed
- Avoid start zone, goal zone, holes
- Ball bounces off like board edges (velocity reflection + damping)
- Progression:
  ```
  Level 5-7:   1 wall
  Level 8-10:  2 walls
  ```

### Moving/Rotating Walls (level 11+)
- Walls start rotating slowly at level 11
- Level 14+: walls move/slide + rotate
- Progression:
  ```
  Level 11-13: Slow rotation
  Level 14+:   Moving + rotating
  ```

---

## 5. Bumpers (level 10+)

Pinball-style bumpers mounted on board edges.

- **Placement:** Random edge position, changes each level
- **Force:** 2.5× velocity on hit (aggressive launch)
- **Sound:** Classic pinball "ding"
- **Haptic:** Sharp light impact on hit
- **Visual:** Glowing circles on board edge, flash when hit

**Progression:**
```
Level 10-14:  1-2 bumpers
Level 15-19:  3-4 bumpers
Level 20+:    Maximum bumpers
```

---

## 6. Special Levels (every 5th level: 5, 10, 15, 20...)

### Conditions
- 30 second timer (not 45s)
- Moving/rotating walls from the start (no static phase)
- Moving fire skulls (touch = level ends, no life lost)
- Moving black diamonds (touch = -25 points, level continues)
- Bumpers always present
- Holes present (same count as normal level)
- Goal replaced by **Magic Box** ✨

### Magic Box
- Pulses/glows differently from gold goal
- Random reward on collection:
  - 💰 100 points
  - ❤️ Extra life
- Special haptic on collection

### Win
Collect Magic Box → reward granted → back to normal level path

### Fail (time out or fall in hole)
- Sad picture screen
- No life lost
- No reward
- Back to normal level path

---

## 7. Full Difficulty Progression

```
Level 1-4:    Holes only. Learn the controls.
Level 5-7:    + 1 static wall
Level 8-10:   + 2 static walls
Level 10-14:  + Bumpers (1-2)
Level 11-13:  + Walls rotate slowly
Level 14+:    + Walls move and rotate
Level 15-19:  + More bumpers (3-4)
Level 20+:    Everything. Max bumpers, moving walls,
                moving fire skulls, black diamonds.

Special levels (5, 10, 15, 20...):
              Moving walls + moving skulls + bumpers
              always present. 30s timer. Magic Box goal.
```

---

## 8. Sound Effects (planned)

- Ball rolling (ambient)
- Hole fall / fire skull hit
- Level complete
- Magic Box collected
- Bumper hit — classic pinball "ding"
- Timer warning tick (10→1)
- Special level start fanfare

---

## 9. Already Implemented ✅

- Haptic feedback:
  - Heavy impact on hole fall
  - Heavy impact on goal reached
  - Light tick every second from 10→1

---

## 10. Backlog (ideas for later)

- Extra obstacles on special levels (TBD)
- Marble skin unlocks (meta-progression)
- Coin collection system
- Local high score / leaderboard
- App icon + splash screen
- Pause / resume button
- Settings screen (sensitivity adjustment)
- App Store prep

---

*Last updated: May 2026*
