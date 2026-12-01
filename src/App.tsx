import { Component, ErrorInfo, MutableRefObject, ReactNode, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, useProgress } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import {
  PitTelemetryState,
  ROLE_CONFIGS,
  createInitialTelemetryState,
} from './types/telemetry';
import { usePitPhysics } from './physics/usePitPhysics';
import { F1Car } from './components/F1Car';
import { PitCrew } from './components/PitCrew';
import { PitEnvironment } from './components/PitEnvironment';
import { TimingTargets } from './components/TimingTargets';
import { TelemetryHUD } from './components/TelemetryHUD';

class CanvasErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(err: Error) {
    return { hasError: true, message: err.message };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[PitStopSim] 3D Scene Error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="error-fallback">
          <h2>WebGL Simulation Error</h2>
          <p>{this.state.message}</p>
        </div>
      );
    }
    return this.props.children;
  }
}

function LoadingOverlay() {
  const { active, progress } = useProgress();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!active && progress >= 100) {
      const timer = setTimeout(() => setDismissed(true), 250);
      return () => clearTimeout(timer);
    }
  }, [active, progress]);

  if (dismissed) return null;

  return (
    <div className={`loader-overlay ${!active && progress >= 100 ? 'fade-out' : ''}`}>
      <div className="loader-box">
        <div className="loader-title">APEX GP // PIT STOP TELEMETRY</div>
        <div className="loader-sub">Loading 2026 F1 Chassis &amp; Rigged Pit Crew ({Math.round(progress)}%)</div>
        <div className="loader-track">
          <div className="loader-fill" style={{ width: `${Math.min(100, progress)}%` }} />
        </div>
      </div>
    </div>
  );
}

interface CameraControllerProps {
  telemetryRef: MutableRefObject<PitTelemetryState>;
}

function CameraController({ telemetryRef }: CameraControllerProps) {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const { camera, size } = useThree();
  const desiredPosRef = useRef(new THREE.Vector3(...ROLE_CONFIGS.wheel_gunner.cameraPos));
  const desiredTargetRef = useRef(new THREE.Vector3(...ROLE_CONFIGS.wheel_gunner.cameraTarget));
  const offsetVecRef = useRef(new THREE.Vector3());
  const lastSyncRef = useRef(-1);
  const lastPortraitRef = useRef<boolean | null>(null);
  const settlingRef = useRef(true);

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    const onUserInteract = () => {
      telemetryRef.current.freeCam = true;
      settlingRef.current = false;
    };
    controls.addEventListener('start', onUserInteract);
    return () => controls.removeEventListener('start', onUserInteract);
  }, [telemetryRef]);

  useFrame((_, delta) => {
    const t = telemetryRef.current;
    const controls = controlsRef.current;
    if (!controls) return;

    const isPortrait = size.width / Math.max(1, size.height) < 0.85;
    const portraitChanged = lastPortraitRef.current !== isPortrait;

    if (portraitChanged) {
      lastPortraitRef.current = isPortrait;
      const persp = camera as THREE.PerspectiveCamera;
      if (persp.isPerspectiveCamera) {
        persp.fov = isPortrait ? 56 : 42;
        persp.updateProjectionMatrix();
      }
    }

    if (t.cameraSyncVersion !== lastSyncRef.current || (portraitChanged && !t.freeCam)) {
      lastSyncRef.current = t.cameraSyncVersion;
      const cfg = ROLE_CONFIGS[t.activeRole];
      desiredTargetRef.current.set(...cfg.cameraTarget);
      desiredPosRef.current.set(...cfg.cameraPos);
      if (isPortrait) {
        offsetVecRef.current
          .subVectors(desiredPosRef.current, desiredTargetRef.current)
          .multiplyScalar(1.32);
        desiredPosRef.current.copy(desiredTargetRef.current).add(offsetVecRef.current);
      }
      settlingRef.current = true;
    }

    if (settlingRef.current && !t.freeCam) {
      const alpha = Math.min(1, delta * 5.2);
      camera.position.lerp(desiredPosRef.current, alpha);
      controls.target.lerp(desiredTargetRef.current, alpha);
      controls.update();

      if (
        camera.position.distanceTo(desiredPosRef.current) < 0.015 &&
        controls.target.distanceTo(desiredTargetRef.current) < 0.015
      ) {
        camera.position.copy(desiredPosRef.current);
        controls.target.copy(desiredTargetRef.current);
        controls.update();
        settlingRef.current = false;
      }
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.07}
      maxPolarAngle={Math.PI * 0.485}
      minDistance={1.5}
      maxDistance={16}
    />
  );
}

function PitSimulationScene({ telemetryRef }: { telemetryRef: MutableRefObject<PitTelemetryState> }) {
  usePitPhysics(telemetryRef);

  return (
    <>
      <PitEnvironment telemetryRef={telemetryRef} />
      <F1Car telemetryRef={telemetryRef} />
      <PitCrew telemetryRef={telemetryRef} />
      <CameraController telemetryRef={telemetryRef} />
    </>
  );
}

export default function App() {
  const telemetryRef = useRef<PitTelemetryState>(createInitialTelemetryState('wheel_gunner', 'SOFT'));
  const isMobile = useMemo(
    () =>
      typeof window !== 'undefined' &&
      (window.innerWidth <= 820 || /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)),
    []
  );

  return (
    <div className="app-shell">
      <CanvasErrorBoundary>
        <Canvas
          shadows
          dpr={isMobile ? [1, 1.5] : [1, 2]}
          camera={{
            position: ROLE_CONFIGS.wheel_gunner.cameraPos,
            fov: 42,
            near: 0.1,
            far: 120,
          }}
          gl={{
            antialias: true,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.08,
          }}
        >
          <Suspense fallback={null}>
            <PitSimulationScene telemetryRef={telemetryRef} />
          </Suspense>
        </Canvas>
      </CanvasErrorBoundary>

      <TimingTargets telemetryRef={telemetryRef} />
      <TelemetryHUD telemetryRef={telemetryRef} />
      <LoadingOverlay />
    </div>
  );
}
