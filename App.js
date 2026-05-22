import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, StyleSheet, Dimensions,
  TouchableOpacity, StatusBar, Animated,
} from 'react-native';
import { Accelerometer } from 'expo-sensors';
import * as Haptics from 'expo-haptics';
import Svg, {
  Rect, Circle, Defs, RadialGradient, LinearGradient,
  Stop, Ellipse, G, Polygon, Line,
} from 'react-native-svg';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');

const BOARD_PADDING = 20;
const BOARD_W = SCREEN_W - BOARD_PADDING * 2;
const BOARD_H = SCREEN_H * 0.72;

// Sizes — ball is 50% of original (was 18)
const BALL_RADIUS = 9;
const HOLE_RADIUS = 14;   // smaller than original 22, but bigger than ball
const GOAL_RADIUS = 24;

const TIMER_START = 45;
const MAX_LIVES = 3;

// Physics — gyroscope gives angular velocity (rad/s)
// When flat on table: x≈0, y≈0, z≈0 → no movement
// Tilting forward/back changes x; tilting left/right changes y
// Physics — Accelerometer gives gravity vector (g units)
// Natural playing position: phone held at ~45° pitch, screen toward player
//   At 45° pitch: y ≈ -0.707 (gravity component on Y axis)
//   This is our ZERO point — subtract it as baseline
// Tilt forward from 45° (top away): y increases toward 0 → positive acceleration
// Tilt back from 45° (top toward):  y decreases toward -1 → negative acceleration
// Left/right (roll): x unchanged — x≈0 at zero roll = correct already
const MAX_TILT = 0.707;        // range of motion each side of baseline = full acceleration
const MAX_ACCEL = 900;         // px/s² at full tilt
const DAMPING = 0.975;         // friction
const ACCEL_SMOOTH = 0.15;     // sensor smoothing (low = heavy/delayed feel)

// Diamond types
const DIAMOND_RED    = 'red';     // 10pts, common
const DIAMOND_PURPLE = 'purple';  // 1pt,  common
const DIAMOND_BLUE   = 'blue';    // 25pts, rare (once per ~3 levels)
const DIAMOND_BLACK  = 'black';   // -10pts, once per 2-3 levels
const DIAMOND_FIRE   = 'fire';    // instant kill, once per 4-6 levels

const DIAMOND_COLORS = {
  [DIAMOND_RED]:    { fill: '#ff2020', stroke: '#ff8080', glow: 'rgba(255,40,40,0.5)'   },
  [DIAMOND_PURPLE]: { fill: '#9020e0', stroke: '#cc80ff', glow: 'rgba(140,20,220,0.5)'  },
  [DIAMOND_BLUE]:   { fill: '#1060ff', stroke: '#80c0ff', glow: 'rgba(20,100,255,0.6)'  },
  [DIAMOND_BLACK]:  { fill: '#111111', stroke: '#4488ff', glow: 'rgba(60,120,255,0.7)'  },
  [DIAMOND_FIRE]:   { fill: '#ff6600', stroke: '#ffdd00', glow: 'rgba(255,140,0,0.8)'   },
};

