/**
 * Multi-Plane 2.5D Bijutsu Stage (Blueprint §5.1):
 * - Places painterly background layers along Z (-6m sky, -1.5m midground, +1.8m foreground).
 * - Never receives cel outline pass or lighting distortion (MeshBasicMaterial, toneMapped: false).
 */

import * as THREE from 'three';

async function loadSRGBTexture(loader, url) {
  const tex = await loader.loadAsync(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

export async function createBijutsuStage(layerSpecs = []) {
  const group = new THREE.Group();
  group.name = 'Bijutsu_Stage';
  const loader = new THREE.TextureLoader();

  for (const spec of layerSpecs) {
    const tex = await loadSRGBTexture(loader, spec.url);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: Boolean(spec.transparent),
      opacity: spec.opacity ?? 1.0,
      depthWrite: !spec.transparent,
      toneMapped: false,
    });
    const geom = new THREE.PlaneGeometry(spec.width, spec.height);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.name = spec.name || 'bijutsu_layer';
    mesh.position.set(spec.x ?? 0, spec.y ?? 1.4, spec.z ?? -2.0);
    mesh.renderOrder = spec.renderOrder ?? 0;
    group.add(mesh);
  }

  return group;
}
