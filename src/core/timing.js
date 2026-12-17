/**
 * Deterministic anime timing, framerate quantization, hitstop, and discrete lip/blink samplers.
 * Pure functions only (no Three.js dependency) so unit tests run instantaneously.
 */

export const FPS_MASTER = 24;

/** Deterministic Mulberry32 PRNG returning a generator in [0, 1). */
export function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hash a short cut string ("001", "002") into a stable unsigned 32-bit integer seed. */
export function seedFromCut(cutId) {
  const s = String(cutId ?? '001');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

/** Smooth camera / Satsuei clock strictly bound to frameIndex (24 fps or 60 fps master). */
export function camTime(frameIndex, masterFps = FPS_MASTER) {
  return Math.max(0, frameIndex) / Math.max(1, masterFps);
}

/**
 * Quantized character clock:
 * - Freezes on hitstop.startFrame while inside [startFrame, endFrame]
 * - Steps at shot.charFps (8 = on threes, 12 = on twos, 24/60 = smooth on ones)
 */
export function charTime(frameIndex, shot = {}, masterFps = FPS_MASTER) {
  const fRaw = Math.max(0, Math.floor(frameIndex));
  const hs = shot.hitstop;
  const effectiveFrame =
    hs && fRaw >= hs.startFrame && fRaw <= hs.endFrame ? hs.startFrame : fRaw;
  const tRaw = effectiveFrame / Math.max(1, masterFps);
  const step = shot.charFps || 12;
  return Math.floor(tRaw * step + 1e-7) / step;
}

/** Returns true if a sakuga smear mesh/overlay should be visible on this frame. */
export function isSmear(frameIndex, shot = {}) {
  return Array.isArray(shot.smearFrames) && shot.smearFrames.includes(frameIndex);
}

/** Returns impact flash strength (0..1) for 2-frame high-contrast impact flashes. */
export function impactFlashStrength(frameIndex, shot = {}) {
  const fl = shot.impactFlash;
  if (!fl) return 0;
  if (frameIndex === fl.startFrame) return fl.peak ?? 0.65;
  if (frameIndex === fl.startFrame + 1) return (fl.peak ?? 0.65) * 0.45;
  return 0;
}

/** Discrete 3-state mouth viseme (0=closed, 1=half, 2=open), zero cross-fade. */
export function sampleDiscreteViseme(lipTrack, frameIndex) {
  if (!Array.isArray(lipTrack) || lipTrack.length === 0) return 0;
  const idx = Math.max(0, Math.min(lipTrack.length - 1, Math.floor(frameIndex)));
  const v = lipTrack[idx];
  return v === 1 || v === 2 ? v : 0;
}

/** Deterministic 3-state anime blink cycle (0=open, 1=half, 2=closed), scaled cleanly for 24/60fps. */
export function sampleBlinkState(frameIndex, seed = 101, masterFps = FPS_MASTER) {
  const f24 = Math.floor((Math.max(0, frameIndex) * 24) / Math.max(1, masterFps));
  const cycle = 66 + (seed % 24);
  const local = Math.floor(f24 + (seed % 31)) % cycle;
  if (local === cycle - 3 || local === cycle - 1) return 1;
  if (local === cycle - 2) return 2;
  return 0;
}

function applyEase(u, ease = 'linear') {
  const x = Math.max(0, Math.min(1, u));
  if (ease === 'easeIn') return x * x * x;
  if (ease === 'easeOut') return 1 - Math.pow(1 - x, 3);
  if (ease === 'snap') return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  return x;
}

/** Evaluate a keyframed 2D/3D pose list at quantized time t (seconds). */
export function evalKeyframedPose(keys, t) {
  if (!Array.isArray(keys) || keys.length === 0) {
    return { x: 0, y: 0, z: 0, rotZ: 0, scaleX: 1, scaleY: 1 };
  }
  if (t <= keys[0].t) return { ...keys[0] };
  const last = keys[keys.length - 1];
  if (t >= last.t) return { ...last };

  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t >= a.t && t <= b.t) {
      const span = Math.max(1e-6, b.t - a.t);
      const u = applyEase((t - a.t) / span, b.ease || 'linear');
      const lerp = (k, def = 0) => (a[k] ?? def) + ((b[k] ?? def) - (a[k] ?? def)) * u;
      return {
        x: lerp('x', 0),
        y: lerp('y', 0),
        z: lerp('z', 0),
        rotY: lerp('rotY', 0),
        rotZ: lerp('rotZ', 0),
        scaleX: lerp('scaleX', 1),
        scaleY: lerp('scaleY', 1),
      };
    }
  }
  return { ...last };
}
