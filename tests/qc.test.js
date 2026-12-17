import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateProject } from '../scripts/qc.mjs';

const shotlist = JSON.parse(fs.readFileSync(path.resolve('shots/act5-pilot.shotlist.json'), 'utf8'));
const palette = JSON.parse(fs.readFileSync(path.resolve('bible/palette-tokens.json'), 'utf8'));
const colorScript = JSON.parse(fs.readFileSync(path.resolve('bible/color-script.json'), 'utf8'));

describe('QC validator', () => {
  it('passes on the pilot Act 5, Episode 1 Showcase, and v2 Anime Benchmark projects', () => {
    const res = validateProject({ shotlist, palette, colorScript });
    expect(res.errors).toEqual([]);
    expect(res.ok).toBe(true);

    const showcase = JSON.parse(fs.readFileSync(path.resolve('shots/ep01-showcase.shotlist.json'), 'utf8'));
    const resShowcase = validateProject({ shotlist: showcase, palette, colorScript });
    expect(resShowcase.errors).toEqual([]);
    expect(resShowcase.ok).toBe(true);

    const v2 = JSON.parse(fs.readFileSync(path.resolve('shots/v2-anime-benchmark.shotlist.json'), 'utf8'));
    const resV2 = validateProject({ shotlist: v2, palette, colorScript });
    expect(resV2.errors).toEqual([]);
    expect(resV2.ok).toBe(true);
  });

  it('rejects pure black #000000 outlines, wide-angle non-sakuga FOV, and extreme Dutch roll', () => {
    const badPalette = structuredClone(palette);
    badPalette.characters.kaelen.lineSkin = '#000000';
    const badShots = structuredClone(shotlist);
    badShots.shots[0].fov = 55;
    badShots.shots[0].rollDeg = 60;

    const res = validateProject({ shotlist: badShots, palette: badPalette, colorScript });
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => e.includes('#000000'))).toBe(true);
    expect(res.errors.some((e) => e.includes('FOV 55'))).toBe(true);
    expect(res.errors.some((e) => e.includes('rollDeg'))).toBe(true);
  });
});