// ─────────────────────────────────────────────────────────────────
//  Generate game objects for a level
// ─────────────────────────────────────────────────────────────────
function generateLevel(level, startLeft) {
  const margin = 50;
  const startZone = { x: startLeft ? margin : BOARD_W - margin, y: margin };
  const goalZone  = { x: startLeft ? BOARD_W - margin : margin,  y: BOARD_H - margin };

  const isFarEnough = (x, y, existingList, minDist) =>
    !existingList.some(o => Math.hypot(x - o.x, y - o.y) < minDist);

  const randPos = () => ({
    x: margin + Math.random() * (BOARD_W - margin * 2),
    y: margin + Math.random() * (BOARD_H - margin * 2),
  });

  const isOk = (x, y, others, minDist) =>
    Math.hypot(x - startZone.x, y - startZone.y) > 65 &&
    Math.hypot(x - goalZone.x,  y - goalZone.y)  > 65 &&
    isFarEnough(x, y, others, minDist);

  // Holes: start at 6, +2 per level
  const holeCount = 6 + (level - 1) * 2;
  const holes = [];
  let att = 0;
  while (holes.length < holeCount && att < 800) {
    att++;
    const { x, y } = randPos();
    if (isOk(x, y, holes, 44)) holes.push({ x, y, id: holes.length });
  }

  // Diamonds — placed after holes so they don't overlap
  const allObjects = [...holes];
  const diamonds = [];

  const tryAddDiamond = (type, count, minDist, hardSpot) => {
    for (let i = 0; i < count; i++) {
      let placed = false;
      for (let a = 0; a < 200 && !placed; a++) {
        let x, y;
        if (hardSpot) {
          // near holes or walls = hard to reach
          const nearHole = holes[Math.floor(Math.random() * holes.length)];
          x = nearHole ? nearHole.x + (Math.random() - 0.5) * 60 : randPos().x;
          y = nearHole ? nearHole.y + (Math.random() - 0.5) * 60 : randPos().y;
          x = Math.max(margin, Math.min(BOARD_W - margin, x));
          y = Math.max(margin, Math.min(BOARD_H - margin, y));
        } else {
          const p = randPos(); x = p.x; y = p.y;
        }
        if (isOk(x, y, allObjects, minDist)) {
          const d = { x, y, type, id: `d_${type}_${i}_${level}` };
          diamonds.push(d);
          allObjects.push({ x, y });
          placed = true;
        }
      }
    }
  };

  // Red: 2-4 per level
  tryAddDiamond(DIAMOND_RED,    2 + Math.floor(level / 2), 38, false);
  // Purple: 3-5 per level
  tryAddDiamond(DIAMOND_PURPLE, 3 + Math.floor(level / 3), 38, false);
  // Blue: once per ~3 levels, in a hard spot
  if (level % 3 === 0) tryAddDiamond(DIAMOND_BLUE, 1, 30, true);
  // Black: once per 2-3 levels
  if (level % 2 === 0 || level % 3 === 0) tryAddDiamond(DIAMOND_BLACK, 1, 36, false);
  // Fire: once per 4-6 levels
  if (level % 5 === 0 || level % 4 === 0) tryAddDiamond(DIAMOND_FIRE, 1, 36, false);

  return { holes, diamonds };
}

// ─────────────────────────────────────────────────────────────────
//  SVG Components
// ─────────────────────────────────────────────────────────────────

function Hole({ x, y }) {
  const id = `hg${Math.round(x)}_${Math.round(y)}`;
  return (
    <G>
      <Defs>
        <RadialGradient id={id} cx="38%" cy="32%" r="62%">
          <Stop offset="0%" stopColor="#1a0a00" />
          <Stop offset="100%" stopColor="#000000" />
        </RadialGradient>
      </Defs>
      <Ellipse cx={x+2} cy={y+3} rx={HOLE_RADIUS+2} ry={HOLE_RADIUS} fill="rgba(0,0,0,0.45)" />
      <Circle cx={x} cy={y} r={HOLE_RADIUS} fill={`url(#${id})`} />
      <Circle cx={x-3} cy={y-3} r={HOLE_RADIUS*0.35} fill="rgba(80,50,20,0.12)" />
    </G>
  );
}

function Goal({ x, y }) {
  return (
    <G>
      <Defs>
        <RadialGradient id="goalGrad" cx="50%" cy="50%" r="50%">
          <Stop offset="0%"   stopColor="#ffe066" stopOpacity="0.9" />
          <Stop offset="50%"  stopColor="#ff9900" stopOpacity="0.7" />
          <Stop offset="100%" stopColor="#7a3f00" stopOpacity="0.4" />
        </RadialGradient>
      </Defs>
      <Circle cx={x} cy={y} r={GOAL_RADIUS+7} fill="rgba(255,180,0,0.07)" />
      <Circle cx={x} cy={y} r={GOAL_RADIUS}   fill="url(#goalGrad)" />
      <Circle cx={x} cy={y} r={GOAL_RADIUS-5} fill="none" stroke="#ffcc00" strokeWidth="1.5" strokeDasharray="3,3" />
      <Circle cx={x-4} cy={y-4} r={4} fill="rgba(255,255,200,0.6)" />
    </G>
  );
}

