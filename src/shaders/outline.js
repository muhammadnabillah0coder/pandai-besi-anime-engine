/**
 * Colored Inverted Hull Outline Shader (Blueprint §5.4):
 * - Uses adaptive colored ink (#2C201D skin / #262936 costume & armor), never pure #000000.
 * - Supports optional vertex color red channel weighting for tapered anime ink lines.
 */

import * as THREE from 'three';

const OUTLINE_VERT = /* glsl */ `
  uniform float uThickness;
  uniform float uUseVertexWeight;
  attribute vec3 color;

  void main() {
    float weight = uUseVertexWeight > 0.5 ? max(0.15, color.r) : 1.0;
    vec3 displaced = position + normalize(normal) * (uThickness * weight);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

const OUTLINE_FRAG = /* glsl */ `
  uniform vec3 uLineColor;

  void main() {
    gl_FragColor = vec4(uLineColor, 1.0);
  }
`;

export function createOutlineMaterial({
  lineColor = '#262936',
  thickness = 0.022,
  hasVertexColor = false,
} = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uLineColor: { value: new THREE.Color(lineColor) },
      uThickness: { value: thickness },
      uUseVertexWeight: { value: hasVertexColor ? 1.0 : 0.0 },
    },
    vertexShader: OUTLINE_VERT,
    fragmentShader: OUTLINE_FRAG,
    side: THREE.BackSide,
    toneMapped: false,
  });
}

/** Attach inverted-hull outline children to every mesh in an Object3D hierarchy. */
export function attachColoredOutlines(root, options = {}) {
  const added = [];
  root.traverse((child) => {
    if (!child.isMesh || child.userData.isOutline) return;
    const hasVC = Boolean(child.geometry?.attributes?.color);
    const mat = createOutlineMaterial({ ...options, hasVertexColor: hasVC });
    const hull = new THREE.Mesh(child.geometry, mat);
    hull.name = `${child.name || 'mesh'}_outline`;
    hull.userData.isOutline = true;
    child.add(hull);
    added.push(hull);
  });
  return added;
}
