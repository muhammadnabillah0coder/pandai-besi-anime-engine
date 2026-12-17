/**
 * Custom GLSL Shiage 2-Tone Hue-Shifted Cel Shader (Blueprint §5.3):
 * - Separate base & hue-shifted shadow palette colors (never black multiply).
 * - Optional spherical head normal flattening (uIsFace + uHeadCenter).
 * - Crisp quantized anime rim lighting on light-facing Fresnel edge.
 */

import * as THREE from 'three';

const VERTEX_SHADER = /* glsl */ `
  uniform vec3 uHeadCenter;
  varying vec3 vNormalW;
  varying vec3 vHeadSphereNormalW;
  varying vec3 vViewDir;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vHeadSphereNormalW = normalize(worldPos.xyz - uHeadCenter);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uBaseColor;
  uniform vec3 uShadowColor;
  uniform vec3 uRimColor;
  uniform vec3 uLightDir;
  uniform float uThreshold;
  uniform float uIsFace;
  uniform float uHasMap;
  uniform sampler2D uMap;

  varying vec3 vNormalW;
  varying vec3 vHeadSphereNormalW;
  varying vec3 vViewDir;
  varying vec2 vUv;

  void main() {
    vec3 n = normalize(mix(vNormalW, vHeadSphereNormalW, uIsFace * 0.82));
    vec3 v = normalize(vViewDir);
    vec3 l = normalize(uLightDir);

    float ndl = dot(n, l) * 0.5 + 0.5;
    float celMask = smoothstep(uThreshold - 0.015, uThreshold + 0.015, ndl);

    vec3 baseCol = uBaseColor;
    vec3 shadCol = uShadowColor;
    if (uHasMap > 0.5) {
      vec3 texCol = texture2D(uMap, vUv).rgb;
      baseCol *= texCol;
      shadCol *= texCol;
    }

    vec3 color = mix(shadCol, baseCol, celMask);

    float fresnel = 1.0 - max(dot(n, v), 0.0);
    float rimMask = step(0.76, fresnel) * step(uThreshold - 0.10, ndl);
    color = mix(color, uRimColor, rimMask * 0.65);

    gl_FragColor = vec4(color, 1.0);
  }
`;

export function createShiageCelMaterial({
  baseColor = '#616C7E',
  shadowColor = '#353B4C',
  rimColor = '#FFD28E',
  lightDir = [-0.55, 0.68, 0.48],
  threshold = 0.5,
  isFace = false,
  headCenter = [0, 1.5, 0],
  map = null,
} = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: new THREE.Color(baseColor) },
      uShadowColor: { value: new THREE.Color(shadowColor) },
      uRimColor: { value: new THREE.Color(rimColor) },
      uLightDir: { value: new THREE.Vector3(...lightDir).normalize() },
      uThreshold: { value: threshold },
      uIsFace: { value: isFace ? 1.0 : 0.0 },
      uHeadCenter: { value: new THREE.Vector3(...headCenter) },
      uHasMap: { value: map ? 1.0 : 0.0 },
      uMap: { value: map },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    toneMapped: false,
  });
}
