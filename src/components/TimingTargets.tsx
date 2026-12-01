import { MutableRefObject, useEffect, useRef } from 'react';
import { PitTelemetryState } from '../types/telemetry';
import { triggerTimingTarget } from '../physics/usePitPhysics';

interface TimingTargetsProps {
  telemetryRef: MutableRefObject<PitTelemetryState>;
}

const TARGET_INDICES = [0, 1, 2, 3] as const;

export function TimingTargets({ telemetryRef }: TimingTargetsProps) {
  const nodeRefs = useRef<(HTMLButtonElement | null)[]>([null, null, null, null]);
  const approachRingRefs = useRef<(SVGCircleElement | null)[]>([null, null, null, null]);
  const labelRefs = useRef<(HTMLSpanElement | null)[]>([null, null, null, null]);
  const badgeRefs = useRef<(HTMLSpanElement | null)[]>([null, null, null, null]);
  const lineRefs = useRef<(SVGLineElement | null)[]>([null, null, null]);
  const feedbackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat) {
        if (telemetryRef.current.phase === 'SERVICING') {
          e.preventDefault();
          triggerTimingTarget(telemetryRef);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [telemetryRef]);

  useEffect(() => {
    let rafId = 0;

    const tick = () => {
      const t = telemetryRef.current;
      const overlays = t.projectedTargets;

      for (let i = 0; i < 4; i++) {
        const el = nodeRefs.current[i];
        const ring = approachRingRefs.current[i];
        const lbl = labelRefs.current[i];
        const bdg = badgeRefs.current[i];
        const ov = overlays[i];

        if (!el) continue;

        if (!ov.visible || (ov.completed && t.phase !== 'SERVICING')) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }

        el.style.transform = `translate3d(${ov.x}px, ${ov.y}px, 0) translate(-50%, -50%)`;

        if (ov.completed) {
          el.style.opacity = '0.52';
          el.style.pointerEvents = 'none';
          el.dataset.state = 'done';
        } else if (ov.active) {
          el.style.opacity = '1';
          el.style.pointerEvents = 'auto';
          el.dataset.state = ov.inSweetSpot ? 'sweet' : 'active';
        } else {
          el.style.opacity = t.phase === 'BRAKING' ? '0.45' : '0.42';
          el.style.pointerEvents = 'none';
          el.dataset.state = 'queued';
        }

        if (lbl) {
          lbl.textContent = ov.label;
          lbl.style.display = ov.active ? 'block' : 'none';
        }
        if (bdg) {
          bdg.textContent = ov.completed ? ov.judgment : `${i + 1}`;
        }

        if (ring) {
          // Shrink approach ring from r = 52 down to r = 18 across progress 0..1
          const r = ov.active ? Math.max(15, 52 - ov.progress * 34) : 26;
          ring.setAttribute('r', r.toFixed(1));
          const stroke = ov.completed
            ? ov.judgment === 'PERFECT'
              ? '#22c55e'
              : ov.judgment === 'GOOD'
                ? '#38bdf8'
                : '#f59e0b'
            : ov.active
              ? ov.inSweetSpot
                ? '#22c55e'
                : ov.progress > 0.89
                  ? '#f97316'
                  : '#38bdf8'
              : 'rgba(148, 163, 184, 0.45)';
          ring.setAttribute('stroke', stroke);
          ring.setAttribute('stroke-width', ov.inSweetSpot && ov.active ? '4.5' : '2.8');
        }
      }

      // Connector lines 1 -> 2 -> 3 -> 4
      for (let i = 0; i < 3; i++) {
        const line = lineRefs.current[i];
        if (!line) continue;
        const a = overlays[i];
        const b = overlays[i + 1];
        if (a.visible && b.visible && t.phase === 'SERVICING') {
          line.setAttribute('x1', a.x.toFixed(1));
          line.setAttribute('y1', a.y.toFixed(1));
          line.setAttribute('x2', b.x.toFixed(1));
          line.setAttribute('y2', b.y.toFixed(1));
          line.style.opacity = a.completed && !b.completed ? '0.85' : '0.28';
        } else {
          line.style.opacity = '0';
        }
      }

      // Flash timing feedback badge
      const fb = feedbackRef.current;
      if (fb) {
        const last = t.lastFeedback;
        if (last && performance.now() - last.timestamp < 950) {
          fb.style.opacity = '1';
          fb.textContent = last.text;
          fb.dataset.judgment = last.judgment;
        } else {
          fb.style.opacity = '0';
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [telemetryRef]);

  return (
    <div className="timing-overlay" aria-label="Sequential Pit Timing Targets">
      <svg className="timing-connectors" width="100%" height="100%">
        {[0, 1, 2].map((i) => (
          <line
            key={i}
            ref={(el) => {
              lineRefs.current[i] = el;
            }}
            stroke="#38bdf8"
            strokeWidth="2"
            strokeDasharray="6 6"
          />
        ))}
      </svg>

      {TARGET_INDICES.map((i) => (
        <button
          key={i}
          type="button"
          ref={(el) => {
            nodeRefs.current[i] = el;
          }}
          className="timing-node"
          data-testid={`timing-target-${i}`}
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            triggerTimingTarget(telemetryRef, i);
          }}
          onKeyDown={(e) => {
            if (e.code === 'Enter' || e.code === 'Space') {
              e.preventDefault();
              triggerTimingTarget(telemetryRef, i);
            }
          }}
        >
          <svg className="timing-svg" width="116" height="116" viewBox="-58 -58 116 116">
            {/* Sweet-spot target ring (fixed at optimal r = 25.5) */}
            <circle
              cx="0"
              cy="0"
              r="25.5"
              fill="rgba(15, 23, 42, 0.55)"
              stroke="rgba(248, 250, 252, 0.35)"
              strokeWidth="2"
              strokeDasharray="4 3"
            />
            {/* Shrinking timing ring */}
            <circle
              ref={(el) => {
                approachRingRefs.current[i] = el;
              }}
              cx="0"
              cy="0"
              r="48"
              fill="none"
              stroke="#38bdf8"
              strokeWidth="3"
            />
          </svg>
          <span
            ref={(el) => {
              badgeRefs.current[i] = el;
            }}
            className="timing-index"
          >
            {i + 1}
          </span>
          <span
            ref={(el) => {
              labelRefs.current[i] = el;
            }}
            className="timing-label"
          >
            TARGET {i + 1}
          </span>
        </button>
      ))}

      <div ref={feedbackRef} className="timing-feedback" />
    </div>
  );
}
