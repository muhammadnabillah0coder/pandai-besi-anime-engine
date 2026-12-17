/**
 * Cinematic Global Camera Rig (35mm Full-Frame Lens Presets + Anime E-konte):
 * - Supports 24-28mm Wide (Shinkai/KyoAni), 35-50mm Standard & Tatami Shot (0.90m, Ozu),
 *   85-135mm Telephoto Compression (asshuku kouka, Naoko Yamada), & 200mm+ Super-Tele.
 * - Supports Dutch Angle (rollDeg), smooth E-konte PAN/T.U./T.B., Gamen-dou (impact shake),
 *   and Tebure (subtle organic handheld sway) deterministically from (shot, frameIndex).
 */

import { camTime, mulberry32, seedFromCut } from './timing.js';

/** 35mm Full-Frame -> 16:9 Vertical FOV (degrees): 2 * atan(12 / focalMm) */
export const LENS_PRESETS = {
  ultra_wide_18: { focalMm: 18, fov: 67.4, minFov: 60, maxFov: 78 },
  wide_24: { focalMm: 24, fov: 53.1, minFov: 48, maxFov: 58 },
  wide_28: { focalMm: 28, fov: 46.4, minFov: 42, maxFov: 50 },
  standard_35: { focalMm: 35, fov: 37.8, minFov: 34, maxFov: 42 },
  standard_50: { focalMm: 50, fov: 27.0, minFov: 23, maxFov: 31 },
  tele_85: { focalMm: 85, fov: 16.1, minFov: 14, maxFov: 20 },
  tele_135: { focalMm: 135, fov: 10.2, minFov: 8, maxFov: 13 },
  super_tele_200: { focalMm: 200, fov: 6.9, minFov: 5, maxFov: 9 },
};

export function resolveShotFov(shot) {
  if (typeof shot?.fov === 'number') return shot.fov;
  const preset = shot?.lensPreset && LENS_PRESETS[shot.lensPreset];
  return preset ? preset.fov : 24;
}

/** Exact camera distance Z so a vertical frame of height H fills the viewport at given FOV (deg). */
export function distanceForFrameHeight(frameHeight, fovDeg = 24) {
  const halfRad = ((fovDeg * Math.PI) / 180) / 2;
  return (frameHeight / 2) / Math.tan(halfRad);
}

/** Pure pose computation (testable without WebGL). */
export function computeCameraState(shot, frameIndex, masterFps = 24) {
  const fps = Math.max(1, masterFps);
  const totalFrames = Math.max(1, shot.totalFrames || Math.round((shot.durationSec || 3) * fps));
  const t = camTime(frameIndex, fps);
  const duration = totalFrames / fps;
  const u = Math.max(0, Math.min(1, duration > 0 ? t / duration : 0));

  const cam = shot.camera || {};
  const baseFov = resolveShotFov(shot);
  const fovFrom = cam.fovFrom ?? baseFov;
  const fovTo = cam.fovTo ?? fovFrom;

  const isTatami = shot.shotType === 'tatami' || Boolean(cam.tatami);
  const defaultY = isTatami ? 0.90 : 1.4;
  const from = cam.from || [0, defaultY, distanceForFrameHeight(3.2, fovFrom)];
  const to = cam.to || from;
  const lookFrom = cam.lookFrom || [0, isTatami ? 0.90 : 1.4, 0];
  const lookTo = cam.lookTo || lookFrom;

  const ease = cam.ease === 'linear' ? u : u * u * (3 - 2 * u);
  const fov = fovFrom + (fovTo - fovFrom) * ease;

  let x = from[0] + (to[0] - from[0]) * ease;
  let y = from[1] + (to[1] - from[1]) * ease;
  let z = from[2] + (to[2] - from[2]) * ease;

  const lx = lookFrom[0] + (lookTo[0] - lookFrom[0]) * ease;
  const ly = lookFrom[1] + (lookTo[1] - lookFrom[1]) * ease;
  const lz = lookFrom[2] + (lookTo[2] - lookFrom[2]) * ease;

  // Dutch / Canted angle (rollDeg or rollFrom -> rollTo)
  const rollFrom = cam.rollFrom ?? shot.rollDeg ?? 0;
  const rollTo = cam.rollTo ?? rollFrom;
  let rollDeg = rollFrom + (rollTo - rollFrom) * ease;

  // Tebure: subtle deterministic handheld camera sway (continuous multi-frequency weave)
  const tb = cam.tebure;
  if (tb && (tb === true || tb.amplitude)) {
    const amp = typeof tb === 'object' ? (tb.amplitude ?? 0.028) : 0.028;
    const speed = typeof tb === 'object' ? (tb.speed ?? 1.8) : 1.8;
    const seedOffset = (seedFromCut(shot.cut) % 97) * 0.13;
    const phase = t * speed + seedOffset;
    x += (Math.sin(phase * 1.7) * 0.65 + Math.cos(phase * 2.9) * 0.35) * amp;
    y += (Math.cos(phase * 1.3) * 0.70 + Math.sin(phase * 3.3) * 0.30) * amp * 0.85;
    rollDeg += Math.sin(phase * 1.1) * (amp * 14.0);
  }

  // Gamen-dou: deterministic impact burst shake strictly during shake window
  const sh = cam.shake;
  if (sh && frameIndex >= sh.startFrame && frameIndex <= sh.endFrame) {
    const progress = (frameIndex - sh.startFrame) / Math.max(1, sh.endFrame - sh.startFrame);
    const decay = 1 - progress * 0.75;
    const rng = mulberry32(seedFromCut(shot.cut) ^ ((frameIndex + 1) * 2654435761));
    const amp = (sh.amplitude ?? 0.14) * decay;
    x += (rng() - 0.5) * 2 * amp;
    y += (rng() - 0.5) * 2 * amp;
  }

  return {
    fov,
    rollDeg,
    position: [x, y, z],
    lookAt: [lx, ly, lz],
  };
}

/** Apply computed camera state onto a Three.js PerspectiveCamera. */
export function applyCameraToThree(camera, shot, frameIndex, masterFps = 24) {
  const st = computeCameraState(shot, frameIndex, masterFps);
  if (Math.abs(camera.fov - st.fov) > 1e-4) {
    camera.fov = st.fov;
    camera.updateProjectionMatrix();
  }
  camera.position.set(st.position[0], st.position[1], st.position[2]);
  camera.lookAt(st.lookAt[0], st.lookAt[1], st.lookAt[2]);
  if (Math.abs(st.rollDeg) > 1e-4) {
    camera.rotateZ((st.rollDeg * Math.PI) / 180);
  }
  return st;
}
