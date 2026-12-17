/**
 * Muxes rendered 24fps PNG sequence (frames/frame_%04d.png) + pilot voice/BGM/SFX
 * into out/pilot_1080p.mp4 (-crf 16, yuv420p, EBU R128 -14 LUFS) and creates a 2x4 QC contact sheet.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function getArg(name, fallback) {
  const idx = process.argv.indexOf(name);
  return idx >= 0 && idx + 1 < process.argv.length ? process.argv[idx + 1] : fallback;
}

const ffmpeg = fs.existsSync('D:\\Antigravity\\bin\\ffmpeg.exe') ? 'D:\\Antigravity\\bin\\ffmpeg.exe' : 'ffmpeg';
const framesDir = path.resolve(getArg('--framesDir', 'frames'));
const outDir = path.resolve('out');
fs.mkdirSync(outDir, { recursive: true });

const voPath = path.resolve('assets/audio/vo_A5_S08.wav');
const bgmPath = path.resolve('assets/audio/bgm_pilot.wav');
const sfxPath = path.resolve('assets/audio/sfx_impact.wav');
const outMp4 = path.resolve(getArg('--out', 'out/pilot_1080p.mp4'));
const outSheet = path.resolve(getArg('--sheet', 'out/pilot_8frame_qc.jpg'));
const picksArg = getArg('--picks', '');
const masterFps = Number(getArg('--fps', '24')) || 24;

const totalFrames = fs.readdirSync(framesDir).filter((f) => f.endsWith('.png')).length;
const totalSec = Math.max(1, totalFrames / masterFps);

const filterAudio = [
  '[1:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,volume=1.35[vo]',
  `[2:a]aloop=loop=-1:size=288000,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,atrim=0:${totalSec.toFixed(2)},volume=0.38[bgm]`,
  '[3:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,adelay=3000|3000,volume=1.25[sfx]',
  `[vo][bgm][sfx]amix=inputs=3:duration=longest:normalize=0,atrim=0:${totalSec.toFixed(2)},loudnorm=I=-14:TP=-1.5:LRA=8[aout]`,
].join(';');

execFileSync(
  ffmpeg,
  [
    '-y',
    '-loglevel', 'error',
    '-framerate', String(masterFps),
    '-i', path.join(framesDir, 'frame_%04d.png'),
    '-i', voPath,
    '-i', bgmPath,
    '-i', sfxPath,
    '-filter_complex', filterAudio,
    '-map', '0:v',
    '-map', '[aout]',
    '-r', String(masterFps),
    '-c:v', 'libx264',
    '-preset', 'medium',
    '-crf', '16',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-movflags', '+faststart',
    '-shortest',
    outMp4,
  ],
  { stdio: 'inherit' }
);

// Build 8-frame visual QC sheet
const defaultPicks = [1, 45, 80, 105, 107, 155, 180, 205];
const pickFrames = (picksArg ? picksArg.split(',').map(Number) : defaultPicks).filter((n) => n >= 1 && n <= totalFrames);
const sheetArgs = ['-y', '-loglevel', 'error'];
for (const idx of pickFrames) {
  sheetArgs.push('-i', path.join(framesDir, `frame_${String(idx).padStart(4, '0')}.png`));
}
const scales = pickFrames.map((_, i) => `[${i}:v]scale=480:270[v${i}]`).join(';');
const stackIn = pickFrames.map((_, i) => `[v${i}]`).join('');
const layout = '0_0|w0_0|w0+w1_0|w0+w1+w2_0|0_h0|w0_h0|w0+w1_h0|w0+w1+w2_h0';
sheetArgs.push('-filter_complex', `${scales};${stackIn}xstack=inputs=8:layout=${layout}[out]`, '-map', '[out]', '-q:v', '3', outSheet);
execFileSync(ffmpeg, sheetArgs, { stdio: 'inherit' });

console.log(`MUX READY: ${outMp4} (${fs.statSync(outMp4).size} bytes)`);
console.log(`QC SHEET:  ${outSheet} (${fs.statSync(outSheet).size} bytes)`);
