import { MutableRefObject, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  COMPOUND_SPECS,
  CornerServiceState,
  CrewRole,
  PitTelemetryState,
  ROLE_CONFIGS,
  TireCompound,
  TimingJudgment,
  WheelCorner,
  createTargetsForRole,
} from '../types/telemetry';

const FIXED_DT = 1 / 120;
const PIT_ENTRY_Z = -24.0;
const BRAKE_START_Z = -9.6;
const PIT_EXIT_Z = 26.0;
const PIT_SPEED_MS = 80 / 3.6; // 22.222 m/s (80 km/h FIA pit lane limit)
const WHEEL_RADIUS_M = 0.358;
const CORNERS: WheelCorner[] = ['FL', 'FR', 'RL', 'RR'];

// Lightweight Web Audio cue synthesizer (only invoked inside user click/key events)
let audioCtx: AudioContext | null = null;

function playCueSound(kind: 'gun' | 'perfect' | 'good' | 'miss' | 'green' | 'start'): void {
  if (typeof window === 'undefined') return;
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    if (kind === 'perfect') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(740, now);
      osc.frequency.exponentialRampToValueAtTime(1180, now + 0.08);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.start(now);
      osc.stop(now + 0.15);
    } else if (kind === 'good') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(560, now);
      osc.frequency.exponentialRampToValueAtTime(740, now + 0.07);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.start(now);
      osc.stop(now + 0.12);
    } else if (kind === 'miss') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.linearRampToValueAtTime(125, now + 0.14);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.start(now);
      osc.stop(now + 0.17);
    } else if (kind === 'green') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.setValueAtTime(1320, now + 0.07);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.start(now);
      osc.stop(now + 0.26);
    } else if (kind === 'gun') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.09);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.10);
      osc.start(now);
      osc.stop(now + 0.11);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.12);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.start(now);
      osc.stop(now + 0.15);
    }
  } catch {
    // Ignore audio context restrictions
  }
}

function resetCornerForStop(c: CornerServiceState, baseBrakeTemp: number, oldTireTemp: number): void {
  c.nutState = 'LOCKED_OLD';
  c.nutTorquePct = 100;
  c.oldWheelPull = 0;
  c.newWheelSlide = 0;
  c.brakeTempC = baseBrakeTemp;
  c.tireTempC = oldTireTemp;
  c.gunConfirm = false;
  c.wheelRemoved = false;
  c.wheelFitted = false;
}

export function startPitStop(telemetryRef: MutableRefObject<PitTelemetryState>): void {
  const t = telemetryRef.current;
  t.phase = 'APPROACH';
  t.phaseTime = 0;
  t.stopTimerMs = 0;

  t.carZ = PIT_ENTRY_Z;
  t.carSpeedMs = PIT_SPEED_MS;
  t.carSpeedKmh = 80;
  t.carPitchRad = 0;
  t.carRollRad = 0;

  t.frontJackPct = 0;
  t.rearJackPct = 0;
  t.frontJackSwing = 0;
  t.rearJackRetract = 1;
  t.frontWingFlapDeg = 0;

  t.gantryLightState = 'RED';
  t.lollipopRaised = 0;
  t.pitLaneTrafficClear = true;

  resetCornerForStop(t.corners.FL, 520, 94);
  resetCornerForStop(t.corners.FR, 515, 93);
  resetCornerForStop(t.corners.RL, 470, 90);
  resetCornerForStop(t.corners.RR, 468, 89);

  t.targets = createTargetsForRole(t.activeRole);
  t.activeTargetIndex = 0;
  t.perfectCount = 0;
  t.penaltyMs = 0;
  t.lastFeedback = null;
  playCueSound('start');
}

