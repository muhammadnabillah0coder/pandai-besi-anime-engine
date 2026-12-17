/**
 * Automated QC Validator (Blueprint §8):
 * Enforces telephoto FOV discipline, hex palette rules (no pure #000000 outlines),
 * exact frame count = durationSec * 24, sakuga budget, hitstop bounds, and lipTrack length.
 */

import fs from 'node:fs';
import path from 'node:path';
import { LENS_PRESETS, resolveShotFov } from '../src/core/camera-rig.js';

const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

export function validateProject({ shotlist, palette, colorScript }) {
  const errors = [];

  if (![24, 60].includes(shotlist.masterFps)) {
    errors.push(`masterFps must be 24 or 60, got ${shotlist.masterFps}`);
  }
  if (!Array.isArray(shotlist.masterResolution) || shotlist.masterResolution[0] !== 1920 || shotlist.masterResolution[1] !== 1080) {
    errors.push(`masterResolution must be [1920, 1080]`);
  }

  // Validate palette tokens
  for (const [charName, tokens] of Object.entries(palette.characters || {})) {
    for (const [k, v] of Object.entries(tokens)) {
      if (!HEX_RE.test(v)) {
        errors.push(`Invalid hex for ${charName}.${k}: ${v}`);
      }
      if (k.toLowerCase().includes('line') && v.toUpperCase() === '#000000') {
        errors.push(`Pure black outline #000000 forbidden (${charName}.${k}); use colored ink #2C201D or #262936`);
      }
    }
  }

  // Validate shots
  const shots = shotlist.shots || [];
  if (shots.length === 0) errors.push('shotlist.shots cannot be empty');

  const masterFps = shotlist.masterFps || 24;
  let sakugaCount = 0;
  for (const s of shots) {
    const expectedFrames = Math.round((s.durationSec || 0) * masterFps);
    if (s.totalFrames !== expectedFrames) {
      errors.push(`Cut ${s.cut}: totalFrames (${s.totalFrames}) !== durationSec * ${masterFps} (${expectedFrames})`);
    }
    if (s.lensPreset) {
      const lp = LENS_PRESETS[s.lensPreset];
      const fov = resolveShotFov(s);
      if (!lp) {
        errors.push(`Cut ${s.cut}: unknown lensPreset "${s.lensPreset}"`);
      } else if (!s.isSakuga && (fov < lp.minFov || fov > lp.maxFov)) {
        errors.push(`Cut ${s.cut}: FOV ${fov}° outside lensPreset "${s.lensPreset}" range (${lp.minFov}°–${lp.maxFov}°)`);
      }
    } else if (!s.isSakuga && (s.fov < 22 || s.fov > 28)) {
      errors.push(`Cut ${s.cut}: non-sakuga FOV ${s.fov}° violates telephoto discipline (22°–28°)`);
    }
    const roll = s.rollDeg ?? s.camera?.rollFrom ?? 0;
    if (Math.abs(roll) > 45) {
      errors.push(`Cut ${s.cut}: rollDeg ${roll}° exceeds anime Dutch angle bound (±45°)`);
    }
    if (s.isSakuga) sakugaCount++;

    if (s.colorPreset && !colorScript.presets?.[s.colorPreset]) {
      errors.push(`Cut ${s.cut}: unknown colorPreset "${s.colorPreset}"`);
    }
    if (s.hitstop) {
      const { startFrame, endFrame } = s.hitstop;
      if (startFrame < 0 || endFrame < startFrame || endFrame >= s.totalFrames) {
        errors.push(`Cut ${s.cut}: invalid hitstop bounds [${startFrame}, ${endFrame}] for ${s.totalFrames} frames`);
      }
    }
    if (s.kaelenMode === 'dialogue' && (!Array.isArray(s.lipTrack) || s.lipTrack.length !== s.totalFrames)) {
      errors.push(`Cut ${s.cut}: dialogue cut lipTrack length must equal totalFrames (${s.totalFrames})`);
    }
  }

  const maxRatio = palette.rules?.maxSakugaRatio ?? 0.5;
  if (shots.length > 0 && sakugaCount / shots.length > maxRatio) {
    errors.push(`Sakuga budget exceeded: ${sakugaCount}/${shots.length} > ${maxRatio * 100}%`);
  }

  return { ok: errors.length === 0, errors, shotCount: shots.length, sakugaCount };
}

const isCli = process.argv[1] && path.basename(process.argv[1]) === 'qc.mjs';
if (isCli) {
  const shotArg = process.argv[2] || 'shots/act5-pilot.shotlist.json';
  const shotlist = JSON.parse(fs.readFileSync(path.resolve(shotArg), 'utf8'));
  const palette = JSON.parse(fs.readFileSync(path.resolve('bible/palette-tokens.json'), 'utf8'));
  const colorScript = JSON.parse(fs.readFileSync(path.resolve('bible/color-script.json'), 'utf8'));
  const res = validateProject({ shotlist, palette, colorScript });
  if (!res.ok) {
    console.error('QC FAILED:\n' + res.errors.map((e) => '  - ' + e).join('\n'));
    process.exit(1);
  }
  console.log(`QC PASSED: ${res.shotCount} cuts validated (${res.sakugaCount} sakuga), telephoto FOV & hex palette clean.`);
}
