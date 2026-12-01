import { MutableRefObject, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useAnimations, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  COMPOUND_SPECS,
  CrewRole,
  PitTelemetryState,
  TireCompound,
  WheelCorner,
} from '../types/telemetry';
import {
  getCarbonFiberTextures,
  getNomexFabricTextures,
  getTireSidewallTexture,
} from '../shaders/pitShaders';

interface PitCrewProps {
  telemetryRef: MutableRefObject<PitTelemetryState>;
}

type StationKind =
  | 'front_jack'
  | 'rear_jack'
  | 'wheel_gunner'
  | 'tire_off'
  | 'tire_on'
  | 'front_wing'
  | 'lollipop'
  | 'stabilizer';

interface CrewStationSpec {
  id: string;
  kind: StationKind;
  roleGroup: CrewRole | 'stabilizer';
  corner?: WheelCorner;
  side?: 'L' | 'R';
  pos: [number, number, number];
  lookAt: [number, number, number];
}

const CREW_STATIONS: CrewStationSpec[] = [
  { id: 'front_jack', kind: 'front_jack', roleGroup: 'front_jack', pos: [0.0, 0, 3.72], lookAt: [0, 0, 2.0] },
  { id: 'rear_jack', kind: 'rear_jack', roleGroup: 'rear_jack', pos: [0.0, 0, -3.26], lookAt: [0, 0, -2.0] },

  { id: 'gunner_FL', kind: 'wheel_gunner', roleGroup: 'wheel_gunner', corner: 'FL', pos: [1.54, 0, 1.69], lookAt: [0.80, 0, 1.69] },
  { id: 'gunner_FR', kind: 'wheel_gunner', roleGroup: 'wheel_gunner', corner: 'FR', pos: [-1.54, 0, 1.69], lookAt: [-0.80, 0, 1.69] },
  { id: 'gunner_RL', kind: 'wheel_gunner', roleGroup: 'wheel_gunner', corner: 'RL', pos: [1.52, 0, -1.71], lookAt: [0.77, 0, -1.71] },
  { id: 'gunner_RR', kind: 'wheel_gunner', roleGroup: 'wheel_gunner', corner: 'RR', pos: [-1.52, 0, -1.71], lookAt: [-0.77, 0, -1.71] },

  { id: 'tire_off_FL', kind: 'tire_off', roleGroup: 'tire_swap', corner: 'FL', pos: [1.78, 0, 2.52], lookAt: [0.85, 0, 1.72] },
  { id: 'tire_off_FR', kind: 'tire_off', roleGroup: 'tire_swap', corner: 'FR', pos: [-1.78, 0, 2.52], lookAt: [-0.85, 0, 1.72] },
  { id: 'tire_off_RL', kind: 'tire_off', roleGroup: 'tire_swap', corner: 'RL', pos: [1.78, 0, -0.92], lookAt: [0.82, 0, -1.68] },
  { id: 'tire_off_RR', kind: 'tire_off', roleGroup: 'tire_swap', corner: 'RR', pos: [-1.78, 0, -0.92], lookAt: [-0.82, 0, -1.68] },

  { id: 'tire_on_FL', kind: 'tire_on', roleGroup: 'tire_swap', corner: 'FL', pos: [1.80, 0, 0.88], lookAt: [0.85, 0, 1.65] },
  { id: 'tire_on_FR', kind: 'tire_on', roleGroup: 'tire_swap', corner: 'FR', pos: [-1.80, 0, 0.88], lookAt: [-0.85, 0, 1.65] },
  { id: 'tire_on_RL', kind: 'tire_on', roleGroup: 'tire_swap', corner: 'RL', pos: [1.80, 0, -2.52], lookAt: [0.82, 0, -1.75] },
  { id: 'tire_on_RR', kind: 'tire_on', roleGroup: 'tire_swap', corner: 'RR', pos: [-1.80, 0, -2.52], lookAt: [-0.82, 0, -1.75] },

  { id: 'front_wing_L', kind: 'front_wing', roleGroup: 'front_wing', side: 'L', pos: [1.36, 0, 2.52], lookAt: [0.55, 0, 2.48] },
  { id: 'front_wing_R', kind: 'front_wing', roleGroup: 'front_wing', side: 'R', pos: [-1.36, 0, 2.52], lookAt: [-0.55, 0, 2.48] },

  { id: 'lollipop', kind: 'lollipop', roleGroup: 'lollipop', pos: [2.05, 0, 3.35], lookAt: [0.10, 0, 1.25] },
  { id: 'stabilizer_R', kind: 'stabilizer', roleGroup: 'stabilizer', pos: [-1.34, 0, 0.18], lookAt: [0.0, 0, 0.18] },
];

