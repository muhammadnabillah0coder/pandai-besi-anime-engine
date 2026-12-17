/**
 * Satsuei Compositor Pipeline (Blueprint §5.5):
 * 1. RenderPass
 * 2. UnrealBloomPass (Para-Glow soft celuloid diffusion: threshold 0.82, strength 0.22)
 * 3. SatsueiFinishPass: Color-Script atmospheric tint, seeded film grain (0.024),
 *    subtle vignette, and 2-frame high-contrast Impact Flash.
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const SatsueiFinishShader = {
  uniforms: {
    tDiffuse: { value: null },
    uAmbientTint: { value: new THREE.Color('#52433B') },
    uTintStrength: { value: 0.12 },
    uGrainAmount: { value: 0.024 },
    uVignette: { value: 0.18 },
    uFrameSeed: { value: 0.0 },
    uFlashStrength: { value: 0.0 },
    uFlashColor: { value: new THREE.Color('#FFE8B0') },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec3 uAmbientTint;
    uniform float uTintStrength;
    uniform float uGrainAmount;
    uniform float uVignette;
    uniform float uFrameSeed;
    uniform float uFlashStrength;
    uniform vec3 uFlashColor;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;

      // 1. Scene Color Matching (soft atmospheric tint unification)
      vec3 tinted = mix(col, col * uAmbientTint * 1.45 + uAmbientTint * 0.15, uTintStrength);
      col = tinted;

      // 2. Impact Flash (2-frame sakuga contrast & warm golden-white burst)
      if (uFlashStrength > 0.001) {
        col = (col - 0.5) * (1.0 + uFlashStrength * 0.65) + 0.5;
        col = mix(col, col + uFlashColor * 0.85, uFlashStrength);
      }

      // 3. Subtle Anime Film Vignette
      vec2 centered = vUv - 0.5;
      float dist = length(centered);
      col *= 1.0 - smoothstep(0.45, 0.92, dist) * uVignette;

      // 4. Deterministic Film Grain (driven strictly by uFrameSeed = frameIndex)
      float g = (hash12(vUv * 1024.0 + vec2(uFrameSeed * 17.3, uFrameSeed * 31.7)) - 0.5) * uGrainAmount;
      col = clamp(col + g, 0.0, 1.0);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export function createSatsueiComposer(renderer, scene, camera, width, height) {
  const composer = new EffectComposer(renderer);
  composer.setSize(width, height);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.22, 0.55, 0.82);
  composer.addPass(bloomPass);

  const finishPass = new ShaderPass(SatsueiFinishShader);
  composer.addPass(finishPass);

  return {
    composer,
    bloomPass,
    finishPass,
    applyColorPreset(preset = {}) {
      if (preset.ambientTint) finishPass.uniforms.uAmbientTint.value.set(preset.ambientTint);
      if (preset.tintStrength !== undefined) finishPass.uniforms.uTintStrength.value = preset.tintStrength;
      if (preset.grainAmount !== undefined) finishPass.uniforms.uGrainAmount.value = preset.grainAmount;
      if (preset.vignetteStrength !== undefined) finishPass.uniforms.uVignette.value = preset.vignetteStrength;
      if (preset.bloomThreshold !== undefined) bloomPass.threshold = preset.bloomThreshold;
      if (preset.bloomStrength !== undefined) bloomPass.strength = preset.bloomStrength;
      if (preset.bloomRadius !== undefined) bloomPass.radius = preset.bloomRadius;
    },
    setFrameEffects(frameIndex, flashStrength = 0) {
      finishPass.uniforms.uFrameSeed.value = frameIndex;
      finishPass.uniforms.uFlashStrength.value = flashStrength;
    },
    resize(w, h) {
      composer.setSize(w, h);
      bloomPass.setSize(w, h);
    },
  };
}