function Marble({ x, y }) {
  return (
    <G>
      <Defs>
        <RadialGradient id="marbleGrad" cx="35%" cy="30%" r="65%">
          <Stop offset="0%"   stopColor="#d4cfc9" />
          <Stop offset="25%"  stopColor="#9e9590" />
          <Stop offset="55%"  stopColor="#6b6560" />
          <Stop offset="80%"  stopColor="#4a4542" />
          <Stop offset="100%" stopColor="#2a2825" />
        </RadialGradient>
        <RadialGradient id="marbleVein" cx="60%" cy="65%" r="50%">
          <Stop offset="0%"   stopColor="#7a7570" stopOpacity="0.3" />
          <Stop offset="100%" stopColor="#3a3530" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Ellipse cx={x+2} cy={y+3} rx={BALL_RADIUS+1} ry={BALL_RADIUS-2} fill="rgba(0,0,0,0.4)" />
      <Circle cx={x} cy={y} r={BALL_RADIUS} fill="url(#marbleGrad)" />
      <Circle cx={x} cy={y} r={BALL_RADIUS} fill="url(#marbleVein)" />
      <Ellipse cx={x-3} cy={y-3} rx={3} ry={2} fill="rgba(255,255,255,0.55)" />
      <Circle  cx={x-2} cy={y-2} r={1} fill="rgba(255,255,255,0.8)" />
    </G>
  );
}

function Board() {
  return (
    <G>
      <Defs>
        <LinearGradient id="woodGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0%"   stopColor="#c8a46a" />
          <Stop offset="30%"  stopColor="#b8903a" />
          <Stop offset="60%"  stopColor="#a07830" />
          <Stop offset="100%" stopColor="#8a6520" />
        </LinearGradient>
        <LinearGradient id="boardEdge" x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0%"   stopColor="rgba(255,220,120,0.4)" />
          <Stop offset="100%" stopColor="rgba(0,0,0,0.3)" />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={BOARD_W} height={BOARD_H} rx={12} fill="url(#woodGrad)" />
      {[0.08,0.18,0.27,0.38,0.5,0.62,0.73,0.84,0.93].map((t,i) => (
        <Rect key={i} x={0} y={BOARD_H*t} width={BOARD_W} height={1.5} fill="rgba(120,80,20,0.15)" rx={1} />
      ))}
      <Rect x={0} y={0} width={BOARD_W} height={BOARD_H} rx={12} fill="url(#boardEdge)" />
      <Rect x={0} y={0} width={BOARD_W} height={BOARD_H} rx={12} fill="none" stroke="#6a4a10" strokeWidth={5} />
      <Rect x={3} y={3} width={BOARD_W-6} height={BOARD_H-6} rx={10} fill="none" stroke="rgba(255,200,80,0.3)" strokeWidth={1.5} />
    </G>
  );
}