interface SharedCrewMaterials {
  suitPrimary: THREE.MeshPhysicalMaterial;
  suitSecondary: THREE.MeshPhysicalMaterial;
  suitAccent: THREE.MeshPhysicalMaterial;
  carbonHardware: THREE.MeshPhysicalMaterial;
  helmetShell: THREE.MeshPhysicalMaterial;
  helmetVisor: THREE.MeshPhysicalMaterial;
  gloves: THREE.MeshPhysicalMaterial;
  boots: THREE.MeshStandardMaterial;
  bootSole: THREE.MeshStandardMaterial;
  skin: THREE.MeshStandardMaterial;
  balaclava: THREE.MeshPhysicalMaterial;
  eyeSclera: THREE.MeshStandardMaterial;
  eyeIris: THREE.MeshStandardMaterial;
  hair: THREE.MeshStandardMaterial;
}

function createTeamSuitTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Deep motorsport navy Nomex base
  ctx.fillStyle = '#13203d';
  ctx.fillRect(0, 0, size, size);

  // Subtle diagonal twill threads
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
  ctx.lineWidth = 1;
  for (let i = -size; i < size * 2; i += 6) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
  }

  // Crimson shoulder yoke & racing stripes
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(0, 24, size, 38);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 62, size, 5);

  // Side crimson panels at u = 0.0, 0.5, 1.0
  for (const cx of [0, size * 0.5, size]) {
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(cx - 12, 68, 24, size - 68);
  }

  // Front zipper storm flap (u = 0.25)
  ctx.fillStyle = '#0a1122';
  ctx.fillRect(size * 0.25 - 4, 0, 8, size);

  // Back constructor bar (u = 0.75)
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(size * 0.75 - 56, 130, 112, 10);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 20px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('APEX GP', size * 0.75, 174);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createSharedCrewMaterials(): SharedCrewMaterials {
  const nomex = getNomexFabricTextures();
  const carbon = getCarbonFiberTextures();
  const suitAlbedo = createTeamSuitTexture();

  return {
    suitPrimary: new THREE.MeshPhysicalMaterial({
      name: 'CrewNomexPrimary',
      map: suitAlbedo,
      color: new THREE.Color('#ffffff'),
      normalMap: nomex.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: nomex.roughnessMap,
      roughness: 0.86,
      metalness: 0.02,
      sheen: 0.34,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color('#3b82f6'),
    }),
    suitSecondary: new THREE.MeshPhysicalMaterial({
      name: 'CrewNomexSecondary',
      color: new THREE.Color('#0e172e'),
      normalMap: nomex.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: nomex.roughnessMap,
      roughness: 0.88,
      metalness: 0.02,
      sheen: 0.28,
      sheenRoughness: 0.68,
      sheenColor: new THREE.Color('#2563eb'),
    }),
    suitAccent: new THREE.MeshPhysicalMaterial({
      name: 'CrewNomexAccent',
      color: new THREE.Color('#b91c1c'),
      normalMap: nomex.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.74,
      metalness: 0.04,
      sheen: 0.32,
      sheenRoughness: 0.58,
      sheenColor: new THREE.Color('#f87171'),
    }),
    carbonHardware: new THREE.MeshPhysicalMaterial({
      name: 'CrewCarbonHardware',
      color: new THREE.Color('#1a1f27'),
      map: carbon.map,
      normalMap: carbon.normalMap,
      roughnessMap: carbon.roughnessMap,
      roughness: 0.42,
      metalness: 0.25,
      clearcoat: 0.35,
      clearcoatRoughness: 0.22,
    }),
    helmetShell: new THREE.MeshPhysicalMaterial({
      name: 'CrewHelmetClearcoat',
      color: new THREE.Color('#122042'),
      roughness: 0.16,
      metalness: 0.26,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.45,
    }),
    helmetVisor: new THREE.MeshPhysicalMaterial({
      name: 'CrewIridescentVisor',
      color: new THREE.Color('#1e293b'),
      roughness: 0.06,
      metalness: 0.68,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      iridescence: 1.0,
      iridescenceIOR: 1.45,
      iridescenceThicknessRange: [260, 560],
      transparent: true,
      opacity: 0.90,
      envMapIntensity: 1.75,
    }),
    gloves: new THREE.MeshPhysicalMaterial({
      name: 'CrewKevlarGloves',
      color: new THREE.Color('#b91c1c'),
      normalMap: nomex.normalMap,
      roughness: 0.80,
      sheen: 0.32,
      sheenColor: new THREE.Color('#f87171'),
    }),
    boots: new THREE.MeshStandardMaterial({
      name: 'CrewBoots',
      color: new THREE.Color('#111318'),
      roughness: 0.56,
      metalness: 0.10,
    }),
    bootSole: new THREE.MeshStandardMaterial({
      name: 'CrewBootSole',
      color: new THREE.Color('#08090c'),
      roughness: 0.92,
      metalness: 0.02,
    }),
    skin: new THREE.MeshStandardMaterial({
      name: 'CrewSkin',
      color: new THREE.Color('#d8a88b'),
      roughness: 0.62,
      metalness: 0.0,
    }),
    balaclava: new THREE.MeshPhysicalMaterial({
      name: 'CrewBalaclava',
      color: new THREE.Color('#171a21'),
      normalMap: nomex.normalMap,
      roughness: 0.92,
      sheen: 0.72,
      sheenColor: new THREE.Color('#334155'),
    }),
    eyeSclera: new THREE.MeshStandardMaterial({ color: '#f3f4f6', roughness: 0.25 }),
    eyeIris: new THREE.MeshStandardMaterial({ color: '#2b1d14', roughness: 0.12 }),
    hair: new THREE.MeshStandardMaterial({ color: '#1e1612', roughness: 0.82 }),
  };
}

