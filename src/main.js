import { createAnimeEngine } from './core/director.js';
import { attachFrameApi } from './export/frame-api.js';
import pilotShotlist from '../shots/act5-pilot.shotlist.json';
import showcaseShotlist from '../shots/ep01-showcase.shotlist.json';
import v2BenchmarkShotlist from '../shots/v2-anime-benchmark.shotlist.json';
import palette from '../bible/palette-tokens.json';
import colorScript from '../bible/color-script.json';

const params = new URLSearchParams(window.location.search);
const isRenderMode = params.get('render') === '1';
const SHOTLISTS = { pilot: pilotShotlist, showcase: showcaseShotlist, v2_anime: v2BenchmarkShotlist };
let activeShotlist = SHOTLISTS[params.get('shotlist')] || v2BenchmarkShotlist;

const appEl = document.getElementById('app');
const canvas = document.getElementById('stage-canvas');
const sidebarEl = document.getElementById('sidebar');
const shotlistSelect = document.getElementById('shotlist-select');
const cutSelect = document.getElementById('cut-select');
const scrubber = document.getElementById('frame-scrubber');
const frameLabel = document.getElementById('frame-label');
const metaLabel = document.getElementById('meta-label');
const btnPlay = document.getElementById('btn-play');
const btnPrev = document.getElementById('btn-prev');
const btnNext = document.getElementById('btn-next');
const vrmDropzone = document.getElementById('vrm-dropzone');
const vrmStatus = document.getElementById('vrm-status');

async function boot() {
  if (isRenderMode) {
    document.body.classList.add('render-mode');
    if (sidebarEl) sidebarEl.style.display = 'none';
  }

  const renderW = isRenderMode ? activeShotlist.masterResolution[0] : 1280;
  const renderH = isRenderMode ? activeShotlist.masterResolution[1] : 720;

  const engine = await createAnimeEngine({
    canvas,
    width: renderW,
    height: renderH,
    shotlist: activeShotlist,
    palette,
    colorScript,
    assetBase: './',
  });

  attachFrameApi(engine);

  let activeCutIdx = 0;
  let activeFrame = 0;
  let playing = false;
  let playHandle = null;

  function currentShot() {
    return activeShotlist.shots[activeCutIdx];
  }

  function populateCuts() {
    if (!cutSelect) return;
    cutSelect.innerHTML = '';
    activeShotlist.shots.forEach((s, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      const st = s.stage ? ` · ${s.stage}` : '';
      opt.textContent = `Cut ${s.cut}${st} (${s.durationSec}s, ${s.charFps}fps${s.isSakuga ? ' ★' : ''})`;
      cutSelect.appendChild(opt);
    });
  }

  function activeMasterFps() {
    return activeShotlist.masterFps || 24;
  }

  function updatePlayButtonLabel() {
    if (!btnPlay) return;
    btnPlay.textContent = playing ? 'Pause' : `Play ${activeMasterFps()}fps`;
  }

  function drawCurrent() {
    const shot = currentShot();
    const res = engine.renderFrame(shot.cut, activeFrame);
    if (!isRenderMode && frameLabel && metaLabel && scrubber) {
      scrubber.max = String(shot.totalFrames - 1);
      scrubber.value = String(activeFrame);
      frameLabel.textContent = `Cut ${shot.cut} — Frame ${activeFrame}/${shot.totalFrames - 1} (${res.tCam.toFixed(2)}s)`;
      metaLabel.textContent = `Stage ${shot.stage || 'plaza'} | ${activeMasterFps()}fps | FOV ${shot.fov}° | charFps ${shot.charFps}${shot.isSakuga ? ' | SAKUGA' : ''}`;
    }
  }

  if (!isRenderMode && shotlistSelect) {
    const matchKey = Object.entries(SHOTLISTS).find(([, v]) => v === activeShotlist)?.[0] || 'v2_anime';
    shotlistSelect.value = matchKey;
    shotlistSelect.addEventListener('change', async () => {
      if (playing) {
        playing = false;
        clearInterval(playHandle);
      }
      const next = SHOTLISTS[shotlistSelect.value] || pilotShotlist;
      activeShotlist = next;
      await engine.setShotlist(next);
      window.__shotlist = engine.shotlist;
      activeCutIdx = 0;
      activeFrame = 0;
      populateCuts();
      updatePlayButtonLabel();
      drawCurrent();
    });
  }

  if (!isRenderMode && cutSelect) {
    populateCuts();

    cutSelect.addEventListener('change', () => {
      activeCutIdx = Number(cutSelect.value);
      activeFrame = 0;
      drawCurrent();
    });

    scrubber.addEventListener('input', () => {
      activeFrame = Number(scrubber.value);
      drawCurrent();
    });

    btnPrev.addEventListener('click', () => {
      activeFrame = Math.max(0, activeFrame - 1);
      drawCurrent();
    });

    btnNext.addEventListener('click', () => {
      activeFrame = Math.min(currentShot().totalFrames - 1, activeFrame + 1);
      drawCurrent();
    });

    btnPlay.addEventListener('click', () => {
      playing = !playing;
      updatePlayButtonLabel();
      if (!playing) {
        clearInterval(playHandle);
        return;
      }
      playHandle = setInterval(() => {
        activeFrame += 1;
        if (activeFrame >= currentShot().totalFrames) {
          activeCutIdx = (activeCutIdx + 1) % activeShotlist.shots.length;
          cutSelect.value = String(activeCutIdx);
          activeFrame = 0;
        }
        drawCurrent();
      }, 1000 / activeMasterFps());
    });
    updatePlayButtonLabel();
  }

  if (!isRenderMode && vrmDropzone) {
    ['dragenter', 'dragover'].forEach((ev) =>
      vrmDropzone.addEventListener(ev, (e) => {
        e.preventDefault();
        vrmDropzone.style.borderColor = '#f59e0b';
      })
    );
    ['dragleave', 'drop'].forEach((ev) =>
      vrmDropzone.addEventListener(ev, (e) => {
        e.preventDefault();
        vrmDropzone.style.borderColor = '';
      })
    );
    vrmDropzone.addEventListener('drop', async (e) => {
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      const url = URL.createObjectURL(file);
      const lower = file.name.toLowerCase();
      try {
        if (lower.endsWith('.vrm')) {
          vrmStatus.textContent = `Memuat VRM ${file.name}...`;
          const actor = await engine.setVrmActor(url);
          actor.forceActive = true;
          vrmStatus.textContent = `VRM aktif: ${file.name} (drop .bvh untuk gerak!)`;
          drawCurrent();
        } else if (lower.endsWith('.bvh')) {
          vrmStatus.textContent = `Retarget BVH ${file.name}...`;
          const info = await engine.setVrmMotion(url);
          vrmStatus.textContent = `BVH aktif: ${file.name} (${info.trackCount} track, ${info.duration.toFixed(1)}s)`;
          drawCurrent();
        } else {
          vrmStatus.textContent = 'Format didukung: .vrm atau .bvh';
        }
      } catch (err) {
        vrmStatus.textContent = `Error: ${err.message}`;
      }
    });
  }

  drawCurrent();
  if (appEl) appEl.dataset.ready = 'true';
}

boot();
