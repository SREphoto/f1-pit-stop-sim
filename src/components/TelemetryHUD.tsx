import { MutableRefObject, useEffect, useRef, useState } from 'react';
import {
  COMPOUND_SPECS,
  CrewRole,
  PitPhase,
  PitTelemetryState,
  ROLE_CONFIGS,
  ROLE_ORDER,
  TireCompound,
  WheelCorner,
} from '../types/telemetry';
import {
  resetPitStop,
  resetRoleCamera,
  setCompound,
  startPitStop,
  switchRole,
  triggerTimingTarget,
} from '../physics/usePitPhysics';

interface TelemetryHUDProps {
  telemetryRef: MutableRefObject<PitTelemetryState>;
}

const COMPOUNDS: TireCompound[] = ['SOFT', 'MEDIUM', 'HARD', 'INTER', 'WET'];
const CORNERS: WheelCorner[] = ['FL', 'FR', 'RL', 'RR'];

const PHASE_LABELS: Record<PitPhase, string> = {
  IDLE: 'BOX STANDBY',
  APPROACH: 'PIT ENTRY 80 KM/H',
  BRAKING: 'BRAKING ON MARKS',
  SERVICING: 'SERVICING CAR',
  RELEASE_WAIT: 'GUNS CONFIRMED',
  LAUNCH: 'GREEN RELEASE!',
  COMPLETE: 'STOP COMPLETE',
};

function brakeTempColor(tempC: number): string {
  if (tempC >= 820) return '#fb923c';
  if (tempC >= 640) return '#f87171';
  if (tempC >= 450) return '#facc15';
  return '#94a3b8';
}

