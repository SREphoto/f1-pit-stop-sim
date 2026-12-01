import { MutableRefObject, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import * as THREE from 'three';
import { PitTelemetryState } from '../types/telemetry';
import {
  getCarbonFiberTextures,
  getPitAsphaltTextures,
  getTireSidewallTexture,
} from '../shaders/pitShaders';

interface PitEnvironmentProps {
  telemetryRef: MutableRefObject<PitTelemetryState>;
}

function createGantrySignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 1024, 0);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(0.5, '#172033');
  grad.addColorStop(1, '#0f172a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 192);

  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 1024, 14);
  ctx.fillRect(0, 178, 1024, 14);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 58px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('APEX GP  //  PIT BOX 01', 512, 82);

  ctx.fillStyle = '#38bdf8';
  ctx.font = '700 24px monospace';
  ctx.fillText('FIA TELEMETRY  •  80 KM/H LIMIT  •  BOX THIS LAP', 512, 138);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function buildPneumaticHoseGeometry(
  start: THREE.Vector3,
  end: THREE.Vector3,
  coils = 8
): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  const totalSteps = 64;
  for (let i = 0; i <= totalSteps; i++) {
    const t = i / totalSteps;
    const x = THREE.MathUtils.lerp(start.x, end.x, t);
    const z = THREE.MathUtils.lerp(start.z, end.z, t);
    // Catenary sag + helical coil in middle 65% of drop
    const sag = Math.sin(t * Math.PI) * 0.14;
    const y = THREE.MathUtils.lerp(start.y, end.y, Math.pow(t, 0.88)) - sag;

    const coilEnv = Math.sin(Math.min(1, Math.max(0, (t - 0.14) / 0.72)) * Math.PI);
    const angle = t * Math.PI * 2 * coils;
    const r = 0.055 * coilEnv;

    pts.push(new THREE.Vector3(x + Math.cos(angle) * r, y, z + Math.sin(angle) * r));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 72, 0.015, 8, false);
}

