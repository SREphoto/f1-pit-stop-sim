import * as THREE from 'three';
import { COMPOUND_SPECS, TireCompound } from '../types/telemetry';

export interface ThermalBrakeShaderHandle {
  material: THREE.MeshStandardMaterial;
  uniforms: {
    uBrakeTempC: { value: number };
    uThermalTime: { value: number };
    uDiscRadius: { value: number };
  };
}

/**
 * Clones a brake rotor material and injects a custom GLSL `onBeforeCompile`
 * blackbody thermal emissive shader driven by live brake temperature (°C).
 */
export function applyThermalBrakeShader(
  baseMaterial?: THREE.Material | null,
  discRadius = 0.132
): ThermalBrakeShaderHandle {
  const src = baseMaterial as THREE.MeshStandardMaterial | undefined;
  const material = new THREE.MeshStandardMaterial({
    name: src?.name ? `${src.name}_thermal` : 'brake_rotor_thermal',
    color: src?.color ? src.color.clone() : new THREE.Color('#222428'),
    map: src?.map ?? null,
    normalMap: src?.normalMap ?? null,
    roughnessMap: src?.roughnessMap ?? null,
    metalnessMap: src?.metalnessMap ?? null,
    roughness: src?.roughness ?? 0.42,
    metalness: src?.metalness ?? 0.72,
    emissive: new THREE.Color('#000000'),
    emissiveIntensity: 1.0,
    toneMapped: false,
  });

  const uniforms = {
    uBrakeTempC: { value: 520.0 },
    uThermalTime: { value: 0.0 },
    uDiscRadius: { value: discRadius },
  };

  material.customProgramCacheKey = () => 'f1_thermal_brake_rotor_v1';

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uBrakeTempC = uniforms.uBrakeTempC;
    shader.uniforms.uThermalTime = uniforms.uThermalTime;
    shader.uniforms.uDiscRadius = uniforms.uDiscRadius;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vThermalLocalPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vThermalLocalPos = position;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uBrakeTempC;
uniform float uThermalTime;
uniform float uDiscRadius;
varying vec3 vThermalLocalPos;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
{
  float tNorm = clamp((uBrakeTempC - 340.0) / 660.0, 0.0, 1.35);
  float rDist = length(vThermalLocalPos.yz) / max(uDiscRadius, 0.01);
  // Swept brake track peaks between r = 0.52 and r = 0.96, cooler at inner bell
  float trackMask = smoothstep(0.32, 0.56, rDist) * (1.0 - 0.14 * smoothstep(0.92, 1.05, rDist));
  float angle = atan(vThermalLocalPos.z, vThermalLocalPos.y);
  // Subtle cooling vane & convective shimmer modulation
  float vanes = 0.90 + 0.10 * sin(angle * 36.0);
  float shimmer = 0.95 + 0.05 * sin(uThermalTime * 7.5 + rDist * 14.0 + angle * 3.0);
  float heat = tNorm * trackMask * vanes * shimmer;

  vec3 cCherry = vec3(0.75, 0.05, 0.01);
  vec3 cCrimson = vec3(1.45, 0.24, 0.02);
  vec3 cAmber = vec3(2.40, 0.82, 0.10);
  vec3 cWhiteHot = vec3(3.20, 1.85, 0.65);

  vec3 glow = mix(vec3(0.0), cCherry, smoothstep(0.02, 0.28, heat));
  glow = mix(glow, cCrimson, smoothstep(0.26, 0.58, heat));
  glow = mix(glow, cAmber, smoothstep(0.55, 0.88, heat));
  glow = mix(glow, cWhiteHot, smoothstep(0.86, 1.25, heat));

  totalEmissiveRadiance += glow * (0.65 + 1.35 * smoothstep(0.15, 1.10, heat));
}`
      );
  };

  material.needsUpdate = true;
  return { material, uniforms };
}

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

let cachedCarbonTextures: PbrTextureSet | null = null;
let cachedAsphaltTextures: PbrTextureSet | null = null;
let cachedNomexTextures: { normalMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } | null = null;
const cachedSidewallTextures = new Map<TireCompound, THREE.CanvasTexture>();

function finalizeTexture(
  canvas: HTMLCanvasElement,
  colorSpace: THREE.ColorSpace,
  repeatX: number,
  repeatY: number,
  flipY = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = colorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.flipY = flipY;
  tex.needsUpdate = true;
  return tex;
}

function buildNormalCanvasFromHeight(heightField: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const hL = heightField[y * size + xm];
      const hR = heightField[y * size + xp];
      const hU = heightField[ym * size + x];
      const hD = heightField[yp * size + x];

      const dx = (hL - hR) * strength;
      const dy = (hU - hD) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * size + x) * 4;
      d[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}

const IS_MOBILE =
  typeof window !== 'undefined' &&
  (window.innerWidth <= 820 || /iPhone|iPad|iPod|Android/i.test(navigator.userAgent));

/**
 * Generates and caches 2K (2048x2048 desktop / 1024x1024 mobile) 2x2 twill carbon-fiber PBR maps
 * (albedo, tangent-space normalMap, and roughnessMap).
 */
export function getCarbonFiberTextures(): PbrTextureSet {
  if (cachedCarbonTextures) return cachedCarbonTextures;

  const size = IS_MOBILE ? 1024 : 2048;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const height = new Float32Array(size * size);
  const cellPx = IS_MOBILE ? 8 : 16; // 128 weave repeats across texture

  for (let y = 0; y < size; y++) {
    const ty = Math.floor(y / cellPx);
    const ly = (y % cellPx) / cellPx;
    for (let x = 0; x < size; x++) {
      const tx = Math.floor(x / cellPx);
      const lx = (x % cellPx) / cellPx;

      // 2x2 diagonal twill weave selector
      const twill = (tx + ty) % 4;
      const isWarp = twill < 2;

      const u = isWarp ? lx : ly;
      const v = isWarp ? ly : lx;
      // Smooth fiber bundle crown + micro-strand texture
      const crown = Math.sin(u * Math.PI) * (0.75 + 0.25 * Math.sin(v * Math.PI));
      const fiberRipple = Math.sin((isWarp ? lx : ly) * Math.PI * 10.0) * 0.08;
      const hVal = Math.max(0, Math.min(1, crown + fiberRipple));

      const idx = y * size + x;
      height[idx] = hVal;

      const shade = isWarp ? 22 + hVal * 28 : 16 + hVal * 22;
      const p = idx * 4;
      aImg.data[p] = shade;
      aImg.data[p + 1] = shade + 2;
      aImg.data[p + 2] = shade + 5;
      aImg.data[p + 3] = 255;

      const rough = isWarp ? 58 + (1 - hVal) * 70 : 72 + (1 - hVal) * 85;
      rImg.data[p] = rough;
      rImg.data[p + 1] = rough;
      rImg.data[p + 2] = rough;
      rImg.data[p + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const normalCanvas = buildNormalCanvasFromHeight(height, size, 2.8);

  cachedCarbonTextures = {
    map: finalizeTexture(albedoCanvas, THREE.SRGBColorSpace, 6, 6, false),
    normalMap: finalizeTexture(normalCanvas, THREE.NoColorSpace, 6, 6, false),
    roughnessMap: finalizeTexture(roughCanvas, THREE.NoColorSpace, 6, 6, false),
  };
  return cachedCarbonTextures;
}

/**
 * Generates and caches 2K (2048x2048) rubbered pit-lane asphalt PBR textures
 * including aggregate mineral grain, twin brake/launch skid lanes, and painted
 * FIA pit box alignment markings.
 */
export function getPitAsphaltTextures(): PbrTextureSet {
  if (cachedAsphaltTextures) return cachedAsphaltTextures;

  const size = IS_MOBILE ? 1024 : 2048;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const height = new Float32Array(size * size);

  // Deterministic PRNG for repeatable 2K mineral asphalt noise
  let seed = 133742;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let y = 0; y < size; y++) {
    const ny = y / size; // 0..1 along pit box length
    for (let x = 0; x < size; x++) {
      const nx = x / size; // 0..1 across pit box width
      const idx = y * size + x;
      const p = idx * 4;

      // Multi-scale aggregate grain
      const n1 = rand();
      const n2 = Math.sin(nx * 95.0 + Math.cos(ny * 42.0)) * 0.5 + 0.5;
      const grain = n1 * 0.68 + n2 * 0.32;

      // Twin tire rubber skid bands centered at nx = 0.415 and nx = 0.585
      const dLeftTrack = Math.abs(nx - 0.415);
      const dRightTrack = Math.abs(nx - 0.585);
      const trackDist = Math.min(dLeftTrack, dRightTrack);
      const skidIntensity =
        Math.exp(-Math.pow(trackDist / 0.036, 2.0)) *
        (0.55 + 0.45 * Math.sin(ny * 18.0) * 0.25 + 0.35 * Math.exp(-Math.pow((ny - 0.52) / 0.26, 2.0)));

      // Darker, smoother rubbered surface inside wheel tracks
      const baseLuma = 36 + grain * 24 - skidIntensity * 16;
      aImg.data[p] = Math.max(12, Math.min(255, baseLuma));
      aImg.data[p + 1] = Math.max(12, Math.min(255, baseLuma + 1));
      aImg.data[p + 2] = Math.max(14, Math.min(255, baseLuma + 3));
      aImg.data[p + 3] = 255;

      // Roughness: raw aggregate ~0.88 (224), rubbered tracks ~0.36 (92)
      const roughVal = Math.max(68, Math.min(242, 224 - grain * 30 - skidIntensity * 115));
      rImg.data[p] = roughVal;
      rImg.data[p + 1] = roughVal;
      rImg.data[p + 2] = roughVal;
      rImg.data[p + 3] = 255;

      height[idx] = grain * (1.0 - skidIntensity * 0.65);
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Overlay crisp FIA pit-box markings (painted directly onto asphalt albedo & glossed slightly in roughness)
  const paintLine = (
    ctx: CanvasRenderingContext2D,
    rx: number,
    ry: number,
    rw: number,
    rh: number,
    color: string
  ) => {
    ctx.fillStyle = color;
    ctx.fillRect(rx * size, ry * size, rw * size, rh * size);
  };

  // Outer pit box frame (white/crimson)
  paintLine(aCtx, 0.25, 0.16, 0.50, 0.014, 'rgba(241, 245, 249, 0.92)');
  paintLine(aCtx, 0.25, 0.83, 0.50, 0.014, 'rgba(241, 245, 249, 0.92)');
  paintLine(aCtx, 0.25, 0.16, 0.012, 0.684, 'rgba(241, 245, 249, 0.92)');
  paintLine(aCtx, 0.738, 0.16, 0.012, 0.684, 'rgba(241, 245, 249, 0.92)');

  // Front wheel stop brackets (high-visibility yellow/red)
  paintLine(aCtx, 0.34, 0.635, 0.32, 0.018, 'rgba(250, 204, 21, 0.95)');
  paintLine(aCtx, 0.34, 0.60, 0.016, 0.055, 'rgba(239, 68, 68, 0.95)');
  paintLine(aCtx, 0.644, 0.60, 0.016, 0.055, 'rgba(239, 68, 68, 0.95)');

  // Gunner kneel zones & centerline guide
  paintLine(aCtx, 0.495, 0.22, 0.010, 0.56, 'rgba(239, 68, 68, 0.72)');
  paintLine(aCtx, 0.28, 0.32, 0.055, 0.010, 'rgba(248, 250, 252, 0.78)');
  paintLine(aCtx, 0.665, 0.32, 0.055, 0.010, 'rgba(248, 250, 252, 0.78)');
  paintLine(aCtx, 0.28, 0.64, 0.055, 0.010, 'rgba(248, 250, 252, 0.78)');
  paintLine(aCtx, 0.665, 0.64, 0.055, 0.010, 'rgba(248, 250, 252, 0.78)');

  // Painted markings have slightly lower roughness (more satin acrylic paint)
  paintLine(rCtx, 0.25, 0.16, 0.50, 0.014, 'rgb(130,130,130)');
  paintLine(rCtx, 0.25, 0.83, 0.50, 0.014, 'rgb(130,130,130)');
  paintLine(rCtx, 0.34, 0.635, 0.32, 0.018, 'rgb(115,115,115)');

  // Subtle pit box stencil text
  aCtx.save();
  aCtx.translate(size * 0.5, size * 0.77);
  aCtx.fillStyle = 'rgba(248, 250, 252, 0.78)';
  aCtx.font = `900 ${Math.round(size * 0.0215)}px system-ui, sans-serif`;
  aCtx.textAlign = 'center';
  aCtx.fillText('BOX // 01  STOP MARK', 0, 0);
  aCtx.restore();

  const normalCanvas = buildNormalCanvasFromHeight(height, size, 2.4);

  cachedAsphaltTextures = {
    map: finalizeTexture(albedoCanvas, THREE.SRGBColorSpace, 1, 1, true),
    normalMap: finalizeTexture(normalCanvas, THREE.NoColorSpace, 1, 1, true),
    roughnessMap: finalizeTexture(roughCanvas, THREE.NoColorSpace, 1, 1, true),
  };
  cachedAsphaltTextures.map.wrapS = THREE.ClampToEdgeWrapping;
  cachedAsphaltTextures.map.wrapT = THREE.ClampToEdgeWrapping;
  cachedAsphaltTextures.normalMap.wrapS = THREE.ClampToEdgeWrapping;
  cachedAsphaltTextures.normalMap.wrapT = THREE.ClampToEdgeWrapping;
  cachedAsphaltTextures.roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  cachedAsphaltTextures.roughnessMap.wrapT = THREE.ClampToEdgeWrapping;

  return cachedAsphaltTextures;
}

/**
 * Generates and caches 1K woven Nomex fireproof suit normal + roughness maps.
 */
export function getNomexFabricTextures(): {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  if (cachedNomexTextures) return cachedNomexTextures;

  const size = IS_MOBILE ? 512 : 1024;
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);
  const height = new Float32Array(size * size);

  const step = IS_MOBILE ? 4 : 8;
  for (let y = 0; y < size; y++) {
    const ty = Math.floor(y / step);
    const ly = (y % step) / step;
    for (let x = 0; x < size; x++) {
      const tx = Math.floor(x / step);
      const lx = (x % step) / step;
      const diag = (tx + ty) % 3 === 0;
      const hVal = 0.5 + 0.5 * Math.sin((diag ? lx : ly) * Math.PI);
      const idx = y * size + x;
      height[idx] = hVal;

      const rv = Math.round(188 + (1 - hVal) * 48);
      const p = idx * 4;
      rImg.data[p] = rv;
      rImg.data[p + 1] = rv;
      rImg.data[p + 2] = rv;
      rImg.data[p + 3] = 255;
    }
  }
  rCtx.putImageData(rImg, 0, 0);
  const normalCanvas = buildNormalCanvasFromHeight(height, size, 1.8);

  cachedNomexTextures = {
    normalMap: finalizeTexture(normalCanvas, THREE.NoColorSpace, 8, 8, false),
    roughnessMap: finalizeTexture(roughCanvas, THREE.NoColorSpace, 8, 8, false),
  };
  return cachedNomexTextures;
}

/**
 * Generates a radial Pirelli P Zero sidewall texture for the selected tire compound.
 */
export function getTireSidewallTexture(compound: TireCompound): THREE.CanvasTexture {
  const existing = cachedSidewallTextures.get(compound);
  if (existing) return existing;

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = '#111317';
  ctx.fillRect(0, 0, size, size);

  // Subtle sidewall grain rings
  ctx.strokeStyle = 'rgba(255,255,255,0.04)';
  ctx.lineWidth = 2;
  for (let r = 138; r < 244; r += 6) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Signature twin Pirelli compound arc stripes
  const spec = COMPOUND_SPECS[compound];
  ctx.strokeStyle = spec.stripeColor;
  ctx.lineWidth = 16;
  ctx.lineCap = 'butt';

  ctx.beginPath();
  ctx.arc(cx, cy, 198, -0.58 * Math.PI, -0.08 * Math.PI);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 198, 0.42 * Math.PI, 0.92 * Math.PI);
  ctx.stroke();

  // Inner compound bracket ring
  ctx.strokeStyle = spec.color;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, 160, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  cachedSidewallTextures.set(compound, tex);
  return tex;
}
