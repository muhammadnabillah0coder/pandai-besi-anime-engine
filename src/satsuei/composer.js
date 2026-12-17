/**
 * Satsuei Compositor Pipeline v2 (Blueprint §5.5 + Global Anime Photography):
 * 1. RenderPass
 * 2. UnrealBloomPass (Para-Glow soft celluloid diffusion)
 * 3. SatsueiFinishPass v2:
 *    - Chromatic Aberration (subtle optical edge glass dispersion)
 *    - Optical Peripheral Bokeh/Softness (stronger for 85-135mm telephoto intimacy)
 *    - Diagonal Incident Light Shafts (Dezaki / ufotable sunlight & forge rays)
 *    - Color-Script atmospheric tint unification
 *    - B/W High-Contrast Sakuga Impact Frame (uImpactInvert) + Golden Impact Flash
 *    - Seeded Anime Film Grain & Vignette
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
    uGrainAmount: { value: 0.022 },
    uVignette: { value: 0.18 },
    uFrameSeed: { value: 0.0 },
    uFlashStrength: { value: 0.0 },
    uFlashColor: { value: new THREE.Color('#FFE8B0') },
    uChromaAmount: { value: 0.0014 },
    uBokehStrength: { value: 0.0 },
    uIncidentStrength: { value: 0.16 },
    uIncidentAngle: { value: 0.65 },
    uIncidentPos: { value: new THREE.Vector2(0.75, 0.85) },
    uIncidentColor: { value: new THREE.Color('#FFDFA8') },
    uImpactInvert: { value: 0.0 },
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
    uniform float uChromaAmount;
    uniform float uBokehStrength;
    uniform float uIncidentStrength;
    uniform float uIncidentAngle;
    uniform vec2 uIncidentPos;
    uniform vec3 uIncidentColor;
    uniform float uImpactInvert;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);

      // 1. Subtle Optical Chromatic Aberration at lens edges
      vec2 caOffset = centered * uChromaAmount * (0.4 + dist * 1.4);
      float r = texture2D(tDiffuse, vUv + caOffset).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv - caOffset).b;
      vec3 col = vec3(r, g, b);

      // 2. Telephoto / Intimate Peripheral Optical Diffusion (85-135mm DoF feel)
      if (uBokehStrength > 0.001) {
        float blurAmt = smoothstep(0.18, 0.72, dist) * uBokehStrength;
        vec2 px = vec2(0.0018, 0.0032) * (0.5 + blurAmt * 2.5);
        vec3 s1 = texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb;
        vec3 s2 = texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb;
        vec3 s3 = texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb;
        vec3 s4 = texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb;
        vec3 blurCol = (s1 + s2 + s3 + s4) * 0.25;
        col = mix(col, blurCol, clamp(blurAmt, 0.0, 0.75));
      }

      // 3. Diagonal Incident Light Shafts (Dezaki / ufotable volumetric glow)
      if (uIncidentStrength > 0.001) {
        vec2 dir = vec2(cos(uIncidentAngle), sin(uIncidentAngle));
        vec2 ortho = vec2(-dir.y, dir.x);
        float proj = dot(vUv - uIncidentPos, ortho);
        float along = dot(vUv - uIncidentPos, -dir);
        float shaft = exp(-proj * proj * 14.0) * smoothstep(-0.15, 0.95, along + 0.5);
        float streaks = 0.72 + 0.28 * sin(proj * 34.0 + uFrameSeed * 0.04);
        col += uIncidentColor * shaft * streaks * uIncidentStrength;
      }

      // 4. Scene Color Matching (soft atmospheric tint unification)
      col = mix(col, col * uAmbientTint * 1.45 + uAmbientTint * 0.15, uTintStrength);

      // 5. Sakuga B/W Impact Frame (1-2 frame stark monochrome invert punch)
      if (uImpactInvert > 0.5) {
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        float bw = step(0.36, lum);
        col = vec3(1.0 - bw * 0.92);
      }

      // 6. Impact Flash (2-frame sakuga contrast & warm golden-white burst)
      if (uFlashStrength > 0.001) {
        col = (col - 0.5) * (1.0 + uFlashStrength * 0.65) + 0.5;
        col = mix(col, col + uFlashColor * 0.85, uFlashStrength);
      }

      // 7. Subtle Anime Film Vignette
      col *= 1.0 - smoothstep(0.45, 0.94, dist) * uVignette;

      // 8. Deterministic Film Grain (driven strictly by uFrameSeed = frameIndex)
      float grain = (hash12(vUv * 1024.0 + vec2(uFrameSeed * 17.3, uFrameSeed * 31.7)) - 0.5) * uGrainAmount;
      col = clamp(col + grain, 0.0, 1.0);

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
    applyColorPreset(preset = {}, satsueiSpec = {}) {
      const u = finishPass.uniforms;
      if (preset.ambientTint) u.uAmbientTint.value.set(preset.ambientTint);
      if (preset.tintStrength !== undefined) u.uTintStrength.value = preset.tintStrength;
      if (preset.grainAmount !== undefined) u.uGrainAmount.value = preset.grainAmount;
      if (preset.vignetteStrength !== undefined) u.uVignette.value = preset.vignetteStrength;
      if (preset.bloomThreshold !== undefined) bloomPass.threshold = preset.bloomThreshold;
      if (preset.bloomStrength !== undefined) bloomPass.strength = preset.bloomStrength;
      if (preset.bloomRadius !== undefined) bloomPass.radius = preset.bloomRadius;

      u.uChromaAmount.value = satsueiSpec.chroma ?? 0.0012;
      u.uBokehStrength.value = satsueiSpec.bokeh ?? 0.0;
      u.uIncidentStrength.value = satsueiSpec.incidentStrength ?? 0.12;
      u.uIncidentAngle.value = satsueiSpec.incidentAngle ?? 0.65;
      if (satsueiSpec.incidentPos) u.uIncidentPos.value.set(satsueiSpec.incidentPos[0], satsueiSpec.incidentPos[1]);
      else u.uIncidentPos.value.set(0.75, 0.85);
      u.uIncidentColor.value.set(satsueiSpec.incidentColor || '#FFDFA8');
    },
    setFrameEffects(frameIndex, flashStrength = 0, impactInvert = false) {
      finishPass.uniforms.uFrameSeed.value = frameIndex;
      finishPass.uniforms.uFlashStrength.value = flashStrength;
      finishPass.uniforms.uImpactInvert.value = impactInvert ? 1.0 : 0.0;
    },
    resize(w, h) {
      composer.setSize(w, h);
      bloomPass.setSize(w, h);
    },
  };
}