export function resetPitStop(telemetryRef: MutableRefObject<PitTelemetryState>): void {
  const t = telemetryRef.current;
  t.phase = 'IDLE';
  t.phaseTime = 0;
  t.stopTimerMs = 0;
  t.carZ = 0;
  t.carSpeedMs = 0;
  t.carSpeedKmh = 0;
  t.carPitchRad = 0;
  t.carRollRad = 0;
  t.frontJackPct = 0;
  t.rearJackPct = 0;
  t.frontJackSwing = 0;
  t.rearJackRetract = 1;
  t.frontWingFlapDeg = 0;
  t.gantryLightState = 'RED';
  t.lollipopRaised = 0;

  resetCornerForStop(t.corners.FL, 540, 92);
  resetCornerForStop(t.corners.FR, 535, 91);
  resetCornerForStop(t.corners.RL, 485, 89);
  resetCornerForStop(t.corners.RR, 480, 88);

  t.targets = createTargetsForRole(t.activeRole);
  t.activeTargetIndex = 0;
  t.perfectCount = 0;
  t.penaltyMs = 0;
  t.lastFeedback = null;
}

export function switchRole(telemetryRef: MutableRefObject<PitTelemetryState>, role: CrewRole): void {
  const t = telemetryRef.current;
  if (t.activeRole !== role) {
    t.activeRole = role;
    t.targets = createTargetsForRole(role);
    t.activeTargetIndex = 0;
    const cfgs = ROLE_CONFIGS[role].targets;
    for (let i = 0; i < 4; i++) {
      t.projectedTargets[i].label = cfgs[i].label;
      t.projectedTargets[i].completed = false;
      t.projectedTargets[i].judgment = 'PENDING';
    }
  }
  t.freeCam = false;
  t.cameraSyncVersion += 1;
}

export function resetRoleCamera(telemetryRef: MutableRefObject<PitTelemetryState>): void {
  const t = telemetryRef.current;
  t.freeCam = false;
  t.cameraSyncVersion += 1;
}

export function setCompound(telemetryRef: MutableRefObject<PitTelemetryState>, compound: TireCompound): void {
  telemetryRef.current.selectedCompound = compound;
}

export function triggerTimingTarget(
  telemetryRef: MutableRefObject<PitTelemetryState>,
  explicitIndex?: number
): TimingJudgment | null {
  const t = telemetryRef.current;
  if (t.phase !== 'SERVICING') return null;

  const idx = t.activeTargetIndex;
  if (idx >= 4) return null;
  if (explicitIndex !== undefined && explicitIndex !== idx) return null;

  const target = t.targets[idx];
  if (target.completed) return null;

  const sweetCenter = 0.5 * (target.sweetSpotStart + target.sweetSpotEnd);
  const deltaMs = Math.round((target.progress - sweetCenter) * target.duration * 1000);

  let judgment: TimingJudgment;
  let penaltyAdd = 0;
  if (target.progress >= 0.65 && target.progress <= 0.89) {
    judgment = 'PERFECT';
    t.perfectCount += 1;
    playCueSound(idx === 3 && t.activeRole === 'lollipop' ? 'green' : 'perfect');
  } else if (target.progress >= 0.50 && target.progress <= 0.96) {
    judgment = 'GOOD';
    penaltyAdd = 75;
    playCueSound('good');
  } else if (target.progress < 0.50) {
    judgment = 'EARLY';
    penaltyAdd = 240;
    playCueSound('miss');
  } else {
    judgment = 'LATE';
    penaltyAdd = 220;
    playCueSound('miss');
  }

  target.completed = true;
  target.judgment = judgment;
  target.deltaMs = deltaMs;
  t.penaltyMs += penaltyAdd;
  t.stopTimerMs += penaltyAdd;
  t.activeTargetIndex = idx + 1;

  const sign = deltaMs >= 0 ? '+' : '';
  t.lastFeedback = {
    text: `${judgment} ${sign}${deltaMs}ms`,
    judgment,
    timestamp: performance.now(),
  };

  if (t.activeRole === 'wheel_gunner' && (idx === 1 || idx === 2)) {
    playCueSound('gun');
  }

  return judgment;
}

function moveToward(cur: number, target: number, maxDelta: number): number {
  if (cur < target) return Math.min(target, cur + maxDelta);
  if (cur > target) return Math.max(target, cur - maxDelta);
  return target;
}

