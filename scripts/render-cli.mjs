/**
 * Deterministic Headless Chromium Frame Renderer (Playwright + SwiftShader WebGL).
 * Serves dist/ via an in-process HTTP server, steps every cut frame-by-frame via
 * window.__renderFrame(cutId, frameIndex), saves PNG sequence to frames/, and verifies
 * frame determinism via SHA-256 hash checks.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.vrm': 'model/gltf-binary',
  '.wav': 'audio/wav',
};

function startStaticServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      const rel = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
      const fullPath = path.resolve(rootDir, rel);
      if (!fullPath.startsWith(path.resolve(rootDir)) || !fs.existsSync(fullPath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(fullPath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, port });
    });
  });
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function getArg(name, fallback = null) {
  const idx = process.argv.indexOf(name);
  return idx >= 0 && idx + 1 < process.argv.length ? process.argv[idx + 1] : fallback;
}

async function main() {
  const args = process.argv.slice(2);
  const checkDeterminism = args.includes('--verify-determinism');
  const shotlistName = getArg('--shotlist', 'pilot');
  const framesDir = path.resolve(getArg('--framesDir', 'frames'));
  const distDir = path.resolve('dist');
  fs.mkdirSync(framesDir, { recursive: true });
  for (const f of fs.readdirSync(framesDir)) {
    if (f.endsWith('.png')) fs.unlinkSync(path.join(framesDir, f));
  }

  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error('dist/index.html missing. Run `npm run build` first.');
  }

  const { server, port } = await startStaticServer(distDir);
  const browser = await chromium.launch({
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--no-sandbox',
    ],
  });

  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    page.on('pageerror', (err) => {
      console.error('PAGE ERROR:', err);
      process.exitCode = 1;
    });

    await page.goto(`http://127.0.0.1:${port}/index.html?render=1&shotlist=${encodeURIComponent(shotlistName)}`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__engineReady === true, { timeout: 60000 });

    const shotlist = await page.evaluate(() => window.__shotlist);
    const canvasLocator = page.locator('#stage-canvas');

    const detTargets = [
      { cut: shotlist.shots[0].cut, f: 0 },
      { cut: shotlist.shots[shotlist.shots.length - 1].cut, f: Math.min(20, shotlist.shots[shotlist.shots.length - 1].totalFrames - 1) },
    ];
    const detKeys = new Set(detTargets.map((d) => `${d.cut}:${d.f}`));

    let globalFrame = 1;
    const sampleHashes = {};
    const t0 = Date.now();

    for (const shot of shotlist.shots) {
      console.log(`Rendering Cut ${shot.cut} (${shot.totalFrames} frames @ FOV ${shot.fov}°, charFps ${shot.charFps})...`);
      for (let f = 0; f < shot.totalFrames; f++) {
        await page.evaluate(({ c, idx }) => window.__renderFrame(c, idx), { c: shot.cut, idx: f });
        const png = await canvasLocator.screenshot({ type: 'png' });
        const outName = `frame_${String(globalFrame).padStart(4, '0')}.png`;
        fs.writeFileSync(path.join(framesDir, outName), png);

        if (detKeys.has(`${shot.cut}:${f}`)) {
          sampleHashes[`cut${shot.cut}_f${f}`] = sha256(png);
        }
        globalFrame++;
      }
    }

    const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);
    console.log(`Rendered ${globalFrame - 1} frames in ${elapsedSec}s (${((Date.now() - t0) / (globalFrame - 1)).toFixed(0)} ms/frame)`);
    console.log('Sample frame hashes:', JSON.stringify(sampleHashes));

    if (checkDeterminism) {
      console.log(`Verifying determinism on ${detTargets.length} key frames...`);
      for (const { cut, f } of detTargets) {
        await page.evaluate(({ c, idx }) => window.__renderFrame(c, idx), { c: cut, idx: f });
        const png2 = await canvasLocator.screenshot({ type: 'png' });
        const h2 = sha256(png2);
        const key = `cut${cut}_f${f}`;
        if (h2 !== sampleHashes[key]) {
          throw new Error(`DETERMINISM FAILURE on ${key}: ${sampleHashes[key]} !== ${h2}`);
        }
      }
      console.log(`DETERMINISM VERIFIED: ${detTargets.length}/${detTargets.length} key frame SHA-256 hashes matched identically!`);
    }
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
