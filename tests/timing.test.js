import { describe, expect, it } from 'vitest';
import {
  camTime,
  charTime,
  impactFlashStrength,
  isSmear,
  mulberry32,
  sampleDiscreteViseme,
} from '../src/core/timing.js';

describe('timing & decoupled framerate quantization', () => {
  it('advances camera smoothly at 24 fps', () => {
    expect(camTime(0)).toBe(0);
    expect(camTime(12)).toBeCloseTo(0.5, 6);
    expect(camTime(24)).toBeCloseTo(1.0, 6);
  });

  it('quantizes character motion on twos (12 fps) and on threes (8 fps)', () => {
    const onTwos = { charFps: 12 };
    expect(charTime(0, onTwos)).toBe(charTime(1, onTwos));
    expect(charTime(2, onTwos)).toBeGreaterThan(charTime(1, onTwos));

    const onThrees = { charFps: 8 };
    expect(charTime(0, onThrees)).toBe(charTime(1, onThrees));
    expect(charTime(1, onThrees)).toBe(charTime(2, onThrees));
    expect(charTime(3, onThrees)).toBeGreaterThan(charTime(2, onThrees));
  });

  it('freezes character time during hitstop while camera keeps running', () => {
    const shot = { charFps: 24, hitstop: { startFrame: 34, endFrame: 37 } };
    const t34 = charTime(34, shot);
    expect(charTime(35, shot)).toBe(t34);
    expect(charTime(36, shot)).toBe(t34);
    expect(charTime(37, shot)).toBe(t34);
    expect(charTime(38, shot)).toBeGreaterThan(t34);
    expect(camTime(37)).toBeGreaterThan(camTime(34));
  });

  it('enables smear frames and 2-frame impact flash only on target frames', () => {
    const shot = { smearFrames: [31, 32, 33], impactFlash: { startFrame: 34, peak: 0.6 } };
    expect(isSmear(30, shot)).toBe(false);
    expect(isSmear(32, shot)).toBe(true);
    expect(impactFlashStrength(33, shot)).toBe(0);
    expect(impactFlashStrength(34, shot)).toBeCloseTo(0.6, 5);
    expect(impactFlashStrength(35, shot)).toBeCloseTo(0.27, 5);
    expect(impactFlashStrength(36, shot)).toBe(0);
  });

  it('produces identical PRNG sequences for identical seeds and discrete lip visemes', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 10; i++) {
      expect(a()).toBe(b());
    }
    expect(sampleDiscreteViseme([0, 1, 2], 1)).toBe(1);
    expect(sampleDiscreteViseme([0, 1, 2], 99)).toBe(2);
  });

  it('supports native 60 fps master timing alongside 30/60 fps character stepping', () => {
    expect(camTime(0, 60)).toBe(0);
    expect(camTime(30, 60)).toBeCloseTo(0.5, 6);
    expect(camTime(60, 60)).toBeCloseTo(1.0, 6);

    const smooth60 = { charFps: 60 };
    expect(charTime(1, smooth60, 60)).toBeGreaterThan(charTime(0, smooth60, 60));

    const step30 = { charFps: 30 };
    expect(charTime(0, step30, 60)).toBe(charTime(1, step30, 60));
    expect(charTime(2, step30, 60)).toBeGreaterThan(charTime(1, step30, 60));
  });
});