// Pre-allocated scratch math objects (zero allocations in 120 Hz / render loops)
const AX_Y = new THREE.Vector3(0, 1, 0);
const AX_Z = new THREE.Vector3(0, 0, 1);
const _matInv = new THREE.Matrix4();
const _qA = new THREE.Quaternion();
const _qB = new THREE.Quaternion();
const _qC = new THREE.Quaternion();
const _qDelta = new THREE.Quaternion();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vS = new THREE.Vector3();
const _vJ0 = new THREE.Vector3();
const _vE0 = new THREE.Vector3();
const _vJ = new THREE.Vector3();

// Pre-allocated posture targets per frame
const _footL = new THREE.Vector3();
const _footR = new THREE.Vector3();
const _kneeHintL = new THREE.Vector3();
const _kneeHintR = new THREE.Vector3();
const _handL = new THREE.Vector3();
const _handR = new THREE.Vector3();
const _elbowHintL = new THREE.Vector3();
const _elbowHintR = new THREE.Vector3();

interface BoneRest {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  worldInMemberQ: THREE.Quaternion;
}

function rotateBoneMemberAxis(
  memberGroup: THREE.Group,
  bone: THREE.Bone | undefined,
  axisMember: THREE.Vector3,
  angleRad: number
): void {
  if (!bone || !bone.parent || Math.abs(angleRad) < 1e-5) return;
  memberGroup.updateMatrixWorld(true);
  bone.parent.getWorldQuaternion(_qA);
  memberGroup.getWorldQuaternion(_qB).invert();
  _qA.premultiply(_qB).invert();
  bone.getWorldQuaternion(_qC);
  _qC.premultiply(_qB);
  _qDelta.setFromAxisAngle(axisMember, angleRad);
  _qC.premultiply(_qDelta);
  bone.quaternion.copy(_qA.multiply(_qC));
  bone.updateMatrixWorld(true);
}

function aimBoneToMemberVec(
  memberGroup: THREE.Group,
  bone: THREE.Bone,
  childBone: THREE.Bone,
  targetDirMember: THREE.Vector3
): void {
  if (!bone.parent || targetDirMember.lengthSq() < 1e-7) return;
  memberGroup.updateMatrixWorld(true);
  _matInv.copy(memberGroup.matrixWorld).invert();
  bone.getWorldPosition(_vA).applyMatrix4(_matInv);
  childBone.getWorldPosition(_vB).applyMatrix4(_matInv);
  _vB.sub(_vA);
  if (_vB.lengthSq() < 1e-7) return;
  _vB.normalize();
  _vC.copy(targetDirMember).normalize();
  _qDelta.setFromUnitVectors(_vB, _vC);

  memberGroup.getWorldQuaternion(_qB).invert();
  bone.parent.getWorldQuaternion(_qA).premultiply(_qB).invert();
  bone.getWorldQuaternion(_qC).premultiply(_qB);
  _qC.premultiply(_qDelta);
  bone.quaternion.copy(_qA.multiply(_qC));
  bone.updateMatrixWorld(true);
}

