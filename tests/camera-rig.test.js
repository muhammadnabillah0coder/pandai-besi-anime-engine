import { describe, expect, it } from 'vitest';
import { computeCameraState, distanceForFrameHeight } from '../src/core/camera-rig.js';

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
});
