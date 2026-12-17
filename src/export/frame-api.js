/**
 * Exposes deterministic frame rendering hooks on `window` for Playwright headless rendering.
 */

export function attachFrameApi(engine) {
  window.__shotlist = engine.shotlist;
  window.__renderFrame = (cutId, frameIndex) => {
    return engine.renderFrame(cutId, frameIndex);
  };
  window.__engineReady = true;
}
