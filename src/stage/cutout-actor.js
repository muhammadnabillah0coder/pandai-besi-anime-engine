/**
 * Layered 2D Cutout Actor (Blueprint §3 + §5.2):
 * - Stacks base body/portrait plane with pixel-aligned discrete mouth (3 states)
 *   and eye-blink (3 states) overlays at zero cross-fade.
 * - Optional sakuga smear overlay mesh toggled strictly on shot.smearFrames.
 */

import * as THREE from 'three';

async function loadAlphaTexture(loader, url) {
  const tex = await loader.loadAsync(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

export async function createCutoutActor({
  name = 'Kaelen_2D',
  baseUrl,
  width = 2.2,
  height = 2.2,
  mouthUrls = null,
  eyeUrls = null,
  smearUrl = null,
}) {
  const loader = new THREE.TextureLoader();
  const root = new THREE.Group();
  root.name = name;

  const baseTex = await loadAlphaTexture(loader, baseUrl);
  const baseMat = new THREE.MeshBasicMaterial({
    map: baseTex,
    transparent: true,
    alphaTest: 0.04,
    depthWrite: true,
    toneMapped: false,
  });
  const baseMesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), baseMat);
  baseMesh.position.y = height * 0.5;
  baseMesh.renderOrder = 10;
  root.add(baseMesh);

  let mouthTextures = null;
  let mouthMat = null;
  if (Array.isArray(mouthUrls) && mouthUrls.length === 3) {
    mouthTextures = await Promise.all(mouthUrls.map((u) => loadAlphaTexture(loader, u)));
    mouthMat = new THREE.MeshBasicMaterial({
      map: mouthTextures[0],
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    const mouthMesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mouthMat);
    mouthMesh.position.set(0, height * 0.5, 0.004);
    mouthMesh.renderOrder = 11;
    root.add(mouthMesh);
  }

  let eyeTextures = null;
  let eyeMat = null;
  if (Array.isArray(eyeUrls) && eyeUrls.length === 3) {
    eyeTextures = await Promise.all(eyeUrls.map((u) => loadAlphaTexture(loader, u)));
    eyeMat = new THREE.MeshBasicMaterial({
      map: eyeTextures[0],
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    const eyeMesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), eyeMat);
    eyeMesh.position.set(0, height * 0.5, 0.008);
    eyeMesh.renderOrder = 12;
    root.add(eyeMesh);
  }

  let smearMesh = null;
  if (smearUrl) {
    const smearTex = await loadAlphaTexture(loader, smearUrl);
    const smearMat = new THREE.MeshBasicMaterial({
      map: smearTex,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    smearMesh = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.45, height * 1.45), smearMat);
    smearMesh.position.set(width * 0.2, height * 0.62, 0.03);
    smearMesh.visible = false;
    smearMesh.renderOrder = 20;
    root.add(smearMesh);
  }

  return {
    root,
    smearMesh,
    setMouth(idx) {
      if (!mouthMat || !mouthTextures) return;
      const clamped = idx === 1 || idx === 2 ? idx : 0;
      if (mouthMat.map !== mouthTextures[clamped]) {
        mouthMat.map = mouthTextures[clamped];
        mouthMat.needsUpdate = true;
      }
    },
    setEye(idx) {
      if (!eyeMat || !eyeTextures) return;
      const clamped = idx === 1 || idx === 2 ? idx : 0;
      if (eyeMat.map !== eyeTextures[clamped]) {
        eyeMat.map = eyeTextures[clamped];
        eyeMat.needsUpdate = true;
      }
    },
    setSmearVisible(visible) {
      if (smearMesh) smearMesh.visible = Boolean(visible);
    },
  };
}