export function TelemetryHUD({ telemetryRef }: TelemetryHUDProps) {
  const [activeRole, setActiveRole] = useState<CrewRole>(telemetryRef.current.activeRole);
  const [selectedCompound, setSelectedCompoundState] = useState<TireCompound>(
    telemetryRef.current.selectedCompound
  );
  const [phaseSnapshot, setPhaseSnapshot] = useState<PitPhase>(telemetryRef.current.phase);
  const [telemetryOpen, setTelemetryOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth > 820 : true
  );

  // Direct DOM refs for zero-React-churn telemetry updates
  const timerRef = useRef<HTMLDivElement>(null);
  const phaseBadgeRef = useRef<HTMLDivElement>(null);
  const lastStopRef = useRef<HTMLSpanElement>(null);
  const bestStopRef = useRef<HTMLSpanElement>(null);
  const speedRef = useRef<HTMLSpanElement>(null);
  const speedBarRef = useRef<HTMLDivElement>(null);
  const frontJackValRef = useRef<HTMLSpanElement>(null);
  const frontJackBarRef = useRef<HTMLDivElement>(null);
  const rearJackValRef = useRef<HTMLSpanElement>(null);
  const rearJackBarRef = useRef<HTMLDivElement>(null);
  const wingFlapRef = useRef<HTMLSpanElement>(null);
  const gantryLightRef = useRef<HTMLSpanElement>(null);

  const nutRefs = useRef<Record<WheelCorner, HTMLSpanElement | null>>({
    FL: null,
    FR: null,
    RL: null,
    RR: null,
  });
  const brakeRefs = useRef<Record<WheelCorner, HTMLSpanElement | null>>({
    FL: null,
    FR: null,
    RL: null,
    RR: null,
  });
  const tireRefs = useRef<Record<WheelCorner, HTMLSpanElement | null>>({
    FL: null,
    FR: null,
    RL: null,
    RR: null,
  });

  useEffect(() => {
    let rafId = 0;
    let prevPhase: PitPhase = telemetryRef.current.phase;

    const tick = () => {
      const t = telemetryRef.current;

      // Only trigger React state update on rare discrete phase changes (7 per full stop)
      if (t.phase !== prevPhase) {
        prevPhase = t.phase;
        setPhaseSnapshot(t.phase);
      }

      if (timerRef.current) {
        const displayMs =
          t.phase === 'COMPLETE' || t.phase === 'LAUNCH'
            ? (t.lastStopTimeMs ?? t.stopTimerMs)
            : t.stopTimerMs;
        timerRef.current.textContent = `${(displayMs / 1000).toFixed(3)} s`;
      }

      if (phaseBadgeRef.current) {
        phaseBadgeRef.current.textContent = PHASE_LABELS[t.phase];
        phaseBadgeRef.current.dataset.phase = t.phase;
      }

      if (lastStopRef.current) {
        lastStopRef.current.textContent =
          t.lastStopTimeMs !== null ? `${(t.lastStopTimeMs / 1000).toFixed(3)}s` : '--.---s';
      }
      if (bestStopRef.current) {
        bestStopRef.current.textContent =
          t.bestStopTimeMs !== null ? `${(t.bestStopTimeMs / 1000).toFixed(3)}s` : '--.---s';
      }

      if (speedRef.current) {
        speedRef.current.textContent = `${t.carSpeedKmh.toFixed(1)} km/h`;
      }
      if (speedBarRef.current) {
        speedBarRef.current.style.width = `${Math.min(100, (t.carSpeedKmh / 85) * 100).toFixed(1)}%`;
      }

      const fPct = Math.round(t.frontJackPct * 100);
      const rPct = Math.round(t.rearJackPct * 100);
      if (frontJackValRef.current) frontJackValRef.current.textContent = `${fPct}%`;
      if (frontJackBarRef.current) frontJackBarRef.current.style.width = `${fPct}%`;
      if (rearJackValRef.current) rearJackValRef.current.textContent = `${rPct}%`;
      if (rearJackBarRef.current) rearJackBarRef.current.style.width = `${rPct}%`;

      if (wingFlapRef.current) {
        wingFlapRef.current.textContent = `+${t.frontWingFlapDeg.toFixed(1)}°`;
      }

      if (gantryLightRef.current) {
        gantryLightRef.current.textContent = t.gantryLightState;
        gantryLightRef.current.dataset.light = t.gantryLightState;
      }

      for (let i = 0; i < CORNERS.length; i++) {
        const cName = CORNERS[i];
        const cs = t.corners[cName];

        const nutEl = nutRefs.current[cName];
        if (nutEl) {
          const shortNut = cs.gunConfirm
            ? 'OK'
            : cs.nutState === 'LOCKED_OLD'
              ? 'LOCK'
              : cs.nutState === 'LOOSENING'
                ? 'LOOSE'
                : cs.nutState === 'OFF'
                  ? 'OFF'
                  : cs.nutState === 'TIGHTENING'
                    ? 'TORQ'
                    : 'SEAT';
          nutEl.textContent = shortNut;
          nutEl.dataset.status = cs.gunConfirm ? 'ok' : cs.nutState.toLowerCase();
        }

        const brkEl = brakeRefs.current[cName];
        if (brkEl) {
          brkEl.textContent = `${Math.round(cs.brakeTempC)}°C`;
          brkEl.style.color = brakeTempColor(cs.brakeTempC);
        }

        const tirEl = tireRefs.current[cName];
        if (tirEl) {
          tirEl.textContent = `${Math.round(cs.tireTempC)}°C`;
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [telemetryRef]);

  const handleSelectRole = (role: CrewRole) => {
    switchRole(telemetryRef, role);
    setActiveRole(role);
  };

  const handleSelectCompound = (compound: TireCompound) => {
    setCompound(telemetryRef, compound);
    setSelectedCompoundState(compound);
  };

  const handleStartStop = () => {
    startPitStop(telemetryRef);
  };

  const handleReset = () => {
    resetPitStop(telemetryRef);
  };

  const roleCfg = ROLE_CONFIGS[activeRole];
  const isRunning = phaseSnapshot !== 'IDLE' && phaseSnapshot !== 'COMPLETE';

  return (
    <div className="hud-root">
      {/* Top Center: Stopwatch & Primary Pit Stop Launch Controls */}
      <header className="hud-topbar">
        <div className="stopwatch-card">
          <div className="stopwatch-meta">
            <span className="series-tag">2026 FIA PIT LANE TELEMETRY</span>
            <div ref={phaseBadgeRef} className="phase-pill" data-phase="IDLE">
              BOX STANDBY
            </div>
          </div>

          <div className="stopwatch-main">
            <div ref={timerRef} className="stopwatch-digits" data-testid="stop-timer">
              0.000 s
            </div>
            <div className="record-pills">
              <div className="record-item">
                <span>LAST</span>
                <span ref={lastStopRef}>--.---s</span>
              </div>
              <div className="record-item">
                <span>BEST</span>
                <span ref={bestStopRef} className="best-val">
                  --.---s
                </span>
              </div>
              <div className="record-item">
                <span>WR REF</span>
                <span>1.800s</span>
              </div>
            </div>
          </div>

          <div className="action-row">
            <button
              type="button"
              className="btn-primary"
              data-testid="start-pitstop-btn"
              onClick={handleStartStop}
            >
              {phaseSnapshot === 'COMPLETE'
                ? 'REPLAY PIT STOP'
                : isRunning
                  ? 'RESTART STOP'
                  : 'START PIT STOP'}
            </button>
            {phaseSnapshot === 'SERVICING' && (
              <button
                type="button"
                className="btn-hit"
                data-testid="mobile-hit-btn"
                onPointerDown={(e) => {
                  e.preventDefault();
                  triggerTimingTarget(telemetryRef);
                }}
                onKeyDown={(e) => {
                  if (e.code === 'Enter' || e.code === 'Space') {
                    e.preventDefault();
                    triggerTimingTarget(telemetryRef);
                  }
                }}
              >
                HIT TARGET
              </button>
            )}
            <button
              type="button"
              className="btn-secondary"
              data-testid="reset-pitstop-btn"
              onClick={handleReset}
            >
              PARK ON MARKS
            </button>
            <button
              type="button"
              className="btn-secondary btn-toggle-stats"
              data-testid="toggle-telemetry-btn"
              onClick={() => setTelemetryOpen((v) => !v)}
            >
              {telemetryOpen ? 'HIDE TELEM' : 'TELEMETRY'}
            </button>
          </div>
        </div>
      </header>

      {/* Top Left: Motorsport Telemetry Panel */}
      <aside className={`hud-panel hud-telemetry ${telemetryOpen ? '' : 'mobile-collapsed'}`}>
        <div className="panel-header">
          <span>CAR &amp; PIT BOX TELEMETRY</span>
          <span ref={gantryLightRef} className="gantry-chip" data-light="RED">
            RED
          </span>
        </div>

        <div className="metric-block">
          <div className="metric-row">
            <span>PIT SPEED (80 LIMIT)</span>
            <span ref={speedRef} className="mono-val">
              0.0 km/h
            </span>
          </div>
          <div className="bar-track">
            <div ref={speedBarRef} className="bar-fill bar-cyan" />
          </div>
        </div>

        <div className="dual-bars">
          <div className="metric-block">
            <div className="metric-row">
              <span>FRONT JACK</span>
              <span ref={frontJackValRef} className="mono-val">
                0%
              </span>
            </div>
            <div className="bar-track">
              <div ref={frontJackBarRef} className="bar-fill bar-red" />
            </div>
          </div>

          <div className="metric-block">
            <div className="metric-row">
              <span>REAR JACK</span>
              <span ref={rearJackValRef} className="mono-val">
                0%
              </span>
            </div>
            <div className="bar-track">
              <div ref={rearJackBarRef} className="bar-fill bar-amber" />
            </div>
          </div>
        </div>

        <div className="corner-table">
          <div className="corner-head">
            <span>CORNER</span>
            <span>NUT</span>
            <span>ROTOR</span>
            <span>TIRE</span>
          </div>
          {CORNERS.map((c) => (
            <div key={c} className="corner-row">
              <span className="corner-id">{c}</span>
              <span
                ref={(el) => {
                  nutRefs.current[c] = el;
                }}
                className="nut-badge"
                data-status="locked_old"
              >
                LOCK
              </span>
              <span
                ref={(el) => {
                  brakeRefs.current[c] = el;
                }}
                className="mono-val"
              >
                540°C
              </span>
              <span
                ref={(el) => {
                  tireRefs.current[c] = el;
                }}
                className="mono-val muted"
              >
                92°C
              </span>
            </div>
          ))}
        </div>

        <div className="metric-row wing-row">
          <span>FRONT WING FLAP</span>
          <span ref={wingFlapRef} className="mono-val">
            +0.0°
          </span>
        </div>
      </aside>

      {/* Bottom Left: Crew Role Selector */}
      <section className="hud-panel hud-roles">
        <div className="panel-header">
          <span>CREW STATION CONTROL</span>
          <button
            type="button"
            className="btn-mini"
            onClick={() => resetRoleCamera(telemetryRef)}
          >
            RESET CAM
          </button>
        </div>

        <div className="role-grid">
          {ROLE_ORDER.map((r) => (
            <button
              key={r}
              type="button"
              data-testid={`role-btn-${r}`}
              className={`role-btn ${activeRole === r ? 'active' : ''}`}
              onClick={() => handleSelectRole(r)}
            >
              {ROLE_CONFIGS[r].shortName}
            </button>
          ))}
        </div>
        <p className="role-desc">
          <strong>{roleCfg.title}:</strong> {roleCfg.description}
        </p>
      </section>

      {/* Bottom Right: Tire Compound Selector & Controls */}
      <section className="hud-panel hud-compounds">
        <div className="panel-header">
          <span>TIRE COMPOUND</span>
          <span className="compound-spec">{COMPOUND_SPECS[selectedCompound].label}</span>
        </div>

        <div className="compound-row">
          {COMPOUNDS.map((cmp) => {
            const spec = COMPOUND_SPECS[cmp];
            return (
              <button
                key={cmp}
                type="button"
                data-testid={`compound-btn-${cmp}`}
                className={`compound-btn ${selectedCompound === cmp ? 'active' : ''}`}
                onClick={() => handleSelectCompound(cmp)}
              >
                <span className="tire-dot" style={{ borderColor: spec.color }} />
                <span>{cmp}</span>
              </button>
            );
          })}
        </div>

        <div className="hint-strip">
          Click rings <strong>1→4</strong> or press <kbd>SPACE</kbd> inside green zone • Drag to orbit
        </div>
      </section>
    </div>
  );
}