// Diamond gem shape (octagon-like)
function DiamondGem({ x, y, type, size = 10 }) {
  const { fill, stroke, glow } = DIAMOND_COLORS[type];
  const s = size;
  // Classic diamond shape: top point, wide middle, bottom point
  const pts = `${x},${y-s} ${x+s*0.7},${y-s*0.3} ${x+s*0.7},${y+s*0.3} ${x},${y+s} ${x-s*0.7},${y+s*0.3} ${x-s*0.7},${y-s*0.3}`;
  const ptsInner = `${x},${y-s*0.4} ${x+s*0.35},${y-s*0.1} ${x},${y+s*0.5} ${x-s*0.35},${y-s*0.1}`;

  return (
    <G>
      {/* Glow */}
      <Circle cx={x} cy={y} r={s*1.5} fill={glow} opacity={0.4} />
      {/* Body */}
      <Polygon points={pts} fill={fill} stroke={stroke} strokeWidth={1} />
      {/* Inner facet highlight */}
      <Polygon points={ptsInner} fill="rgba(255,255,255,0.25)" />
      {/* Top sparkle */}
      <Circle cx={x-s*0.2} cy={y-s*0.5} r={s*0.15} fill="rgba(255,255,255,0.8)" />

      {/* Black diamond: lightning bolts around it */}
      {type === DIAMOND_BLACK && (
        <G>
          <Line x1={x-s*1.5} y1={y-s} x2={x-s*0.9} y2={y} stroke="#4499ff" strokeWidth={1.5} />
          <Line x1={x-s*0.9} y1={y}   x2={x-s*1.3} y2={y+s} stroke="#4499ff" strokeWidth={1.5} />
          <Line x1={x+s*1.5} y1={y-s} x2={x+s*0.9} y2={y} stroke="#4499ff" strokeWidth={1.5} />
          <Line x1={x+s*0.9} y1={y}   x2={x+s*1.3} y2={y+s} stroke="#4499ff" strokeWidth={1.5} />
        </G>
      )}

      {/* Fire diamond: flame-like ring */}
      {type === DIAMOND_FIRE && (
        <G>
          <Circle cx={x} cy={y} r={s*1.8} fill="none" stroke="#ff6600" strokeWidth={2} opacity={0.6} strokeDasharray="3,2" />
          <Circle cx={x} cy={y} r={s*2.2} fill="none" stroke="#ffdd00" strokeWidth={1} opacity={0.4} strokeDasharray="2,3" />
        </G>
      )}

      {/* Blue diamond: bigger + extra sparkle */}
      {type === DIAMOND_BLUE && (
        <G>
          <Circle cx={x+s*0.3} cy={y-s*0.6} r={s*0.1} fill="white" />
          <Circle cx={x-s*0.1} cy={y-s*0.3} r={s*0.08} fill="white" />
        </G>
      )}
    </G>
  );
}