function solveSkinnedLimbIK(
  memberGroup: THREE.Group,
  upperBone: THREE.Bone | undefined,
  lowerBone: THREE.Bone | undefined,
  endBone: THREE.Bone | undefined,
  endTarget: THREE.Vector3,
  bendHint: THREE.Vector3
): void {
  if (!upperBone || !lowerBone || !endBone) return;
  memberGroup.updateMatrixWorld(true);
  _matInv.copy(memberGroup.matrixWorld).invert();
  upperBone.getWorldPosition(_vS).applyMatrix4(_matInv);
  lowerBone.getWorldPosition(_vJ0).applyMatrix4(_matInv);
  endBone.getWorldPosition(_vE0).applyMatrix4(_matInv);

  const l1 = _vS.distanceTo(_vJ0);
  const l2 = _vJ0.distanceTo(_vE0);
  if (l1 < 0.04 || l2 < 0.04) return;

  _vA.subVectors(endTarget, _vS);
  const d = THREE.MathUtils.clamp(_vA.length(), Math.abs(l1 - l2) * 1.03, (l1 + l2) * 0.992);
  const uD = _vA.normalize();
  const cosA = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

  _vB.copy(bendHint).addScaledVector(uD, -bendHint.dot(uD));
  if (_vB.lengthSq() < 1e-6) _vB.set(1, 0, 0).addScaledVector(uD, -uD.x);
  _vB.normalize();

  _vJ.copy(_vS).addScaledVector(uD, l1 * cosA).addScaledVector(_vB, l1 * sinA);

  aimBoneToMemberVec(memberGroup, upperBone, lowerBone, _vC.subVectors(_vJ, _vS));
  aimBoneToMemberVec(memberGroup, lowerBone, endBone, _vC.subVectors(endTarget, _vJ));
}

function orientFootFlat(
  memberGroup: THREE.Group,
  footBone: THREE.Bone | undefined,
  footRestQ: THREE.Quaternion | undefined,
  yawRad: number
): void {
  if (!footBone || !footBone.parent || !footRestQ) return;
  memberGroup.updateMatrixWorld(true);
  memberGroup.getWorldQuaternion(_qB).invert();
  footBone.parent.getWorldQuaternion(_qA).premultiply(_qB).invert();
  _qDelta.setFromAxisAngle(AX_Y, yawRad);
  _qC.copy(footRestQ).premultiply(_qDelta);
  footBone.quaternion.copy(_qA.multiply(_qC));
  footBone.updateMatrixWorld(true);
}

interface CrewMemberProps {
  station: CrewStationSpec;
  baseScene: THREE.Group;
  animations: THREE.AnimationClip[];
  sharedMats: SharedCrewMaterials;
  telemetryRef: MutableRefObject<PitTelemetryState>;
}

