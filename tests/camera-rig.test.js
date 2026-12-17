import { describe, expect, it } from 'vitest';
import { computeCameraState, distanceForFrameHeight, LENS_PRESETS } from '../src/core/camera-rig.js';

describe('telephoto camera rig', () => {
  it('computes exact dolly-zoom compensation distance for FOV 24°', () => {
    const H = 2.2;
    const expected = (H / 2) / Math.tan((24 * Math.PI) / 360);
    expect(distanceForFrameHeight(H, 24)).toBeCloseTo(expected, 6);
    expect(distanceForFrameHeight(H, 24)).toBeGreaterThan(5.1);
  });

  it('produces bit-identical seeded shake across repeated calls', () => {
    const shot = {
      cut: '002',
      fov: 24,
      totalFrames: 72,
      camera: {
        from: [0, 1.8, 8.0],
        to: [0.2, 2.0, 7.0],
        shake: { startFrame: 34, endFrame: 42, amplitude: 0.16 },
      },
    };
    const r1 = computeCameraState(shot, 35);
    const r2 = computeCameraState(shot, 35);
    expect(r1).toEqual(r2);

    const noShake = computeCameraState({ ...shot, camera: { ...shot.camera, shake: null } }, 35);
    expect(r1.position[0]).not.toBe(noShake.position[0]);
  });

  it('supports 24-135mm lensPreset, Tatami Shot (0.90m), Dutch rollDeg, and deterministic Tebure sway', () => {
    expect(LENS_PRESETS.wide_24.fov).toBeCloseTo(53.1, 1);
    expect(LENS_PRESETS.tele_85.fov).toBeCloseTo(16.1, 1);
    const tatami = computeCameraState({ cut: '002', shotType: 'tatami', lensPreset: 'standard_50', totalFrames: 72 }, 10, 60);
    expect(tatami.fov).toBeCloseTo(27, 1);
    expect(tatami.position[1]).toBeCloseTo(0.90, 2);

    const dutchTebure = {
      cut: '003',
      lensPreset: 'tele_85',
      rollDeg: -16,
      totalFrames: 72,
      camera: { tebure: { amplitude: 0.03, speed: 2.0 }, from: [0, 1.4, 7], to: [0, 1.4, 7] },
    };
    const t1 = computeCameraState(dutchTebure, 18, 60);
    const t2 = computeCameraState(dutchTebure, 18, 60);
    expect(t1).toEqual(t2);
    expect(t1.fov).toBeCloseTo(16.1, 1);
    expect(t1.rollDeg).toBeLessThan(-15);
  });
});
