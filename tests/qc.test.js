import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateProject } from '../scripts/qc.mjs';

const shotlist = JSON.parse(fs.readFileSync(path.resolve('shots/act5-pilot.shotlist.json'), 'utf8'));
const palette = JSON.parse(fs.readFileSync(path.resolve('bible/palette-tokens.json'), 'utf8'));
const colorScript = JSON.parse(fs.readFileSync(path.resolve('bible/color-script.json'), 'utf8'));

describe('QC validator', () => {
  it('passes on the pilot Act 5 and Episode 1 Showcase projects', () => {
    const res = validateProject({ shotlist, palette, colorScript });
    expect(res.errors).toEqual([]);
    expect(res.ok).toBe(true);

    const showcase = JSON.parse(fs.readFileSync(path.resolve('shots/ep01-showcase.shotlist.json'), 'utf8'));
    const resShowcase = validateProject({ shotlist: showcase, palette, colorScript });
    expect(resShowcase.errors).toEqual([]);
    expect(resShowcase.ok).toBe(true);
  });

  it('rejects pure black #000000 outlines and wide-angle non-sakuga FOV', () => {
    const badPalette = structuredClone(palette);
    badPalette.characters.kaelen.lineSkin = '#000000';
    const badShots = structuredClone(shotlist);
    badShots.shots[0].fov = 55;

    const res = validateProject({ shotlist: badShots, palette: badPalette, colorScript });
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => e.includes('#000000'))).toBe(true);
    expect(res.errors.some((e) => e.includes('FOV 55'))).toBe(true);
  });
});