function Hearts({ lives }) {
  return (
    <View style={styles.heartsRow}>
      {[0,1,2].map(i => (
        <Text key={i} style={[styles.heart, i >= lives && styles.heartLost]}>
          {i < lives ? '❤️' : '🖤'}
        </Text>
      ))}
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────
//  MAIN GAME
// ─────────────────────────────────────────────────────────────────
export default function App() {
  const [gameState, setGameState] = useState('menu'); // menu | calibrate | playing | dead | win | gameover
  const [level,     setLevel]     = useState(1);
  const [lives,     setLives]     = useState(MAX_LIVES);
  const [score,     setScore]     = useState(0);
  const [timeLeft,  setTimeLeft]  = useState(TIMER_START);
  const [holes,     setHoles]     = useState([]);
  const [diamonds,  setDiamonds]  = useState([]);
  const [startLeft, setStartLeft] = useState(true);
  const [ballPos,   setBallPos]   = useState({ x: 0, y: 0 });
  const [goalPos,   setGoalPos]   = useState({ x: 0, y: 0 });
  const [scorePopup, setScorePopup] = useState(null); // { text, x, y }

  const velRef          = useRef({ x: 0, y: 0 });
  const posRef          = useRef({ x: 0, y: 0 });
  const rawAccelRef     = useRef({ x: 0, y: 0 });
  const smoothAccelRef  = useRef({ x: 0, y: 0 });
  const animFrameRef    = useRef(null);
  const lastTimeRef     = useRef(null);
  const timerRef        = useRef(null);
  const deadRef         = useRef(false);
  const diamondsRef     = useRef([]);
  const goalPosRef      = useRef({ x: 0, y: 0 });
  const livesRef        = useRef(MAX_LIVES);
  const levelRef        = useRef(1);
  const startLeftRef    = useRef(true);
  const scoreRef        = useRef(0);
  const yBaselineRef        = useRef(-0.5);    // will be set during calibration
  const liveAccelRef        = useRef({ x: 0, y: 0 }); // raw sensor, always running
  const hapticTimerFiredRef = useRef({ 15: false, 8: false });

  const flashAnim   = useRef(new Animated.Value(1)).current;
  const popupAnim   = useRef(new Animated.Value(0)).current;

  useEffect(() => { diamondsRef.current  = diamonds;  }, [diamonds]);
  useEffect(() => { goalPosRef.current   = goalPos;    }, [goalPos]);
  useEffect(() => { livesRef.current     = lives;      }, [lives]);
  useEffect(() => { levelRef.current     = level;      }, [level]);
  useEffect(() => { startLeftRef.current = startLeft;  }, [startLeft]);
  useEffect(() => { scoreRef.current     = score;      }, [score]);

  // ── Setup level ────────────────────────────────────────────
  const setupLevel = useCallback((lvl, sl) => {
    const sx = sl ? BALL_RADIUS + 22 : BOARD_W - BALL_RADIUS - 22;
    const sy = BALL_RADIUS + 22;
    const gx = sl ? BOARD_W - GOAL_RADIUS - 22 : GOAL_RADIUS + 22;
    const gy = BOARD_H - GOAL_RADIUS - 22;

    posRef.current       = { x: sx, y: sy };
    velRef.current       = { x: 0, y: 0 };
    smoothAccelRef.current = { x: 0, y: 0 };

    const { holes: h, diamonds: d } = generateLevel(lvl, sl);
    setBallPos({ x: sx, y: sy });
    setGoalPos({ x: gx, y: gy });
    setHoles(h);
    setDiamonds(d);
    diamondsRef.current = d;
    goalPosRef.current  = { x: gx, y: gy };
    setTimeLeft(TIMER_START);
    deadRef.current = false;
    hapticTimerFiredRef.current = { 15: false, 8: false };
  }, []);

  const startGame = useCallback(() => {
    setLevel(1);  levelRef.current = 1;
    setLives(MAX_LIVES);  livesRef.current = MAX_LIVES;
    setScore(0);  scoreRef.current = 0;
    const sl = Math.random() > 0.5;
    setStartLeft(sl);  startLeftRef.current = sl;
    setupLevel(1, sl);
    setGameState('calibrate'); // go to calibration first
  }, [setupLevel]);

  const confirmCalibration = useCallback(() => {
    // Capture current Y as the zero baseline
    yBaselineRef.current = liveAccelRef.current.y;
    setGameState('playing');
  }, []);

  // ── Accelerometer — always on (calibration + gameplay) ────
  useEffect(() => {
    Accelerometer.setUpdateInterval(32);
    const sub = Accelerometer.addListener(({ x, y }) => {
      // Always store raw value (used for calibration snapshot)
      liveAccelRef.current = { x, y };

      if (gameState === 'playing') {
        // Left/right (roll): x ≈ 0 at neutral
        const nx = Math.max(-1, Math.min(1, x / MAX_TILT));
        // Front/back (pitch): subtract calibrated baseline
        const pitchRelative = y - yBaselineRef.current;
        const ny = Math.max(-1, Math.min(1, -pitchRelative / MAX_TILT));
        rawAccelRef.current = { x: nx, y: ny };
      }
    });
    return () => sub.remove();
  }, [gameState]);

  // ── Physics loop ──────────────────────────────────────────
  useEffect(() => {
    if (gameState !== 'playing') {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      return;
    }

    const loop = (ts) => {
      if (!lastTimeRef.current) lastTimeRef.current = ts;
      const dt = Math.min((ts - lastTimeRef.current) / 1000, 0.05);
      lastTimeRef.current = ts;

      if (!deadRef.current) {
        // Smooth gyro (inertia / weight feel)
        // Smooth accelerometer (gives heavy ball feel)
        const sa = smoothAccelRef.current;
        const ra = rawAccelRef.current;
        sa.x += (ra.x - sa.x) * ACCEL_SMOOTH;
        sa.y += (ra.y - sa.y) * ACCEL_SMOOTH;

        // Acceleration proportional to tilt angle (0°=0, 45°=max)
        // Ball speeds up the longer you hold the tilt — correct physics
        velRef.current.x += sa.x * MAX_ACCEL * dt;
        velRef.current.y += sa.y * MAX_ACCEL * dt;

        // Friction — slight resistance, ball still builds speed with sustained tilt
        velRef.current.x *= DAMPING;
        velRef.current.y *= DAMPING;

        let nx = posRef.current.x + velRef.current.x * dt;
        let ny = posRef.current.y + velRef.current.y * dt;

        // Wall bounce
        if (nx < BALL_RADIUS)           { nx = BALL_RADIUS;           velRef.current.x *= -0.35; }
        if (nx > BOARD_W - BALL_RADIUS) { nx = BOARD_W - BALL_RADIUS; velRef.current.x *= -0.35; }
        if (ny < BALL_RADIUS)           { ny = BALL_RADIUS;           velRef.current.y *= -0.35; }
        if (ny > BOARD_H - BALL_RADIUS) { ny = BOARD_H - BALL_RADIUS; velRef.current.y *= -0.35; }

        posRef.current = { x: nx, y: ny };
        setBallPos({ x: nx, y: ny });

        // Check holes
        for (const hole of (holesRef.current || [])) {
          if (Math.hypot(nx - hole.x, ny - hole.y) < HOLE_RADIUS - 2) {
            deadRef.current = true;
            handleFallInHole();
            break;
          }
        }

        // Check diamonds
        const remaining = [];
        let dmChanged = false;
        for (const d of diamondsRef.current) {
          const dist = Math.hypot(nx - d.x, ny - d.y);
          if (dist < BALL_RADIUS + 10) {
            dmChanged = true;
            collectDiamond(d);
          } else {
            remaining.push(d);
          }
        }
        if (dmChanged) {
          diamondsRef.current = remaining;
          setDiamonds([...remaining]);
        }

        // Check goal
        const gp = goalPosRef.current;
        if (Math.hypot(nx - gp.x, ny - gp.y) < GOAL_RADIUS - 4) {
          deadRef.current = true;
          handleLevelComplete();
        }
      }

      animFrameRef.current = requestAnimationFrame(loop);
    };

    lastTimeRef.current = null;
    animFrameRef.current = requestAnimationFrame(loop);
    return () => { if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current); };
  }, [gameState]);

  const holesRef = useRef([]);
  useEffect(() => { holesRef.current = holes; }, [holes]);

  // ── Diamond collection ─────────────────────────────────────
  const collectDiamond = useCallback((d) => {
    const pos = { x: d.x, y: d.y };
    if (d.type === DIAMOND_FIRE) {
      // Kill player
      triggerFlash();
      deadRef.current = true;
      setTimeout(() => loseLife(), 400);
      return;
    }
    const pts = {
      [DIAMOND_RED]:    +10,
      [DIAMOND_PURPLE]: +1,
      [DIAMOND_BLUE]:   +25,
      [DIAMOND_BLACK]:  -10,
    }[d.type] || 0;

    const newScore = Math.max(0, scoreRef.current + pts);
    scoreRef.current = newScore;
    setScore(newScore);

    // Popup
    const popupText = pts >= 0 ? `+${pts}` : `${pts}`;
    setScorePopup({ text: popupText, x: pos.x, y: pos.y, positive: pts >= 0 });
    popupAnim.setValue(1);
    Animated.timing(popupAnim, { toValue: 0, duration: 900, useNativeDriver: true }).start(() => {
      setScorePopup(null);
    });

    if (d.type === DIAMOND_BLACK) triggerFlash();
  }, []);

  // ── Life loss ──────────────────────────────────────────────
  const loseLife = useCallback(() => {
    const newLives = livesRef.current - 1;
    if (newLives <= 0) {
      setLives(0); livesRef.current = 0;
      setGameState('gameover');
    } else {
      setLives(newLives); livesRef.current = newLives;
      setupLevel(levelRef.current, startLeftRef.current);
      setGameState('dead');
      setTimeout(() => setGameState('playing'), 900);
    }
  }, [setupLevel]);

  const triggerFlash = () => {
    Animated.sequence([
      Animated.timing(flashAnim, { toValue: 0.15, duration: 80, useNativeDriver: true }),
      Animated.timing(flashAnim, { toValue: 1,    duration: 80, useNativeDriver: true }),
      Animated.timing(flashAnim, { toValue: 0.15, duration: 80, useNativeDriver: true }),
      Animated.timing(flashAnim, { toValue: 1,    duration: 150, useNativeDriver: true }),
    ]).start();
  };

  const handleFallInHole = useCallback(() => {
    triggerFlash();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    clearInterval(timerRef.current);
    setTimeout(() => loseLife(), 600);
  }, [loseLife]);

  const handleTimeOut = useCallback(() => {
    triggerFlash();
    setTimeout(() => loseLife(), 400);
  }, [loseLife]);

  const handleLevelComplete = useCallback(() => {
    clearInterval(timerRef.current);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setTimeout(() => {
      const newLevel = levelRef.current + 1;
      const newSL = !startLeftRef.current;
      setLevel(newLevel); levelRef.current = newLevel;
      setStartLeft(newSL); startLeftRef.current = newSL;
      setupLevel(newLevel, newSL);
      setGameState('win');
      setTimeout(() => setGameState('playing'), 1200);
    }, 500);
  }, [setupLevel]);

  // ── Timer ──────────────────────────────────────────────────
  useEffect(() => {
    if (gameState !== 'playing') return;
    timerRef.current = setInterval(() => {
      setTimeLeft(t => {
        if (t <= 1) {
          clearInterval(timerRef.current);
          if (!deadRef.current) { deadRef.current = true; handleTimeOut(); }
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(timerRef.current);
  }, [gameState]);

  useEffect(() => {
    if (gameState !== 'playing') return;
    if (timeLeft <= 10 && timeLeft >= 1 && !hapticTimerFiredRef.current[timeLeft]) {
      hapticTimerFiredRef.current[timeLeft] = true;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  }, [timeLeft, gameState]);

  const timerColor = timeLeft > 15 ? '#e8d9a0' : timeLeft > 7 ? '#ff9900' : '#ff3333';

  // ── CALIBRATION ───────────────────────────────────────────
  if (gameState === 'calibrate') {
    return (
      <View style={styles.overlay}>
        <StatusBar hidden />
        <Text style={styles.titleBig}>READY?</Text>
        <Text style={styles.calibText}>
          {"Hold your phone in your\nnatural playing position\nthen tap the button."}
        </Text>
        <Text style={styles.calibSub}>
          {"That angle becomes your zero point.\nTilt from there to move the ball."}
        </Text>
        <TouchableOpacity style={styles.btn} onPress={confirmCalibration}>
          <Text style={styles.btnText}>✓  THIS IS MY POSITION</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ── MENU ──────────────────────────────────────────────────
  if (gameState === 'menu') {
    return (
      <View style={styles.overlay}>
        <StatusBar hidden />
        <Text style={styles.titleBig}>GRANITE{'\n'}MAZE</Text>
        <Text style={styles.subtitle}>Steer the stone.{'\n'}Avoid the void.</Text>
        <TouchableOpacity style={styles.btn} onPress={startGame}>
          <Text style={styles.btnText}>▶  PLAY</Text>
        </TouchableOpacity>
        <Text style={styles.hint}>You'll set your tilt position before playing</Text>
        <View style={styles.legendRow}>
          <Text style={styles.legendItem}>🔴 +10pts</Text>
          <Text style={styles.legendItem}>🟣 +1pt</Text>
          <Text style={styles.legendItem}>🔵 +25pts</Text>
        </View>
        <View style={styles.legendRow}>
          <Text style={styles.legendItem}>⚡ -10pts</Text>
          <Text style={styles.legendItem}>🔥 Death</Text>
        </View>
        <TouchableOpacity style={[styles.btn, styles.btnSecondary]} onPress={async () => {
          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          await new Promise(r => setTimeout(r, 400));
          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          await new Promise(r => setTimeout(r, 400));
          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
        }}>
          <Text style={styles.btnText}>📳  TEST HAPTICS</Text>
        </TouchableOpacity>
        <Text style={styles.credit}>Created by Janusz Murawski{'\n'}janusz@sqpdev.com</Text>
      </View>
    );
  }

  // ── GAME OVER ─────────────────────────────────────────────
  if (gameState === 'gameover') {
    return (
      <View style={styles.overlay}>
        <StatusBar hidden />
        <Text style={styles.titleBig}>GAME{'\n'}OVER</Text>
        <Text style={styles.subtitle}>Level {level}  •  Score {score}</Text>
        <TouchableOpacity style={styles.btn} onPress={startGame}>
          <Text style={styles.btnText}>↺  RETRY</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ── PLAYING ───────────────────────────────────────────────
  return (
    <Animated.View style={[styles.root, { opacity: flashAnim }]}>
      <StatusBar hidden />

      {/* HUD */}
      <View style={styles.hud}>
        <Hearts lives={lives} />
        <View style={styles.timerBox}>
          <Text style={[styles.timerText, { color: timerColor }]}>{String(timeLeft).padStart(2,'0')}</Text>
        </View>
        <Text style={styles.scoreText}>⭐{score}</Text>
        <Text style={styles.levelText}>L{level}</Text>
      </View>

      {/* Banners */}
      {gameState === 'win' && (
        <View style={styles.bannerOverlay}>
          <Text style={styles.bannerText}>⭐ LEVEL {level} ⭐</Text>
        </View>
      )}
      {gameState === 'dead' && (
        <View style={[styles.bannerOverlay, { backgroundColor: 'rgba(180,0,0,0.6)' }]}>
          <Text style={styles.bannerText}>💀 OOPS!</Text>
        </View>
      )}

      {/* Board */}
      <View style={styles.boardWrapper}>
        <Svg width={BOARD_W} height={BOARD_H}>
          <Board />
          <Goal x={goalPos.x} y={goalPos.y} />
          {holes.map(h => <Hole key={h.id} x={h.x} y={h.y} />)}
          {diamonds.map(d => (
            <DiamondGem
              key={d.id}
              x={d.x}
              y={d.y}
              type={d.type}
              size={d.type === DIAMOND_BLUE ? 13 : 9}
            />
          ))}
          <Marble x={ballPos.x} y={ballPos.y} />
        </Svg>

        {/* Score popup overlay */}
        {scorePopup && (
          <Animated.Text style={[
            styles.scorePopup,
            { opacity: popupAnim, top: scorePopup.y - 20, left: scorePopup.x - 20,
              color: scorePopup.positive ? '#ffe066' : '#ff4444' }
          ]}>
            {scorePopup.text}
          </Animated.Text>
        )}
      </View>
    </Animated.View>
  );
}

// ─────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#1a1208',
    alignItems: 'center',
  },
  overlay: {
    flex: 1,
    backgroundColor: '#1a1208',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
  },
  titleBig: {
    fontSize: 44,
    fontWeight: '900',
    color: '#e8c96a',
    textAlign: 'center',
    letterSpacing: 2,
    textShadowColor: 'rgba(255,180,0,0.5)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 16,
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 17,
    color: '#c8a050',
    textAlign: 'center',
    marginBottom: 36,
    lineHeight: 25,
  },
  btnSecondary: {
    backgroundColor: '#555',
    shadowColor: '#aaa',
  },
  btn: {
    backgroundColor: '#c8a030',
    paddingVertical: 14,
    paddingHorizontal: 48,
    borderRadius: 8,
    marginBottom: 20,
    shadowColor: '#ff9900',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
  },
  btnText: {
    fontSize: 22,
    fontWeight: '700',
    color: '#1a1208',
    letterSpacing: 3,
  },
  calibText: {
    color: '#e8d090',
    fontSize: 18,
    textAlign: 'center',
    lineHeight: 30,
    marginBottom: 16,
  },
  calibSub: {
    color: '#a08850',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 36,
  },
  hint: {
    color: '#a08850',
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 16,
  },
  legendRow: {
    flexDirection: 'row',
    gap: 16,
    marginBottom: 6,
  },
  legendItem: {
    color: '#c8a050',
    fontSize: 12,
  },
  credit: {
    color: '#c8a050',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 24,
    lineHeight: 20,
  },
  hud: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 50,
    paddingBottom: 8,
  },
  heartsRow: { flexDirection: 'row', gap: 2 },
  heart:     { fontSize: 18 },
  heartLost: { opacity: 0.3 },
  timerBox: {
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: '#5a4a20',
  },
  timerText: {
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: 2,
  },
  scoreText: {
    color: '#e8d060',
    fontSize: 15,
    fontWeight: '700',
  },
  levelText: {
    color: '#7a6a40',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 1,
  },
  boardWrapper: {
    marginTop: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.7,
    shadowRadius: 20,
    elevation: 12,
  },
  bannerOverlay: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,80,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  bannerText: {
    fontSize: 40,
    fontWeight: '900',
    color: '#fff',
    letterSpacing: 4,
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowOffset: { width: 2, height: 2 },
    textShadowRadius: 8,
  },
  scorePopup: {
    position: 'absolute',
    fontSize: 18,
    fontWeight: '900',
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 4,
  },
});