/**
 * Simulates an AI-controlled corner station (or auto-assisted non-player phase)
 * across a realistic ~1.90s F1 corner tire change timeline.
 */
function stepAiCorner(
  c: CornerServiceState,
  elapsedSec: number,
  dt: number,
  jacksUp: boolean,
  selectedCompound: TireCompound,
  cornerOffsetSec: number
): void {
  const localT = elapsedSec - cornerOffsetSec;
  if (localT < 0) return;

  // Stage 1: Loosen nut (0.00 -> 0.44s)
  if (!c.wheelRemoved) {
    if (c.nutState === 'LOCKED_OLD' || c.nutState === 'LOOSENING') {
      c.nutState = 'LOOSENING';
      c.nutTorquePct = moveToward(c.nutTorquePct, 0, dt * 270);
      if (c.nutTorquePct <= 1) {
        c.nutState = 'OFF';
        c.nutTorquePct = 0;
      }
    } else if (c.nutState === 'OFF' && (jacksUp || elapsedSec > 0.65)) {
      // Stage 2: Pull old wheel off hub (0.44 -> 0.85s)
      c.oldWheelPull = moveToward(c.oldWheelPull, 1, dt * 3.1);
      if (c.oldWheelPull >= 0.98) {
        c.wheelRemoved = true;
      }
    }
    return;
  }

  // Stage 3: Slide new tire onto hub (0.85 -> 1.32s)
  if (!c.wheelFitted) {
    c.newWheelSlide = moveToward(c.newWheelSlide, 1, dt * 2.8);
    if (c.newWheelSlide >= 0.98) {
      c.wheelFitted = true;
      c.tireTempC = COMPOUND_SPECS[selectedCompound].blanketTempC;
    }
    return;
  }

  // Stage 4: Torque new nut & confirm green (1.32 -> 1.88s)
  if (c.nutState !== 'TORQUED') {
    c.nutState = 'TIGHTENING';
    c.nutTorquePct = moveToward(c.nutTorquePct, 100, dt * 260);
    if (c.nutTorquePct >= 99.5) {
      c.nutTorquePct = 100;
      c.nutState = 'TORQUED';
    }
    return;
  }

  if (localT >= 1.82) {
    c.gunConfirm = true;
  }
}