export function PitEnvironment({ telemetryRef }: PitEnvironmentProps) {
  const isMobile = useMemo(
    () =>
      typeof window !== 'undefined' &&
      (window.innerWidth <= 820 || /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)),
    []
  );
  const frontJackGroupRef = useRef<THREE.Group>(null);
  const frontJackHandleRef = useRef<THREE.Group>(null);
  const frontJackCradleRef = useRef<THREE.Group>(null);

  const rearJackGroupRef = useRef<THREE.Group>(null);
  const rearJackHandleRef = useRef<THREE.Group>(null);
  const rearJackCradleRef = useRef<THREE.Group>(null);

  const hoseRefs = useRef<(THREE.Mesh | null)[]>([null, null, null, null]);
  const ledRedMatsRef = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const ledAmberMatsRef = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const ledGreenMatsRef = useRef<(THREE.MeshStandardMaterial | null)[]>([]);

  const assets = useMemo(() => {
    const asphalt = getPitAsphaltTextures();
    const carbon = getCarbonFiberTextures();
    const signTex = createGantrySignTexture();

    const carbonMat = new THREE.MeshPhysicalMaterial({
      color: '#1b2029',
      map: carbon.map,
      normalMap: carbon.normalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: carbon.roughnessMap,
      roughness: 0.40,
      metalness: 0.22,
      clearcoat: 0.35,
      clearcoatRoughness: 0.22,
    });

    const titaniumMat = new THREE.MeshStandardMaterial({
      color: '#94a3b8',
      roughness: 0.24,
      metalness: 0.88,
    });

    const crimsonAnodizedMat = new THREE.MeshStandardMaterial({
      color: '#dc2626',
      roughness: 0.32,
      metalness: 0.62,
    });

    const hoseMat = new THREE.MeshStandardMaterial({
      color: '#17191e',
      roughness: 0.52,
      metalness: 0.12,
    });

    const hoses = [
      buildPneumaticHoseGeometry(new THREE.Vector3(1.58, 3.12, 1.72), new THREE.Vector3(1.42, 0.56, 1.69), 9),
      buildPneumaticHoseGeometry(new THREE.Vector3(-1.58, 3.12, 1.72), new THREE.Vector3(-1.42, 0.56, 1.69), 9),
      buildPneumaticHoseGeometry(new THREE.Vector3(1.56, 3.12, -1.68), new THREE.Vector3(1.40, 0.56, -1.71), 9),
      buildPneumaticHoseGeometry(new THREE.Vector3(-1.56, 3.12, -1.68), new THREE.Vector3(-1.40, 0.56, -1.71), 9),
    ];

    return {
      asphalt,
      signTex,
      carbonMat,
      titaniumMat,
      crimsonAnodizedMat,
      hoseMat,
      hoses,
    };
  }, []);

  useFrame((state) => {
    const t = telemetryRef.current;
    const elapsed = state.clock.elapsedTime;

    // 1. Front Quick-Lift Carbon Jack kinematics
    if (frontJackGroupRef.current && frontJackHandleRef.current && frontJackCradleRef.current) {
      const swing = t.frontJackSwing;
      frontJackGroupRef.current.position.set(swing * 1.18, 0, 2.86 + swing * 0.45);
      frontJackGroupRef.current.rotation.y = -swing * 1.15;

      // Pump handle downward as cradle lifts car nose
      frontJackHandleRef.current.rotation.x = t.frontJackPct * 0.44;
      frontJackCradleRef.current.position.y = 0.04 + t.frontJackPct * 0.165;
    }

    // 2. Rear Carbon Jack kinematics
    if (rearJackGroupRef.current && rearJackHandleRef.current && rearJackCradleRef.current) {
      const retract = t.rearJackRetract;
      rearJackGroupRef.current.position.set(0, 0, -2.44 - retract * 0.72);
      rearJackHandleRef.current.rotation.x = -t.rearJackPct * 0.40;
      rearJackCradleRef.current.position.y = 0.05 + t.rearJackPct * 0.165;
    }

    // 3. Subtle pneumatic hose sway when gunners engage
    for (let i = 0; i < 4; i++) {
      const m = hoseRefs.current[i];
      if (!m) continue;
      const sway = t.phase === 'SERVICING' ? Math.sin(elapsed * 9.0 + i * 1.7) * 0.018 : Math.sin(elapsed * 1.2 + i) * 0.005;
      m.rotation.z = sway;
    }

    // 4. Overhead Gantry LED Release Light Array
    const light = t.gantryLightState;
    for (let i = 0; i < ledRedMatsRef.current.length; i++) {
      const mat = ledRedMatsRef.current[i];
      if (!mat) continue;
      const on = light === 'RED';
      mat.emissiveIntensity = on ? 3.4 : 0.08;
      mat.color.set(on ? '#ff2424' : '#3a1111');
    }
    for (let i = 0; i < ledAmberMatsRef.current.length; i++) {
      const mat = ledAmberMatsRef.current[i];
      if (!mat) continue;
      const on = light === 'AMBER';
      mat.emissiveIntensity = on ? 3.5 : 0.08;
      mat.color.set(on ? '#fbbf24' : '#3b2b0c');
    }
    for (let i = 0; i < ledGreenMatsRef.current.length; i++) {
      const mat = ledGreenMatsRef.current[i];
      if (!mat) continue;
      const on = light === 'GREEN';
      mat.emissiveIntensity = on ? 4.2 : 0.08;
      mat.color.set(on ? '#22c55e' : '#0b2e18');
    }
  });

  return (
    <group name="PitEnvironmentRoot">
      {/* Procedural HDRI IBL Environment (zero network calls) */}
      <Environment resolution={256} frames={1} environmentIntensity={0.88}>
        <color attach="background" args={['#090d16']} />
        {/* Overhead pit-box LED light bank */}
        <Lightformer
          form="rect"
          intensity={3.4}
          color="#f8fafc"
          scale={[12, 4, 1]}
          position={[0, 7.5, 0]}
          rotation={[Math.PI / 2, 0, 0]}
        />
        {/* Garage side warm bay wash */}
        <Lightformer
          form="rect"
          intensity={2.1}
          color="#e2e8f0"
          scale={[14, 3.5, 1]}
          position={[-8, 3.5, 0]}
          rotation={[0, Math.PI / 2, 0]}
        />
        {/* Pit-wall floodlight rim */}
        <Lightformer
          form="rect"
          intensity={2.4}
          color="#93c5fd"
          scale={[16, 2.5, 1]}
          position={[10, 4.5, 2]}
          rotation={[0, -Math.PI / 2, 0]}
        />
        <Lightformer
          form="ring"
          intensity={1.6}
          color="#fef08a"
          scale={5}
          position={[0, 5, 10]}
          rotation={[0, Math.PI, 0]}
        />
      </Environment>

      {/* Atmospheric depth & primary pit-lane illumination */}
      <color attach="background" args={['#070a12']} />
      <fog attach="fog" args={['#070a12', 24, 68]} />

      <hemisphereLight args={['#cbd5e1', '#111827', 0.45]} />

      <directionalLight
        position={[7.5, 13.5, 8.5]}
        intensity={2.3}
        color="#fffaf0"
        castShadow
        shadow-mapSize={isMobile ? [1024, 1024] : [2048, 2048]}
        shadow-camera-near={1}
        shadow-camera-far={42}
        shadow-camera-left={-10}
        shadow-camera-right={10}
        shadow-camera-top={10}
        shadow-camera-bottom={-10}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
      />

      <directionalLight position={[-8, 7, -6]} intensity={0.85} color="#7dd3fc" />

      <spotLight
        position={[0, 5.2, 0.4]}
        angle={0.78}
        penumbra={0.65}
        intensity={24}
        distance={14}
        color="#f8fafc"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0005}
      />

      {/* Outer Pit Lane Tarmac */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[48, 96]} />
        <meshStandardMaterial color="#1f232b" roughness={0.88} metalness={0.04} />
      </mesh>

      {/* 2K Rubbered-Asphalt Pit Box Surface (aligned so front wheels land on yellow/red marks at z=+1.69m) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} receiveShadow>
        <planeGeometry args={[9.4, 12.52]} />
        <meshStandardMaterial
          map={assets.asphalt.map}
          normalMap={assets.asphalt.normalMap}
          normalScale={new THREE.Vector2(0.85, 0.85)}
          roughnessMap={assets.asphalt.roughnessMap}
          roughness={1.0}
          metalness={0.04}
        />
      </mesh>

      {/* Fast-lane white dashed divider line */}
      {Array.from({ length: 18 }).map((_, i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[3.45, 0.004, -36 + i * 4.2]}>
          <planeGeometry args={[0.16, 2.2]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.65} />
        </mesh>
      ))}

      {/* FIA Pit Wall & Debris Fence (x = +6.6m) */}
      <group position={[6.6, 0, 0]} name="PitWall">
        <mesh position={[0, 0.55, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.45, 1.1, 72]} />
          <meshStandardMaterial color="#272c36" roughness={0.82} metalness={0.08} />
        </mesh>
        <mesh position={[-0.23, 1.02, 0]}>
          <boxGeometry args={[0.04, 0.14, 72]} />
          <meshStandardMaterial color="#dc2626" roughness={0.5} />
        </mesh>
        {Array.from({ length: 15 }).map((_, i) => (
          <mesh key={i} position={[0, 1.9, -28 + i * 4]} castShadow>
            <cylinderGeometry args={[0.035, 0.04, 1.7, 8]} />
            <primitive object={assets.titaniumMat} attach="material" />
          </mesh>
        ))}
      </group>

      {/* Pit Garage Facade & Equipment Wall (x = -4.9m) */}
      <group position={[-4.9, 0, 0]} name="PitGarageBackdrop">
        <mesh position={[-0.4, 2.6, 0]} receiveShadow>
          <boxGeometry args={[0.6, 5.2, 22]} />
          <meshStandardMaterial color="#11151d" roughness={0.75} metalness={0.2} />
        </mesh>
        {/* Garage structural columns */}
        {[-6.5, -2.5, 2.5, 6.5].map((zPos, i) => (
          <mesh key={i} position={[0, 2.6, zPos]} castShadow receiveShadow>
            <boxGeometry args={[0.45, 5.2, 0.45]} />
            <primitive object={assets.carbonMat} attach="material" />
          </mesh>
        ))}
        {/* Garage overhead light strips */}
        {[-4.5, 0, 4.5].map((zPos, i) => (
          <mesh key={i} position={[0.1, 4.15, zPos]}>
            <boxGeometry args={[0.12, 0.10, 3.6]} />
            <meshStandardMaterial
              color="#f8fafc"
              emissive="#e0f2fe"
              emissiveIntensity={2.2}
              toneMapped={false}
            />
          </mesh>
        ))}
        {/* Spare Wheel Rack inside garage mouth */}
        <group position={[0.65, 0, -0.4]}>
          <mesh position={[0, 0.55, 0]} castShadow>
            <boxGeometry args={[0.65, 1.1, 1.8]} />
            <primitive object={assets.carbonMat} attach="material" />
          </mesh>
          {[-0.55, 0, 0.55].map((zOff, idx) => (
            <mesh key={idx} position={[0.05, 1.44, zOff]} rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.34, 0.34, 0.32, 24]} />
              <meshStandardMaterial
                map={getTireSidewallTexture(idx === 0 ? 'SOFT' : idx === 1 ? 'MEDIUM' : 'HARD')}
                color="#17191f"
                roughness={0.72}
              />
            </mesh>
          ))}
        </group>
      </group>

      {/* Sculpted Cantilevered Carbon Overhead Pit Gantry */}
      <group name="OverheadPitGantry">
        {/* Main rear & front truss booms */}
        {[1.72, -1.68].map((zPos, idx) => (
          <group key={idx} position={[0, 3.28, zPos]}>
            <mesh position={[-1.4, 0, 0]} castShadow>
              <boxGeometry args={[6.8, 0.14, 0.16]} />
              <primitive object={assets.carbonMat} attach="material" />
            </mesh>
            <mesh position={[-1.4, 0.24, 0]} castShadow>
              <boxGeometry args={[6.8, 0.08, 0.12]} />
              <primitive object={assets.titaniumMat} attach="material" />
            </mesh>
            {/* Truss struts */}
            {[-4.2, -3.0, -1.8, -0.6, 0.6, 1.7].map((xPos, k) => (
              <mesh key={k} position={[xPos, 0.12, 0]} rotation={[0, 0, k % 2 === 0 ? 0.55 : -0.55]}>
                <cylinderGeometry args={[0.018, 0.018, 0.30, 8]} />
                <primitive object={assets.titaniumMat} attach="material" />
              </mesh>
            ))}
          </group>
        ))}

        {/* Longitudinal overhead gantry spine & light canopy */}
        <mesh position={[0, 3.38, 0.02]} castShadow>
          <boxGeometry args={[0.38, 0.18, 4.4]} />
          <primitive object={assets.carbonMat} attach="material" />
        </mesh>
        <mesh position={[-1.6, 3.34, 0.02]}>
          <boxGeometry args={[0.24, 0.12, 3.8]} />
          <primitive object={assets.carbonMat} attach="material" />
        </mesh>
        <mesh position={[1.6, 3.34, 0.02]}>
          <boxGeometry args={[0.24, 0.12, 3.8]} />
          <primitive object={assets.carbonMat} attach="material" />
        </mesh>

        {/* Overhead Gantry Branded Signboard */}
        <mesh position={[-2.2, 3.55, 2.25]}>
          <boxGeometry args={[4.4, 0.65, 0.08]} />
          <primitive object={assets.carbonMat} attach="material" />
        </mesh>
        <mesh position={[-2.2, 3.55, 2.30]}>
          <planeGeometry args={[4.2, 0.56]} />
          <meshStandardMaterial map={assets.signTex} roughness={0.35} metalness={0.15} />
        </mesh>
        <mesh position={[-2.2, 3.55, 2.20]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[4.2, 0.56]} />
          <meshStandardMaterial map={assets.signTex} roughness={0.35} metalness={0.15} />
        </mesh>

        {/* Suspended Pit Release LED Light Array */}
        <group position={[0, 2.74, 2.15]} name="PitReleaseLightArray">
          <mesh position={[0, 0.34, 0]}>
            <cylinderGeometry args={[0.03, 0.03, 0.68, 12]} />
            <primitive object={assets.titaniumMat} attach="material" />
          </mesh>
          <mesh castShadow>
            <boxGeometry args={[0.92, 0.24, 0.16]} />
            <primitive object={assets.carbonMat} attach="material" />
          </mesh>
          {/* 3 Red pods + 1 Amber pod + 1 Green launch pod (double-sided for driver & camera visibility) */}
          {[-0.32, -0.16, 0.0].map((xOff, i) => (
            <group key={i} position={[xOff, 0, 0]}>
              <mesh position={[0, 0, 0.085]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.056, 0.056, 0.02, 20]} />
                <meshStandardMaterial
                  ref={(el) => {
                    ledRedMatsRef.current[i] = el;
                  }}
                  color="#ff2424"
                  emissive="#ff2424"
                  emissiveIntensity={3.2}
                  toneMapped={false}
                />
              </mesh>
              <mesh position={[0, 0, -0.085]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.056, 0.056, 0.02, 20]} />
                <meshStandardMaterial
                  ref={(el) => {
                    ledRedMatsRef.current[i + 3] = el;
                  }}
                  color="#ff2424"
                  emissive="#ff2424"
                  emissiveIntensity={3.2}
                  toneMapped={false}
                />
              </mesh>
            </group>
          ))}
          <mesh position={[0.16, 0, 0.085]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.056, 0.056, 0.02, 20]} />
            <meshStandardMaterial
              ref={(el) => {
                ledAmberMatsRef.current[0] = el;
              }}
              color="#fbbf24"
              emissive="#fbbf24"
              emissiveIntensity={0.1}
              toneMapped={false}
            />
          </mesh>
          <mesh position={[0.16, 0, -0.085]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.056, 0.056, 0.02, 20]} />
            <meshStandardMaterial
              ref={(el) => {
                ledAmberMatsRef.current[1] = el;
              }}
              color="#fbbf24"
              emissive="#fbbf24"
              emissiveIntensity={0.1}
              toneMapped={false}
            />
          </mesh>
          <mesh position={[0.32, 0, 0.085]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.062, 0.062, 0.02, 20]} />
            <meshStandardMaterial
              ref={(el) => {
                ledGreenMatsRef.current[0] = el;
              }}
              color="#22c55e"
              emissive="#22c55e"
              emissiveIntensity={0.1}
              toneMapped={false}
            />
          </mesh>
          <mesh position={[0.32, 0, -0.085]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.062, 0.062, 0.02, 20]} />
            <meshStandardMaterial
              ref={(el) => {
                ledGreenMatsRef.current[1] = el;
              }}
              color="#22c55e"
              emissive="#22c55e"
              emissiveIntensity={0.1}
              toneMapped={false}
            />
          </mesh>
        </group>

        {/* 4 Coiled Pneumatic Wheel-Gun Air Hoses */}
        {assets.hoses.map((geo, i) => (
          <mesh
            key={i}
            ref={(el) => {
              hoseRefs.current[i] = el;
            }}
            geometry={geo}
            material={assets.hoseMat}
            castShadow
          />
        ))}
      </group>

      {/* Sculpted Carbon Front Quick-Lift Jack */}
      <group ref={frontJackGroupRef} position={[0, 0, 2.86]} name="FrontCarbonJack">
        {/* Castor axle & twin rollers */}
        <mesh position={[0, 0.038, 0.18]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.038, 0.038, 0.34, 16]} />
          <primitive object={assets.carbonMat} attach="material" />
        </mesh>
        <mesh position={[-0.18, 0.042, 0.18]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.042, 0.042, 0.045, 16]} />
          <meshStandardMaterial color="#111318" roughness={0.82} />
        </mesh>
        <mesh position={[0.18, 0.042, 0.18]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.042, 0.042, 0.045, 16]} />
          <meshStandardMaterial color="#111318" roughness={0.82} />
        </mesh>

        {/* Lifting nose cradle */}
        <group ref={frontJackCradleRef} position={[0, 0.04, 0.02]}>
          <mesh castShadow>
            <boxGeometry args={[0.26, 0.035, 0.22]} />
            <primitive object={assets.crimsonAnodizedMat} attach="material" />
          </mesh>
          <mesh position={[0, 0.03, -0.06]}>
            <boxGeometry args={[0.22, 0.04, 0.06]} />
            <primitive object={assets.titaniumMat} attach="material" />
          </mesh>
        </group>

        {/* Articulated long carbon lever & T-bar handle */}
        <group ref={frontJackHandleRef} position={[0, 0.06, 0.18]}>
          <mesh position={[0, 0.45, 0.34]} rotation={[0.62, 0, 0]} castShadow>
            <cylinderGeometry args={[0.018, 0.022, 1.15, 12]} />
            <primitive object={assets.carbonMat} attach="material" />
          </mesh>
          <mesh position={[0, 0.90, 0.68]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.018, 0.018, 0.44, 12]} />
            <primitive object={assets.crimsonAnodizedMat} attach="material" />
          </mesh>
        </group>
      </group>

      {/* Sculpted Carbon Rear Quick-Lift Jack */}
      <group ref={rearJackGroupRef} position={[0, 0, -3.16]} name="RearCarbonJack">
        <mesh position={[0, 0.04, -0.16]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.035, 0.035, 0.34, 16]} />
          <primitive object={assets.carbonMat} attach="material" />
        </mesh>
        <mesh position={[-0.18, 0.042, -0.16]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.042, 0.042, 0.045, 16]} />
          <meshStandardMaterial color="#111318" roughness={0.82} />
        </mesh>
        <mesh position={[0.18, 0.042, -0.16]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.042, 0.042, 0.045, 16]} />
          <meshStandardMaterial color="#111318" roughness={0.82} />
        </mesh>

        <group ref={rearJackCradleRef} position={[0, 0.05, 0]}>
          <mesh castShadow>
            <boxGeometry args={[0.24, 0.035, 0.22]} />
            <primitive object={assets.titaniumMat} attach="material" />
          </mesh>
          <mesh position={[0, 0.04, 0.08]}>
            <boxGeometry args={[0.16, 0.06, 0.05]} />
            <primitive object={assets.crimsonAnodizedMat} attach="material" />
          </mesh>
        </group>

        <group ref={rearJackHandleRef} position={[0, 0.06, -0.16]}>
          <mesh position={[0, 0.45, -0.34]} rotation={[-0.62, 0, 0]} castShadow>
            <cylinderGeometry args={[0.018, 0.022, 1.15, 12]} />
            <primitive object={assets.carbonMat} attach="material" />
          </mesh>
          <mesh position={[0, 0.90, -0.68]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.018, 0.018, 0.44, 12]} />
            <primitive object={assets.crimsonAnodizedMat} attach="material" />
          </mesh>
        </group>
      </group>

      {/* Post-processing Bloom for thermal brake glow & gantry LEDs */}
      <EffectComposer multisampling={isMobile ? 0 : 4}>
        <Bloom mipmapBlur luminanceThreshold={1.05} intensity={0.72} radius={0.60} />
      </EffectComposer>
    </group>
  );
}
