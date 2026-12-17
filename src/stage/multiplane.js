/**
 * Multi-Plane 2.5D Bijutsu Stage (Blueprint §5.1 + Satsuei BOOK/Depth):
 * - Places painterly background layers along Z (-6m sky, -2m midground, +1.8m foreground).
 * - Optional depthUrl applies smooth vertex displacement along Z so PAN/T.U./Tebure
 *   camera moves create true 3D depth parallax on walls, pillars, and ground planes.
 * - Never receives cel outline pass or lighting distortion (toneMapped: false).
 */

import * as THREE from 'three';

async function loadSRGBTexture(loader, url, repeatClamp = true) {
  const tex = await loader.loadAsync(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  if (repeatClamp) {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  return tex;
}

async function loadDepthTexture(loader, url) {
  const tex = await loader.loadAsync(url);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createDepthDisplacedMaterial(colorTex, depthTex, { depthScale = 1.6, opacity = 1.0, transparent = false } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: colorTex },
      uDepthMap: { value: depthTex },
      uDepthScale: { value: depthScale },
      uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */ `
      uniform sampler2D uDepthMap;
      uniform float uDepthScale;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        float d = texture2D(uDepthMap, uv).r;
        vec3 displaced = position + vec3(0.0, 0.0, (d - 0.35) * uDepthScale);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        vec4 col = texture2D(uMap, vUv);
        gl_FragColor = vec4(col.rgb, col.a * uOpacity);
      }
    `,
    transparent,
    depthWrite: !transparent,
    toneMapped: false,
  });
}

export async function createBijutsuStage(layerSpecs = []) {
  const group = new THREE.Group();
  group.name = 'Bijutsu_Stage';
  const loader = new THREE.TextureLoader();

  for (const spec of layerSpecs) {
    const tex = await loadSRGBTexture(loader, spec.url);
    let mat;
    let geom;
    if (spec.depthUrl) {
      const depthTex = await loadDepthTexture(loader, spec.depthUrl);
      geom = new THREE.PlaneGeometry(spec.width, spec.height, 64, 36);
      mat = createDepthDisplacedMaterial(tex, depthTex, {
        depthScale: spec.depthScale ?? 1.5,
        opacity: spec.opacity ?? 1.0,
        transparent: Boolean(spec.transparent),
      });
    } else {
      geom = new THREE.PlaneGeometry(spec.width, spec.height);
      mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: Boolean(spec.transparent),
        opacity: spec.opacity ?? 1.0,
        depthWrite: !spec.transparent,
        toneMapped: false,
      });
    }
    const mesh = new THREE.Mesh(geom, mat);
    mesh.name = spec.name || 'bijutsu_layer';
    mesh.position.set(spec.x ?? 0, spec.y ?? 1.4, spec.z ?? -2.0);
    mesh.renderOrder = spec.renderOrder ?? 0;
    group.add(mesh);
  }

  return group;
}