function stepPhysicsTick(t: PitTelemetryState, dt: number): void {
  t.phaseTime += dt;

  // Radiative brake cooling / thermal model for all 4 rotors
  for (let i = 0; i < CORNERS.length; i++) {
    const corner = t.corners[CORNERS[i]];
    const ambient = 175;
    if (t.phase === 'BRAKING') {
      const targetPeak = i < 2 ? 935 : 855;
      corner.brakeTempC = moveToward(corner.brakeTempC, targetPeak, dt * 520);
    } else if (t.phase === 'APPROACH') {
      const warmTarget = i < 2 ? 640 : 580;
      corner.brakeTempC = moveToward(corner.brakeTempC, warmTarget, dt * 190);
    } else if (t.phase === 'IDLE') {
      corner.brakeTempC = 515 + Math.sin(t.phaseTime * 1.4 + i) * 12;
    } else {
      corner.brakeTempC -= (corner.brakeTempC - ambient) * 0.055 * dt;
    }
  }

  if (t.phase === 'IDLE') {
    t.carZ = 0;
    t.carSpeedMs = 0;
    t.carSpeedKmh = 0;
    t.carPitchRad = moveToward(t.carPitchRad, 0, dt * 0.25);
    t.gantryLightState = 'RED';
    return;
  }

  if (t.phase === 'APPROACH') {
    t.carSpeedMs = PIT_SPEED_MS;
    t.carSpeedKmh = PIT_SPEED_MS * 3.6;
    t.carZ += t.carSpeedMs * dt;
    t.wheelSpinRad += (t.carSpeedMs / WHEEL_RADIUS_M) * dt;
    t.gantryLightState = 'RED';

    if (t.carZ >= BRAKE_START_Z) {
      t.phase = 'BRAKING';
      t.phaseTime = 0;
    }
    return;
  }

  if (t.phase === 'BRAKING') {
    const distRemaining = Math.max(0.001, -t.carZ);
    // Smooth constant deceleration v^2 = 2 * a * d to dead stop at z = 0
    const decel = (PIT_SPEED_MS * PIT_SPEED_MS) / (2 * Math.abs(BRAKE_START_Z));
    t.carSpeedMs = Math.max(0, t.carSpeedMs - decel * dt);
    t.carSpeedKmh = t.carSpeedMs * 3.6;
    t.carZ += t.carSpeedMs * dt;
    t.wheelSpinRad += (t.carSpeedMs / WHEEL_RADIUS_M) * dt;

    // Nose dive under heavy -2.6g pit box braking (negative X pitch dips +Z nose down)
    const targetPitch = distRemaining > 0.15 ? -0.022 * Math.min(1, t.carSpeedMs / 16) : 0;
    t.carPitchRad = THREE.MathUtils.lerp(t.carPitchRad, targetPitch, Math.min(1, dt * 14));

    if (t.carZ >= -0.02 || t.carSpeedMs <= 0.12) {
      t.carZ = 0;
      t.carSpeedMs = 0;
      t.carSpeedKmh = 0;
      t.phase = 'SERVICING';
      t.phaseTime = 0;
      t.stopTimerMs = 0;
      t.rearJackRetract = 0;
      t.targets = createTargetsForRole(t.activeRole);
      t.activeTargetIndex = 0;
    }
    return;
  }

  if (t.phase === 'SERVICING') {
    t.stopTimerMs += dt * 1000;
    // Damped suspension settle from braking dive
    t.carPitchRad = THREE.MathUtils.lerp(t.carPitchRad, 0, Math.min(1, dt * 12));

    // Advance active sequential timing ring
    const activeIdx = t.activeTargetIndex;
    if (activeIdx < 4) {
      const target = t.targets[activeIdx];
      target.progress += dt / target.duration;
      if (target.progress >= 1.0) {
        target.progress = 1.0;
        target.completed = true;
        target.judgment = 'MISS';
        target.deltaMs = Math.round((1.0 - 0.78) * target.duration * 1000);
        t.penaltyMs += 550;
        t.stopTimerMs += 550;
        t.activeTargetIndex = activeIdx + 1;
        t.lastFeedback = {
          text: 'MISS +550ms',
          judgment: 'MISS',
          timestamp: performance.now(),
        };
      }
    }

    const elapsed = t.phaseTime;
    const fl = t.corners.FL;
    const jacksUp = t.frontJackPct > 0.65 && t.rearJackPct > 0.65;
    const allWheelsMounted =
      t.corners.FL.wheelFitted &&
      t.corners.FR.wheelFitted &&
      t.corners.RL.wheelFitted &&
      t.corners.RR.wheelFitted;
    const allWheelTargetsDone =
      t.corners.FL.gunConfirm &&
      t.corners.FR.gunConfirm &&
      t.corners.RL.gunConfirm &&
      t.corners.RR.gunConfirm;

    // 1. Front Jack kinematics
    if (t.activeRole === 'front_jack') {
      const t0 = t.targets[0].completed;
      const t1 = t.targets[1].completed;
      const t2 = t.targets[2].completed;
      const t3 = t.targets[3].completed;
      const canDrop = t2 && (allWheelsMounted || elapsed > 1.85);
      const liftGoal = canDrop ? 0 : t1 ? 1.0 : t0 ? 0.45 : 0;
      t.frontJackPct = moveToward(t.frontJackPct, liftGoal, dt * 4.5);
      t.frontJackSwing = moveToward(t.frontJackSwing, t3 && t.frontJackPct < 0.15 ? 1.0 : 0.0, dt * 4.2);
    } else {
      const autoLiftGoal = allWheelTargetsDone && elapsed > 1.75 ? 0 : elapsed > 0.04 ? 1.0 : 0;
      t.frontJackPct = moveToward(t.frontJackPct, autoLiftGoal, dt * 4.6);
      t.frontJackSwing = moveToward(
        t.frontJackSwing,
        allWheelTargetsDone && t.frontJackPct < 0.15 ? 1.0 : 0.0,
        dt * 4.5
      );
    }

    // 2. Rear Jack kinematics
    if (t.activeRole === 'rear_jack') {
      const t0 = t.targets[0].completed;
      const t1 = t.targets[1].completed;
      const t3 = t.targets[3].completed;
      const canDrop = t3 && (allWheelsMounted || elapsed > 1.9);
      t.rearJackRetract = moveToward(t.rearJackRetract, canDrop ? 1.0 : t0 ? 0.0 : 0.45, dt * 4.5);
      const liftGoal = canDrop ? 0 : t1 ? 1.0 : t0 ? 0.42 : 0;
      t.rearJackPct = moveToward(t.rearJackPct, liftGoal, dt * 4.5);
    } else {
      const retractGoal = allWheelTargetsDone && elapsed > 1.78 ? 1.0 : 0.0;
      t.rearJackRetract = moveToward(t.rearJackRetract, retractGoal, dt * 4.5);
      const liftGoal = allWheelTargetsDone && elapsed > 1.75 ? 0 : elapsed > 0.08 ? 1.0 : 0;
      t.rearJackPct = moveToward(t.rearJackPct, liftGoal, dt * 4.4);
    }

    // 3. Corner wheel service: FR, RL, RR always run AI; FL responds to player if gunner or tire_swap
    stepAiCorner(t.corners.FR, elapsed, dt, jacksUp, t.selectedCompound, 0.02);
    stepAiCorner(t.corners.RL, elapsed, dt, jacksUp, t.selectedCompound, 0.06);
    stepAiCorner(t.corners.RR, elapsed, dt, jacksUp, t.selectedCompound, 0.08);

    if (t.activeRole === 'wheel_gunner') {
      // Target 0: seat socket, Target 1: loosen nut, Target 2: tighten new nut, Target 3: confirm green
      const t1 = t.targets[1].completed;
      const t2 = t.targets[2].completed;
      const t3 = t.targets[3].completed;

      if (!t1) {
        fl.nutState = t.targets[0].completed ? 'LOOSENING' : 'LOCKED_OLD';
        fl.nutTorquePct = moveToward(fl.nutTorquePct, t.targets[0].completed ? 45 : 100, dt * 220);
      } else if (!fl.wheelRemoved) {
        fl.nutState = 'OFF';
        fl.nutTorquePct = 0;
        if (jacksUp) {
          fl.oldWheelPull = moveToward(fl.oldWheelPull, 1, dt * 3.4);
          if (fl.oldWheelPull >= 0.98) fl.wheelRemoved = true;
        }
      } else if (!fl.wheelFitted) {
        fl.newWheelSlide = moveToward(fl.newWheelSlide, 1, dt * 3.2);
        if (fl.newWheelSlide >= 0.98) {
          fl.wheelFitted = true;
          fl.tireTempC = COMPOUND_SPECS[t.selectedCompound].blanketTempC;
        }
      } else if (!t2) {
        fl.nutState = 'TIGHTENING';
        fl.nutTorquePct = moveToward(fl.nutTorquePct, 55, dt * 180);
      } else {
        fl.nutState = 'TORQUED';
        fl.nutTorquePct = moveToward(fl.nutTorquePct, 100, dt * 320);
        if (t3) fl.gunConfirm = true;
      }
    } else if (t.activeRole === 'tire_swap') {
      // Target 0: grip worn, Target 1: pull clear, Target 2: align new slick, Target 3: seat on hub
      const t0 = t.targets[0].completed;
      const t1 = t.targets[1].completed;
      const t2 = t.targets[2].completed;
      const t3 = t.targets[3].completed;

      if (!t1) {
        fl.nutState = elapsed > 0.1 ? 'LOOSENING' : 'LOCKED_OLD';
        fl.nutTorquePct = moveToward(fl.nutTorquePct, 0, dt * 280);
        if (fl.nutTorquePct <= 1) fl.nutState = 'OFF';
        if (t0 && jacksUp && fl.nutState === 'OFF') {
          fl.oldWheelPull = moveToward(fl.oldWheelPull, 0.45, dt * 2.5);
        }
      } else if (!fl.wheelRemoved) {
        fl.nutState = 'OFF';
        fl.nutTorquePct = 0;
        fl.oldWheelPull = moveToward(fl.oldWheelPull, 1.0, dt * 4.2);
        if (fl.oldWheelPull >= 0.98) fl.wheelRemoved = true;
      } else if (!t3) {
        const goalSlide = t2 ? 0.55 : 0.15;
        fl.newWheelSlide = moveToward(fl.newWheelSlide, goalSlide, dt * 3.2);
      } else if (!fl.wheelFitted) {
        fl.newWheelSlide = moveToward(fl.newWheelSlide, 1.0, dt * 4.5);
        if (fl.newWheelSlide >= 0.98) {
          fl.wheelFitted = true;
          fl.tireTempC = COMPOUND_SPECS[t.selectedCompound].blanketTempC;
        }
      } else {
        fl.nutState = 'TIGHTENING';
        fl.nutTorquePct = moveToward(fl.nutTorquePct, 100, dt * 310);
        if (fl.nutTorquePct >= 99.5) {
          fl.nutState = 'TORQUED';
          fl.gunConfirm = true;
        }
      }
    } else {
      stepAiCorner(fl, elapsed, dt, jacksUp, t.selectedCompound, 0.0);
    }

    // Check if all 4 wheels switched to new compound
    if (
      t.corners.FL.wheelFitted &&
      t.corners.FR.wheelFitted &&
      t.corners.RL.wheelFitted &&
      t.corners.RR.wheelFitted
    ) {
      t.fittedCompound = t.selectedCompound;
    }

    // 4. Front wing flap adjustment
    if (t.activeRole === 'front_wing') {
      const doneCount = t.targets.filter((tg) => tg.completed).length;
      t.frontWingFlapDeg = moveToward(t.frontWingFlapDeg, doneCount * 1.1, dt * 8.0);
    } else {
      t.frontWingFlapDeg = moveToward(t.frontWingFlapDeg, elapsed > 0.7 ? 2.5 : 0, dt * 6.0);
    }

    // 5. Gantry & release readiness
    const gunsReady =
      t.corners.FL.gunConfirm &&
      t.corners.FR.gunConfirm &&
      t.corners.RL.gunConfirm &&
      t.corners.RR.gunConfirm;
    const jacksClear = t.frontJackPct < 0.06 && t.rearJackPct < 0.06;
    const playerDone = t.activeTargetIndex >= 4;

    if (gunsReady && !jacksClear) {
      t.gantryLightState = 'AMBER';
    } else if (gunsReady && jacksClear && playerDone) {
      t.phase = 'RELEASE_WAIT';
      t.phaseTime = 0;
      t.gantryLightState = 'AMBER';
    } else {
      t.gantryLightState = 'RED';
    }
    return;
  }

  if (t.phase === 'RELEASE_WAIT') {
    t.stopTimerMs += dt * 1000;
    t.frontJackPct = moveToward(t.frontJackPct, 0, dt * 5);
    t.rearJackPct = moveToward(t.rearJackPct, 0, dt * 5);
    t.frontJackSwing = moveToward(t.frontJackSwing, 1, dt * 5);
    t.rearJackRetract = moveToward(t.rearJackRetract, 1, dt * 5);

    // Mandatory 0.12s FIA TD022B human-reaction release hold
    if (t.phaseTime >= 0.12) {
      t.gantryLightState = 'GREEN';
      t.lollipopRaised = 1;
      t.lastStopTimeMs = Math.round(t.stopTimerMs);
      if (t.bestStopTimeMs === null || t.lastStopTimeMs < t.bestStopTimeMs) {
        t.bestStopTimeMs = t.lastStopTimeMs;
      }
      t.phase = 'LAUNCH';
      t.phaseTime = 0;
    }
    return;
  }

  if (t.phase === 'LAUNCH') {
    t.gantryLightState = 'GREEN';
    t.lollipopRaised = moveToward(t.lollipopRaised, 1, dt * 6);
    // Brisk pit exit launch up to 80 km/h limiter
    t.carSpeedMs = Math.min(PIT_SPEED_MS, t.carSpeedMs + 16.5 * dt);
    t.carSpeedKmh = t.carSpeedMs * 3.6;
    t.carZ += t.carSpeedMs * dt;
    t.wheelSpinRad += (t.carSpeedMs / WHEEL_RADIUS_M) * dt;
    // Slight rear acceleration squat
    const squat = 0.015 * (1 - t.carSpeedMs / PIT_SPEED_MS);
    t.carPitchRad = THREE.MathUtils.lerp(t.carPitchRad, squat, Math.min(1, dt * 12));

    if (t.carZ >= PIT_EXIT_Z) {
      t.phase = 'COMPLETE';
      t.phaseTime = 0;
      t.carSpeedMs = 0;
      t.carSpeedKmh = 0;
      t.carPitchRad = 0;
    }
    return;
  }
}

