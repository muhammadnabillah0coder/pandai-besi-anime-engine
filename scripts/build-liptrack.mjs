/**
 * Generates exact 24fps discrete mouth viseme track (0=closed, 1=half, 2=open)
 * directly from a 16-bit PCM WAV file and writes it into shots/act5-pilot.shotlist.json.
 */

import fs from 'node:fs';
import path from 'node:path';

export function wavToDiscreteLipTrack(wavPath, totalFrames, fps = 24) {
  const buf = fs.readFileSync(wavPath);
  // Locate 'fmt ' and 'data' chunks cleanly
  let offset = 12;
  let sampleRate = 48000;
  let channels = 1;
  let dataStart = 44;
  let dataSize = buf.length - 44;

  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === 'fmt ') {
      channels = buf.readUInt16LE(offset + 10);
      sampleRate = buf.readUInt32LE(offset + 12);
    } else if (id === 'data') {
      dataStart = offset + 8;
      dataSize = size;
      break;
    }
    offset += 8 + size + (size % 2);
  }

  const samplesPerFrame = Math.floor(sampleRate / fps);
  const bytesPerSample = 2 * channels;
  const track = [];

  for (let f = 0; f < totalFrames; f++) {
    const startByte = dataStart + f * samplesPerFrame * bytesPerSample;
    const endByte = Math.min(dataStart + dataSize, startByte + samplesPerFrame * bytesPerSample);
    if (startByte >= endByte) {
      track.push(0);
      continue;
    }
    let sumSq = 0;
    let count = 0;
    for (let b = startByte; b + 1 < endByte; b += bytesPerSample) {
      const s = buf.readInt16LE(b) / 32768;
      sumSq += s * s;
      count++;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    if (rms > 0.085) track.push(2);
    else if (rms > 0.022) track.push(1);
    else track.push(0);
  }
  return track;
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('build-liptrack.mjs')) {
  const shotlistPath = path.resolve('shots/act5-pilot.shotlist.json');
  const data = JSON.parse(fs.readFileSync(shotlistPath, 'utf8'));
  for (const shot of data.shots) {
    if (shot.audioVoice && fs.existsSync(path.resolve(shot.audioVoice))) {
      shot.lipTrack = wavToDiscreteLipTrack(path.resolve(shot.audioVoice), shot.totalFrames, data.masterFps || 24);
      console.log(`Updated lipTrack for Cut ${shot.cut}: ${shot.lipTrack.length} frames (open=${shot.lipTrack.filter((v) => v === 2).length}, half=${shot.lipTrack.filter((v) => v === 1).length})`);
    }
  }
  fs.writeFileSync(shotlistPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}
