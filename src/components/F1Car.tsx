import { MutableRefObject, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { COMPOUND_SPECS, PitTelemetryState, WheelCorner } from '../types/telemetry';
import {
  ThermalBrakeShaderHandle,
  applyThermalBrakeShader,
  getCarbonFiberTextures,
} from '../shaders/pitShaders';

interface F1CarProps {
  telemetryRef: MutableRefObject<PitTelemetryState>;
}

interface WheelRigEntry {
  corner: WheelCorner;
  pivot: THREE.Group;
  basePos: THREE.Vector3;
  sideSign: number;
  stripeMaterial: THREE.MeshBasicMaterial;
  radius: number;
}

const WHEEL_NAME_RE = /(wheel|tire|tyre|rim)/i;
const BRAKE_NAME_RE = /(disc|brake|rotor)/i;

function classifyCorner(pos: THREE.Vector3): WheelCorner {
  const isFront = pos.z >= 0;
  const isLeft = pos.x >= 0;
  if (isFront && isLeft) return 'FL';
  if (isFront && !isLeft) return 'FR';
  if (!isFront && isLeft) return 'RL';
  return 'RR';
}

function hasAncestorInSet(obj: THREE.Object3D, set: Set<THREE.Object3D>): boolean {
  let cur = obj.parent;
  while (cur) {
    if (set.has(cur)) return true;
    cur = cur.parent;
  }
  return false;
}

function createCompoundStripeRing(
  radius: number,
  xOffset: number,
  colorHex: string
): { mesh: THREE.Mesh; material: THREE.MeshBasicMaterial } {
  const geo = new THREE.RingGeometry(radius * 0.67, radius * 0.72, 48);
  geo.rotateY(Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(colorHex),
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(xOffset, 0, 0);
  mesh.name = 'CompoundSidewallRing';
  return { mesh, material: mat };
}

const F1_CAR_URL = `${import.meta.env.BASE_URL}models/f1_car.glb`;

export function F1Car({ telemetryRef }: F1CarProps) {
  const { scene } = useGLTF(F1_CAR_URL);
  const carRootRef = useRef<THREE.Group>(null);
  const chassisPitchRef = useRef<THREE.Group>(null);

  const rig = useMemo(() => {
    const model = scene.clone(true);
    model.updateMatrixWorld(true);

    const carbonTex = getCarbonFiberTextures();
    const brakeHandles: Record<WheelCorner, ThermalBrakeShaderHandle[]> = {
      FL: [],
      FR: [],
      RL: [],
      RR: [],
    };
    const rainLightMats: THREE.MeshStandardMaterial[] = [];
    let frontWingFlapPivot: THREE.Group | null = null;

    // 1. Traverse & log complete node tree summary + upgrade materials
    const treeLines: string[] = [];
    const candidateWheelNodes: THREE.Object3D[] = [];
    const candidateWheelSet = new Set<THREE.Object3D>();
    const brakeDiscMeshes: THREE.Mesh[] = [];
    const boxTmp = new THREE.Box3();
    const sizeTmp = new THREE.Vector3();
    const centerTmp = new THREE.Vector3();

    const walkLog = (node: THREE.Object3D, depth: number) => {
      const indent = '  '.repeat(Math.min(depth, 4));
      const meshTag = (node as THREE.Mesh).isMesh
        ? ` [Mesh mat=${((node as THREE.Mesh).material as THREE.Material)?.name || 'none'}]`
        : '';
      if (depth <= 3 || WHEEL_NAME_RE.test(node.name) || BRAKE_NAME_RE.test(node.name)) {
        treeLines.push(`${indent}- ${node.name || '<unnamed>'}${meshTag}`);
      }
      for (const child of node.children) {
        walkLog(child, depth + 1);
      }
    };
    walkLog(model, 0);

    model.traverse((obj) => {
      const name = obj.name || '';
      if (WHEEL_NAME_RE.test(name) && !hasAncestorInSet(obj, candidateWheelSet)) {
        boxTmp.setFromObject(obj);
        if (!boxTmp.isEmpty()) {
          boxTmp.getSize(sizeTmp);
          const maxDim = Math.max(sizeTmp.x, sizeTmp.y, sizeTmp.z);
          const minDim = Math.min(sizeTmp.x, sizeTmp.y, sizeTmp.z);
          // Filter full tire/wheel assemblies (~0.71m diameter x 0.32-0.40m width)
          if (maxDim >= 0.48 && maxDim <= 1.15 && minDim >= 0.18) {
            candidateWheelNodes.push(obj);
            candidateWheelSet.add(obj);
          }
        }
      }

      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;

        const mat = mesh.material as THREE.MeshStandardMaterial | undefined;
        const matName = mat?.name || '';
        const parentName = mesh.parent?.name || '';
        const grandParentName = mesh.parent?.parent?.name || '';

        const isBrakeDisc =
          BRAKE_NAME_RE.test(matName) ||
          BRAKE_NAME_RE.test(name) ||
          BRAKE_NAME_RE.test(parentName) ||
          BRAKE_NAME_RE.test(grandParentName);

        if (isBrakeDisc && matName.toLowerCase().includes('disc')) {
          brakeDiscMeshes.push(mesh);
          return;
        }

        if (mat && (matName.includes('chasis') || matName.includes('chassis') || matName.includes('paint'))) {
          mesh.material = new THREE.MeshPhysicalMaterial({
            name: `${matName}_clearcoat`,
            color: mat.color ? mat.color.clone() : new THREE.Color('#d8dce2'),
            map: mat.map ?? null,
            normalMap: mat.normalMap ?? null,
            roughnessMap: mat.roughnessMap ?? null,
            metalnessMap: mat.metalnessMap ?? null,
            roughness: mat.roughness ?? 0.24,
            metalness: mat.metalness ?? 0.25,
            clearcoat: 1.0,
            clearcoatRoughness: 0.08,
            envMapIntensity: 1.25,
          });
        } else if (mat && matName.toLowerCase().includes('carbon')) {
          mesh.material = new THREE.MeshPhysicalMaterial({
            name: `${matName}_twill_carbon`,
            color: mat.color ? mat.color.clone() : new THREE.Color('#1c1f24'),
            map: mat.map ?? carbonTex.map,
            normalMap: carbonTex.normalMap,
            normalScale: new THREE.Vector2(0.75, 0.75),
            roughnessMap: carbonTex.roughnessMap,
            roughness: 0.42,
            metalness: 0.14,
            clearcoat: 0.38,
            clearcoatRoughness: 0.22,
            envMapIntensity: 1.05,
          });
        } else if (mat && matName.toLowerCase().includes('rear_light')) {
          const cloned = mat.clone();
          cloned.emissive = new THREE.Color('#ff1818');
          cloned.emissiveIntensity = 1.6;
          cloned.toneMapped = false;
          mesh.material = cloned;
          rainLightMats.push(cloned);
        }
      }
    });

    // Fallback bounding-box corner wheel detection if GLB had unlabelled wheels
    if (candidateWheelNodes.length < 4) {
      model.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh && !hasAncestorInSet(obj, candidateWheelSet)) {
          boxTmp.setFromObject(obj);
          if (!boxTmp.isEmpty()) {
            boxTmp.getSize(sizeTmp);
            boxTmp.getCenter(centerTmp);
            if (
              Math.abs(centerTmp.x) > 0.55 &&
              centerTmp.y < 0.55 &&
              sizeTmp.y > 0.55 &&
              sizeTmp.z > 0.55
            ) {
              candidateWheelNodes.push(obj);
              candidateWheelSet.add(obj);
            }
          }
        }
      });
    }

    // 2. Align ground height cleanly to y = 0.000
    const wholeBounds = new THREE.Box3().setFromObject(model);
    const groundShiftY = Number.isFinite(wholeBounds.min.y) ? -wholeBounds.min.y : 0;
    model.position.y += groundShiftY;
    model.updateMatrixWorld(true);

    // 3. Re-pivot detected front-wing flap node if present (`modez_109`)
    const flapNode = model.getObjectByName('modez_109');
    const chassisGroup = new THREE.Group();
    chassisGroup.name = 'F1CarChassisRig';
    chassisGroup.add(model);
    chassisGroup.updateMatrixWorld(true);

    if (flapNode) {
      boxTmp.setFromObject(flapNode);
      boxTmp.getCenter(centerTmp);
      const flapPivot = new THREE.Group();
      flapPivot.name = 'FrontWingFlapPivot';
      flapPivot.position.copy(centerTmp);
      chassisGroup.add(flapPivot);
      chassisGroup.updateMatrixWorld(true);
      flapPivot.attach(flapNode);
      frontWingFlapPivot = flapPivot;
    }

    // 4. Bind and apply thermal blackbody GLSL shader to each corner's brake rotor
    for (const discMesh of brakeDiscMeshes) {
      boxTmp.setFromObject(discMesh);
      boxTmp.getCenter(centerTmp);
      const corner = classifyCorner(centerTmp);
      const handle = applyThermalBrakeShader(discMesh.material as THREE.Material, 0.132);
      discMesh.material = handle.material;
      brakeHandles[corner].push(handle);
    }

    // 5. Re-pivot the 4 wheels around their geometric hub centers in car-local Y-up space
    const wheelRigs: Partial<Record<WheelCorner, WheelRigEntry>> = {};
    for (const wNode of candidateWheelNodes) {
      boxTmp.setFromObject(wNode);
      boxTmp.getCenter(centerTmp);
      boxTmp.getSize(sizeTmp);
      const corner = classifyCorner(centerTmp);
      if (wheelRigs[corner]) continue;

      const pivot = new THREE.Group();
      pivot.name = `WheelPivot_${corner}`;
      pivot.position.copy(centerTmp);
      chassisGroup.add(pivot);
      chassisGroup.updateMatrixWorld(true);
      pivot.attach(wNode);

      const sideSign = corner === 'FL' || corner === 'RL' ? 1 : -1;
      const halfWidth = sizeTmp.x * 0.5;
      const { mesh: stripeMesh, material: stripeMaterial } = createCompoundStripeRing(
        sizeTmp.y * 0.5,
        sideSign * (halfWidth + 0.004),
        COMPOUND_SPECS.HARD.stripeColor
      );
      pivot.add(stripeMesh);

      wheelRigs[corner] = {
        corner,
        pivot,
        basePos: centerTmp.clone(),
        sideSign,
        stripeMaterial,
        radius: sizeTmp.y * 0.5,
      };
    }

    console.log(
      `[F1Car] Loaded f1_car.glb node tree & bindings (${treeLines.length} nodes logged):\n` +
        treeLines.slice(0, 75).join('\n') +
        `\n[F1Car] Bound Wheels: ${Object.keys(wheelRigs).join(', ')} | Thermal Brake Rotors: ` +
        `FL=${brakeHandles.FL.length}, FR=${brakeHandles.FR.length}, RL=${brakeHandles.RL.length}, RR=${brakeHandles.RR.length}`
    );

    return {
      chassisGroup,
      wheelRigs: wheelRigs as Record<WheelCorner, WheelRigEntry>,
      brakeHandles,
      frontWingFlapPivot,
      rainLightMats,
    };
  }, [scene]);

  useFrame((state) => {
    const t = telemetryRef.current;
    const root = carRootRef.current;
    const pitchGroup = chassisPitchRef.current;
    if (!root || !pitchGroup) return;

    // 1. Longitudinal pit-box position
    root.position.set(0, 0, t.carZ);

    // 2. Axle-pivoted hydraulic jack lift + braking/acceleration suspension pitch
    const frontLiftM = t.frontJackPct * 0.165;
    const rearLiftM = t.rearJackPct * 0.165;
    const centerLiftM = 0.5 * (frontLiftM + rearLiftM);
    const jackPitchRad = Math.atan2(frontLiftM - rearLiftM, 3.405);
    // Positive carZ is forward (+Z); lifting front (+Z) rotates nose UP -> negative X rotation!
    pitchGroup.position.set(0, centerLiftM, 0);
    pitchGroup.rotation.set(-jackPitchRad + t.carPitchRad, 0, t.carRollRad);

    // 3. Wheel spin + lateral pull-off / slide-on animations + compound sidewall ring color
    const corners: WheelCorner[] = ['FL', 'FR', 'RL', 'RR'];
    const elapsed = state.clock.elapsedTime;

    for (let i = 0; i < corners.length; i++) {
      const corner = corners[i];
      const wRig = rig.wheelRigs[corner];
      const cs = t.corners[corner];

      if (wRig) {
        wRig.pivot.rotation.x = t.wheelSpinRad;

        if (!cs.wheelRemoved) {
          wRig.pivot.visible = true;
          wRig.pivot.position.x = wRig.basePos.x + wRig.sideSign * cs.oldWheelPull * 0.68;
          wRig.stripeMaterial.color.set(COMPOUND_SPECS.HARD.stripeColor);
        } else if (!cs.wheelFitted) {
          if (cs.newWheelSlide > 0.05) {
            wRig.pivot.visible = true;
            wRig.pivot.position.x = wRig.basePos.x + wRig.sideSign * (1 - cs.newWheelSlide) * 0.68;
            wRig.stripeMaterial.color.set(COMPOUND_SPECS[t.selectedCompound].stripeColor);
          } else {
            wRig.pivot.visible = false;
          }
        } else {
          wRig.pivot.visible = true;
          wRig.pivot.position.x = wRig.basePos.x;
          wRig.stripeMaterial.color.set(COMPOUND_SPECS[t.selectedCompound].stripeColor);
        }
      }

      // 4. Real-time GLSL brake rotor thermal uniforms
      const handles = rig.brakeHandles[corner];
      for (let h = 0; h < handles.length; h++) {
        handles[h].uniforms.uBrakeTempC.value = cs.brakeTempC;
        handles[h].uniforms.uThermalTime.value = elapsed;
      }
    }

    // 5. Front wing active flap dial adjustment
    if (rig.frontWingFlapPivot) {
      rig.frontWingFlapPivot.rotation.x = THREE.MathUtils.degToRad(-t.frontWingFlapDeg);
    }

    // 6. FIA 4 Hz rain / ERS pit-limiter tail strobe
    const pulse = Math.sin(elapsed * Math.PI * 8) > 0 ? 2.8 : 0.35;
    for (let i = 0; i < rig.rainLightMats.length; i++) {
      rig.rainLightMats[i].emissiveIntensity =
        t.phase === 'APPROACH' || t.phase === 'BRAKING' || t.phase === 'SERVICING' ? pulse : 0.8;
    }
  });

  return (
    <group ref={carRootRef} name="F1CarRoot">
      <group ref={chassisPitchRef}>
        <primitive object={rig.chassisGroup} />
      </group>
    </group>
  );
}

useGLTF.preload(F1_CAR_URL);