function CrewMemberInstance({
  station,
  baseScene,
  animations,
  sharedMats,
  telemetryRef,
}: CrewMemberProps) {
  const memberRef = useRef<THREE.Group>(null);
  const propRef = useRef<THREE.Group>(null);
  const gunConfirmMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const tireMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const highlightMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const paddleLightRef = useRef<THREE.MeshStandardMaterial>(null);
  const lastCompoundRef = useRef<TireCompound>('SOFT');

  const tireStripeMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color:
          station.kind === 'tire_on'
            ? COMPOUND_SPECS[telemetryRef.current.selectedCompound].stripeColor
            : COMPOUND_SPECS.HARD.stripeColor,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    [station.kind, telemetryRef]
  );

  const yaw = useMemo(() => {
    const dx = station.lookAt[0] - station.pos[0];
    const dz = station.lookAt[2] - station.pos[2];
    return Math.atan2(-dz, dx);
  }, [station]);

  const cloned = useMemo(() => {
    const root = cloneSkeleton(baseScene) as THREE.Group;
    root.name = `CrewHuman_${station.id}`;

    const bones: Record<string, THREE.Bone> = {};
    root.traverse((obj) => {
      if ((obj as THREE.Bone).isBone) {
        bones[obj.name] = obj as THREE.Bone;
      }
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.castShadow = true;
        m.receiveShadow = true;
        m.frustumCulled = false;

        const matName = (m.material as THREE.Material | undefined)?.name || '';
        if (matName.startsWith('Suit_Torso')) m.material = sharedMats.suitPrimary;
        else if (matName.startsWith('Suit_Legs')) m.material = sharedMats.suitSecondary;
        else if (matName.startsWith('Suit_Sleeves')) m.material = sharedMats.suitPrimary;
        else if (matName.startsWith('Suit_Accent')) m.material = sharedMats.suitAccent;
        else if (matName.startsWith('Suit_Belt') || matName.startsWith('Helmet_Trim'))
          m.material = sharedMats.carbonHardware;
        else if (matName.startsWith('Helmet_Shell')) m.material = sharedMats.helmetShell;
        else if (matName.startsWith('Helmet_Visor')) m.material = sharedMats.helmetVisor;
        else if (matName.startsWith('Gloves')) m.material = sharedMats.gloves;
        else if (matName.startsWith('Boots')) m.material = sharedMats.boots;
        else if (matName.startsWith('Boot_Sole')) m.material = sharedMats.bootSole;
        else if (matName.startsWith('Skin')) m.material = sharedMats.skin;
        else if (matName.startsWith('Balaclava')) m.material = sharedMats.balaclava;
        else if (matName.startsWith('Eye_Sclera')) m.material = sharedMats.eyeSclera;
        else if (matName.startsWith('Eye_Iris')) m.material = sharedMats.eyeIris;
        else if (matName.startsWith('Hair_Brow')) m.material = sharedMats.hair;
      }
    });

    return { root, bones };
  }, [baseScene, sharedMats, station.id]);

  // Wire useAnimations for embedded clip blending if present
  const { actions } = useAnimations(animations, memberRef);

  const restPoseRef = useRef<Record<string, BoneRest> | null>(null);

  useEffect(() => {
    const grp = memberRef.current;
    if (!grp) return;

    if (!restPoseRef.current) {
      grp.updateMatrixWorld(true);
      const memberWorldQInv = grp.getWorldQuaternion(new THREE.Quaternion()).invert();
      const rest: Record<string, BoneRest> = {};
      for (const [name, bone] of Object.entries(cloned.bones)) {
        rest[name] = {
          pos: bone.position.clone(),
          quat: bone.quaternion.clone(),
          worldInMemberQ: bone.getWorldQuaternion(new THREE.Quaternion()).premultiply(memberWorldQInv),
        };
      }
      restPoseRef.current = rest;

      // Ground character boots cleanly to y = 0.000 (idempotent across StrictMode double-mount)
      const box = new THREE.Box3().setFromObject(cloned.root);
      if (Number.isFinite(box.min.y)) {
        cloned.root.position.y -= box.min.y;
      }
    }

    // Blend any embedded GLB animation matching the crew role
    if (animations.length > 0 && actions) {
      const clipName = Object.keys(actions).find((k) => k.toLowerCase().includes(station.kind)) || Object.keys(actions)[0];
      const act = clipName ? actions[clipName] : null;
      act?.reset().fadeIn(0.25).play();
    }
  }, [actions, animations, cloned, station.kind]);

  useFrame((state) => {
    const grp = memberRef.current;
    const rest = restPoseRef.current;
    if (!grp || !rest) return;

    const t = telemetryRef.current;
    const b = cloned.bones;
    const elapsed = state.clock.elapsedTime;

    // Update active role floor ring visibility
    if (highlightMatRef.current) {
      const isActiveStation =
        station.roleGroup === t.activeRole &&
        (station.corner === undefined || station.corner === 'FL');
      highlightMatRef.current.opacity = isActiveStation
        ? 0.55 + 0.25 * Math.sin(elapsed * 5.0)
        : 0.0;
    }

    // If GLB contains embedded animation clips, let mixer drive bones; otherwise run 20-bone analytical IK
    if (animations.length > 0) return;

    // Restore rest pose before solving role posture
    for (const key of Object.keys(rest)) {
      const bone = b[key];
      const r = rest[key];
      if (bone && r) {
        bone.position.copy(r.pos);
        bone.quaternion.copy(r.quat);
      }
    }

    let pelvisDrop = -0.10;
    let pelvisFwd = 0.0;
    let spineBend = -0.22;
    let headPitch = 0.16;
    let headYaw = 0.0;

    _footL.set(-0.04, 0.088, -0.135);
    _footR.set(0.04, 0.088, 0.135);
    _kneeHintL.set(1.0, 0.22, -0.34);
    _kneeHintR.set(1.0, 0.22, 0.34);
    _elbowHintL.set(-0.35, -0.25, -1.0);
    _elbowHintR.set(-0.35, -0.25, 1.0);

    const idleBreath = Math.sin(elapsed * 2.2 + station.pos[2]) * 0.012;
    const inService = t.phase === 'SERVICING';

    if (station.kind === 'wheel_gunner') {
      const cornerState = t.corners[station.corner!];
      const lean =
        inService && !cornerState.gunConfirm
          ? cornerState.nutState === 'LOOSENING' || cornerState.nutState === 'TIGHTENING'
            ? 0.12
            : 0.06
          : 0.0;
      const recoil =
        cornerState.nutState === 'LOOSENING' || cornerState.nutState === 'TIGHTENING'
          ? Math.sin(elapsed * 42) * 0.015
          : 0;

      pelvisDrop = -0.40;
      pelvisFwd = -0.05 + lean;
      spineBend = -0.78 - lean * 0.6;
      headPitch = 0.58;

      _footL.set(-0.15, 0.088, -0.195);
      _footR.set(0.08, 0.088, 0.195);

      const gx = 0.48 + lean * 0.7 + recoil;
      const gy = 0.42 + idleBreath;
      _handL.set(gx - 0.02, gy + 0.07, -0.04);
      _handR.set(gx - 0.05, gy - 0.08, 0.03);

      if (propRef.current) {
        propRef.current.position.set(gx, gy, 0);
        propRef.current.rotation.set(0, Math.PI / 2, 0);
      }
      if (gunConfirmMatRef.current) {
        gunConfirmMatRef.current.color.set(cornerState.gunConfirm ? '#22c55e' : '#ef4444');
        gunConfirmMatRef.current.emissive.set(cornerState.gunConfirm ? '#22c55e' : '#ef4444');
        gunConfirmMatRef.current.emissiveIntensity = cornerState.gunConfirm ? 3.2 : 1.4;
      }
    } else if (station.kind === 'tire_off') {
      const cs = t.corners[station.corner!];
      const pull = cs.oldWheelPull;
      pelvisDrop = -0.25;
      pelvisFwd = -0.04 + (inService && !cs.wheelRemoved ? 0.08 : -0.10 * pull);
      spineBend = -0.54;
      headPitch = 0.42;
      _footL.set(-0.16, 0.088, -0.16);
      _footR.set(0.15, 0.088, 0.16);

      const tx = 0.44 - pull * 0.14;
      const ty = 0.50 + pull * 0.08;
      _handL.set(tx - 0.04, ty + 0.03, -0.21);
      _handR.set(tx - 0.04, ty + 0.03, 0.21);

      if (propRef.current) {
        propRef.current.visible = cs.oldWheelPull > 0.28;
        propRef.current.position.set(tx + 0.06, ty, 0);
      }
    } else if (station.kind === 'tire_on') {
      const cs = t.corners[station.corner!];
      const slide = cs.newWheelSlide;
      pelvisDrop = -0.24;
      pelvisFwd = -0.04 + slide * 0.14;
      spineBend = -0.52;
      headPitch = 0.40;
      _footL.set(-0.16, 0.088, -0.16);
      _footR.set(0.15, 0.088, 0.16);

      const tx = 0.42 + slide * 0.16;
      const ty = 0.54 - slide * 0.08;
      _handL.set(tx - 0.04, ty + 0.03, -0.21);
      _handR.set(tx - 0.04, ty + 0.03, 0.21);

      if (propRef.current) {
        propRef.current.visible = !cs.wheelFitted && slide < 0.72;
        propRef.current.position.set(tx + 0.06, ty, 0);
      }
      if (tireMatRef.current && lastCompoundRef.current !== t.selectedCompound) {
        lastCompoundRef.current = t.selectedCompound;
        tireMatRef.current.map = getTireSidewallTexture(t.selectedCompound);
        tireMatRef.current.needsUpdate = true;
        tireStripeMat.color.set(COMPOUND_SPECS[t.selectedCompound].stripeColor);
      }
    } else if (station.kind === 'front_jack') {
      const swing = t.frontJackSwing;
      const pump = t.frontJackPct;
      pelvisDrop = -0.12 - pump * 0.10;
      pelvisFwd = -swing * 0.25;
      spineBend = -0.34 - pump * 0.16;
      headPitch = 0.26;
      headYaw = swing * 0.35;
      _footL.set(-0.10, 0.088, -0.15 - swing * 0.10);
      _footR.set(0.10, 0.088, 0.15 + swing * 0.10);
      _handL.set(0.38, 1.02 - pump * 0.24, -0.16);
      _handR.set(0.38, 1.02 - pump * 0.24, 0.16);
    } else if (station.kind === 'rear_jack') {
      const retract = t.rearJackRetract;
      const pump = t.rearJackPct;
      pelvisDrop = -0.14 - pump * 0.08;
      pelvisFwd = -retract * 0.18;
      spineBend = -0.36 - pump * 0.14;
      headPitch = 0.28;
      _footL.set(-0.10, 0.088, -0.15);
      _footR.set(0.10, 0.088, 0.15);
      _handL.set(0.38 - retract * 0.08, 1.00 - pump * 0.20, -0.16);
      _handR.set(0.38 - retract * 0.08, 1.00 - pump * 0.20, 0.16);
    } else if (station.kind === 'front_wing') {
      const dial = inService ? Math.sin(elapsed * 14) * 0.04 : 0;
      pelvisDrop = -0.42;
      pelvisFwd = -0.05;
      spineBend = -0.76;
      headPitch = 0.56;
      _footL.set(-0.12, 0.088, -0.18);
      _footR.set(0.08, 0.088, 0.18);
      _handL.set(0.42, 0.44 + dial, -0.11);
      _handR.set(0.45, 0.42 - dial, 0.10);
    } else if (station.kind === 'lollipop') {
      const raised = t.lollipopRaised;
      pelvisDrop = -0.06;
      spineBend = -0.14;
      headPitch = 0.10;
      _footL.set(-0.05, 0.088, -0.14);
      _footR.set(0.05, 0.088, 0.14);
      _handL.set(0.34, 1.12 + raised * 0.42, -0.16);
      _handR.set(0.32, 0.94 + idleBreath, 0.16);
      if (propRef.current) {
        propRef.current.position.set(0.35, 1.12 + raised * 0.42, -0.16);
        propRef.current.rotation.set(0, 0, raised * 0.35);
      }
      if (paddleLightRef.current) {
        const color =
          t.gantryLightState === 'GREEN'
            ? '#22c55e'
            : t.gantryLightState === 'AMBER'
              ? '#f59e0b'
              : '#ef4444';
        paddleLightRef.current.color.set(color);
        paddleLightRef.current.emissive.set(color);
        paddleLightRef.current.emissiveIntensity = t.gantryLightState === 'GREEN' ? 2.4 : 1.4;
      }
    } else {
      // Stabilizer bracing sidepod/halo
      pelvisDrop = -0.16;
      spineBend = -0.35;
      headPitch = 0.25;
      _handL.set(0.45, 0.78 + idleBreath, -0.16);
      _handR.set(0.45, 0.78 + idleBreath, 0.16);
    }

    if (b.Pelvis) {
      b.Pelvis.position.y += pelvisDrop + idleBreath;
      b.Pelvis.position.x += pelvisFwd;
      rotateBoneMemberAxis(grp, b.Pelvis, AX_Z, spineBend * 0.18);
      rotateBoneMemberAxis(grp, b.SpineLower, AX_Z, spineBend * 0.32);
      rotateBoneMemberAxis(grp, b.SpineUpper, AX_Z, spineBend * 0.32);
      rotateBoneMemberAxis(grp, b.Chest, AX_Z, spineBend * 0.18);
    }
    if (headPitch) {
      rotateBoneMemberAxis(grp, b.Neck, AX_Z, headPitch * 0.42);
      rotateBoneMemberAxis(grp, b.Head, AX_Z, headPitch * 0.58);
    }
    if (headYaw) {
      rotateBoneMemberAxis(grp, b.Head, AX_Y, headYaw);
    }

    solveSkinnedLimbIK(grp, b.Thigh_L, b.Shin_L, b.Foot_L, _footL, _kneeHintL);
    solveSkinnedLimbIK(grp, b.Thigh_R, b.Shin_R, b.Foot_R, _footR, _kneeHintR);
    orientFootFlat(grp, b.Foot_L, rest.Foot_L?.worldInMemberQ, -0.12);
    orientFootFlat(grp, b.Foot_R, rest.Foot_R?.worldInMemberQ, 0.12);

    solveSkinnedLimbIK(grp, b.UpperArm_L, b.Forearm_L, b.Hand_L, _handL, _elbowHintL);
    solveSkinnedLimbIK(grp, b.UpperArm_R, b.Forearm_R, b.Hand_R, _handR, _elbowHintR);
  });

  return (
    <group ref={memberRef} position={station.pos} rotation={[0, yaw, 0]} name={`Station_${station.id}`}>
      <primitive object={cloned.root} />

      {/* Active player station floor indicator ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
        <ringGeometry args={[0.36, 0.44, 36]} />
        <meshBasicMaterial
          ref={highlightMatRef}
          color="#38bdf8"
          transparent
          opacity={0}
          toneMapped={false}
        />
      </mesh>

      {/* Station-specific ergonomic tools */}
      {station.kind === 'wheel_gunner' && (
        <group ref={propRef} position={[0.48, 0.42, 0]} rotation={[0, Math.PI / 2, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.042, 0.048, 0.24, 14]} />
            <primitive object={sharedMats.carbonHardware} attach="material" />
          </mesh>
          <mesh position={[0, -0.09, -0.03]} rotation={[0.25, 0, 0]} castShadow>
            <boxGeometry args={[0.042, 0.14, 0.052]} />
            <primitive object={sharedMats.suitAccent} attach="material" />
          </mesh>
          <mesh position={[0, 0.02, 0.14]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.032, 0.038, 0.09, 14]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.2} />
          </mesh>
          <mesh position={[0, 0.045, -0.10]}>
            <sphereGeometry args={[0.022, 12, 12]} />
            <meshStandardMaterial
              ref={gunConfirmMatRef}
              color="#ef4444"
              emissive="#ef4444"
              emissiveIntensity={1.6}
              toneMapped={false}
            />
          </mesh>
        </group>
      )}

      {(station.kind === 'tire_on' || station.kind === 'tire_off') && (
        <group
          ref={propRef}
          position={[0.48, 0.52, 0]}
          visible={station.kind === 'tire_on'}
        >
          <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.345, 0.345, 0.31, 28]} />
            <meshStandardMaterial
              ref={station.kind === 'tire_on' ? tireMatRef : undefined}
              map={getTireSidewallTexture(
                station.kind === 'tire_on' ? telemetryRef.current.selectedCompound : 'HARD'
              )}
              color="#14161a"
              roughness={0.72}
              metalness={0.08}
            />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.21, 0.21, 0.318, 22]} />
            <meshStandardMaterial color="#1e242e" roughness={0.32} metalness={0.72} />
          </mesh>
          <mesh rotation={[0, Math.PI / 2, 0]} position={[0.158, 0, 0]}>
            <ringGeometry args={[0.225, 0.255, 32]} />
            <primitive object={tireStripeMat} attach="material" />
          </mesh>
          <mesh rotation={[0, Math.PI / 2, 0]} position={[-0.158, 0, 0]}>
            <ringGeometry args={[0.225, 0.255, 32]} />
            <primitive object={tireStripeMat} attach="material" />
          </mesh>
        </group>
      )}

      {station.kind === 'lollipop' && (
        <group ref={propRef} position={[0.35, 1.12, -0.16]}>
          {/* Carbon release handset pole & framed FIA release housing */}
          <mesh position={[0.20, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.014, 0.014, 0.42, 10]} />
            <primitive object={sharedMats.carbonHardware} attach="material" />
          </mesh>
          <mesh position={[0.42, 0, 0]} castShadow>
            <boxGeometry args={[0.032, 0.15, 0.22]} />
            <primitive object={sharedMats.carbonHardware} attach="material" />
          </mesh>
          <mesh position={[0.42, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.048, 0.048, 0.038, 20]} />
            <meshStandardMaterial
              ref={paddleLightRef}
              color="#ef4444"
              emissive="#ef4444"
              emissiveIntensity={1.4}
              toneMapped={false}
            />
          </mesh>
        </group>
      )}
    </group>
  );
}

const PIT_CREW_URL = `${import.meta.env.BASE_URL}models/pit_crew.glb`;

export function PitCrew({ telemetryRef }: PitCrewProps) {
  const { scene, animations } = useGLTF(PIT_CREW_URL);
  const sharedMats = useMemo(() => createSharedCrewMaterials(), []);

  return (
    <group name="PitCrewGroup">
      {CREW_STATIONS.map((station) => (
        <CrewMemberInstance
          key={station.id}
          station={station}
          baseScene={scene as THREE.Group}
          animations={animations}
          sharedMats={sharedMats}
          telemetryRef={telemetryRef}
        />
      ))}
    </group>
  );
}

useGLTF.preload(PIT_CREW_URL);