export function usePitPhysics(telemetryRef: MutableRefObject<PitTelemetryState>): void {
  const accumulatorRef = useRef(0);
  const projVecRef = useRef(new THREE.Vector3());

  useFrame((state, delta) => {
    const t = telemetryRef.current;
    const clampedDelta = Math.min(delta, 0.05);
    accumulatorRef.current += clampedDelta;

    while (accumulatorRef.current >= FIXED_DT) {
      stepPhysicsTick(t, FIXED_DT);
      accumulatorRef.current -= FIXED_DT;
    }

    // World-to-screen projection for the 4 active role timing targets
    const roleCfg = ROLE_CONFIGS[t.activeRole];
    const v = projVecRef.current;
    const width = state.size.width;
    const height = state.size.height;
    const showOverlays = t.phase === 'SERVICING' || t.phase === 'BRAKING';
    const liftApprox = (t.frontJackPct + t.rearJackPct) * 0.08;

    for (let i = 0; i < 4; i++) {
      const tgt = t.targets[i];
      const cfg = roleCfg.targets[i];
      const out = t.projectedTargets[i];

      out.id = i;
      out.label = cfg.label;
      out.progress = tgt.progress;
      out.completed = tgt.completed;
      out.judgment = tgt.judgment;
      out.deltaMs = tgt.deltaMs;
      out.active = t.phase === 'SERVICING' && i === t.activeTargetIndex && !tgt.completed;
      out.inSweetSpot = tgt.progress >= 0.65 && tgt.progress <= 0.89;

      if (!showOverlays) {
        out.visible = false;
        continue;
      }

      const wx = cfg.worldPos[0];
      const wy = cfg.worldPos[1] + (t.activeRole === 'lollipop' && i > 0 ? 0 : liftApprox);
      const wz = cfg.worldPos[2] + t.carZ;

      v.set(wx, wy, wz).project(state.camera);
      if (v.z > 1 || v.z < -1) {
        out.visible = false;
      } else {
        out.visible = true;
        const rawX = (v.x * 0.5 + 0.5) * width;
        const rawY = (-v.y * 0.5 + 0.5) * height;
        const isCompact = width <= 820;
        const padX = isCompact ? 46 : 64;
        const minY = isCompact ? 136 : 96;
        const maxY = isCompact ? Math.max(150, height - 210) : Math.max(110, height - 96);
        out.x = THREE.MathUtils.clamp(rawX, padX, Math.max(padX, width - padX));
        out.y = THREE.MathUtils.clamp(rawY, minY, maxY);
      }
    }
  });
}
