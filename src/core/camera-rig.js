/**
 * Telephoto Layout Camera Rig (Blueprint §5.1):
 * - Enforces telephoto anime FOV (22°–28° standard) to flatten 3D perspective.
 * - Exact dolly-zoom compensation: jarakZ = (H / 2) / tan(fov / 2).
 * - Deterministic seeded camera shake driven purely by frameIndex.
 */

import { camTime, mulberry32, seedFromCut } from './timing.js';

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
  const fov = shot.fov ?? 24;
  const from = cam.from || [0, 1.4, distanceForFrameHeight(3.2, fov)];
  const to = cam.to || from;
  const lookFrom = cam.lookFrom || [0, 1.4, 0];
  const lookTo = cam.lookTo || lookFrom;

  // Smooth ease-in-out on camera pan/push (always 24 fps smooth)
  const ease = cam.ease === 'linear' ? u : u * u * (3 - 2 * u);

  let x = from[0] + (to[0] - from[0]) * ease;
  let y = from[1] + (to[1] - from[1]) * ease;
  let z = from[2] + (to[2] - from[2]) * ease;

  const lx = lookFrom[0] + (lookTo[0] - lookFrom[0]) * ease;
  const ly = lookFrom[1] + (lookTo[1] - lookFrom[1]) * ease;
  const lz = lookFrom[2] + (lookTo[2] - lookFrom[2]) * ease;

  // Deterministic burst shake only during shake window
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
    position: [x, y, z],
    lookAt: [lx, ly, lz],
  };
}

/** Apply computed camera state onto a Three.js PerspectiveCamera. */
export function applyCameraToThree(camera, shot, frameIndex, masterFps = 24) {
  const st = computeCameraState(shot, frameIndex, masterFps);
  if (camera.fov !== st.fov) {
    camera.fov = st.fov;
    camera.updateProjectionMatrix();
  }
  camera.position.set(st.position[0], st.position[1], st.position[2]);
  camera.lookAt(st.lookAt[0], st.lookAt[1], st.lookAt[2]);
  return st;
}
