/**
 * VRM 3D Cel-Rig Actor + Stateless Deterministic BVH Retargeting (Khara 3DLO Style):
 * - Loads any VRoid / Blender .vrm via @pixiv/three-vrm (MToon anime shading + SpringBone physics).
 * - Evaluates retargeted BVH KeyframeTracks via pure interpolants (zero AnimationMixer drift / no T-pose at f=0).
 * - Supports VRM hand sockets (rightHand / leftHand) for weapons/shields + discrete expressions & eye blink.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BVHLoader } from 'three/addons/loaders/BVHLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { createShiageCelMaterial } from '../shaders/shiage-cel.js';
import { attachColoredOutlines } from '../shaders/outline.js';
import { retargetTrackName } from './motion-retarget.js';

function buildVrmNodeMap(vrm) {
  const map = {};
  const byNodeName = new Map();
  const humanoid = vrm.humanoid;
  if (!humanoid) return { map, byNodeName };
  const boneNames = [
    'hips', 'spine', 'chest', 'upperChest', 'neck', 'head',
    'leftShoulder', 'leftUpperArm', 'leftLowerArm', 'leftHand',
    'rightShoulder', 'rightUpperArm', 'rightLowerArm', 'rightHand',
    'leftUpperLeg', 'leftLowerLeg', 'leftFoot',
    'rightUpperLeg', 'rightLowerLeg', 'rightFoot',
  ];
  for (const name of boneNames) {
    const node = humanoid.getNormalizedBoneNode?.(name) || humanoid.getRawBoneNode?.(name);
    if (node && node.name) {
      map[name] = node.name;
      byNodeName.set(node.name, node);
    }
  }
  return { map, byNodeName };
}

export async function createVrmActor({
  vrmUrl,
  bvhUrl = null,
  outlineColor = '#262936',
  outlineThickness = 0.004,
}) {
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));
  const gltf = await loader.loadAsync(vrmUrl);
  const vrm = gltf.userData.vrm;
  if (!vrm) throw new Error('Loaded file does not contain valid VRM data.');

  VRMUtils.removeUnnecessaryVertices(gltf.scene);
  VRMUtils.removeUnnecessaryJoints(gltf.scene);
  VRMUtils.rotateVRM0(vrm);

  attachColoredOutlines(vrm.scene, { lineColor: outlineColor, thickness: outlineThickness });

  const { map: nodeMap, byNodeName } = buildVrmNodeMap(vrm);
  const restPose = [...byNodeName.values()].map((node) => ({
    node,
    pos: node.position.clone(),
    quat: node.quaternion.clone(),
    scale: node.scale.clone(),
  }));

  function resetHumanoidPose() {
    for (const r of restPose) {
      r.node.position.copy(r.pos);
      r.node.quaternion.copy(r.quat);
      r.node.scale.copy(r.scale);
    }
  }

  const bvhLoader = new BVHLoader();
  const clipCache = new Map();
  let activeEntry = null;

  function compileRetargetedBvh(clip) {
    const evaluators = [];
    for (const tr of clip.tracks) {
      const mapped = retargetTrackName(tr.name, nodeMap);
      if (!mapped) continue;
      const dotIdx = mapped.lastIndexOf('.');
      const targetName = mapped.slice(0, dotIdx);
      const prop = mapped.slice(dotIdx + 1);
      const node = byNodeName.get(targetName);
      if (!node) continue;
      evaluators.push({ node, prop, interpolant: tr.createInterpolant() });
    }
    return { duration: clip.duration, evaluators };
  }

  async function preloadMotion(url) {
    if (!url || clipCache.has(url)) return clipCache.get(url);
    const result = await bvhLoader.loadAsync(url);
    const compiled = compileRetargetedBvh(result.clip);
    clipCache.set(url, compiled);
    return compiled;
  }

  async function loadBvhMotion(url) {
    const compiled = await preloadMotion(url);
    if (compiled) {
      resetHumanoidPose();
      activeEntry = compiled;
    }
    return { duration: compiled?.duration || 0, trackCount: compiled?.evaluators?.length || 0 };
  }

  function setMotionSync(url) {
    const compiled = clipCache.get(url);
    if (compiled && compiled !== activeEntry) {
      resetHumanoidPose();
      activeEntry = compiled;
    }
  }

  if (bvhUrl) {
    await loadBvhMotion(bvhUrl);
  }

  const handSockets = new Map();
  async function attachHandProp(side, glbUrl, {
    baseColor = '#7B8596',
    shadowColor = '#3C4352',
    rimColor = '#FFD28E',
    pos = [0, 0, 0],
    rot = [0, 0, 0],
    scale = 1.0,
  } = {}) {
    const boneName = side === 'left' ? 'leftHand' : 'rightHand';
    const handNode = vrm.humanoid?.getNormalizedBoneNode?.(boneName) || vrm.humanoid?.getRawBoneNode?.(boneName);
    if (!handNode) return null;
    if (handSockets.has(side)) {
      handNode.remove(handSockets.get(side));
    }
    const propGltf = await new GLTFLoader().loadAsync(glbUrl);
    const mat = createShiageCelMaterial({ baseColor, shadowColor, rimColor, threshold: 0.45 });
    propGltf.scene.traverse((child) => {
      if (!child.isMesh) return;
      if (!child.geometry.attributes.normal) child.geometry.computeVertexNormals();
      child.material = mat;
    });
    attachColoredOutlines(propGltf.scene, { lineColor: outlineColor, thickness: 0.012 });
    const wrapper = new THREE.Group();
    wrapper.name = `VRM_${side}HandProp`;
    wrapper.position.set(...pos);
    wrapper.rotation.set(...rot);
    wrapper.scale.setScalar(scale);
    wrapper.add(propGltf.scene);
    handNode.add(wrapper);
    handSockets.set(side, wrapper);
    return wrapper;
  }

  function applyProceduralFallback(tChar) {
    const rArm = vrm.humanoid?.getNormalizedBoneNode?.('rightUpperArm');
    const lArm = vrm.humanoid?.getNormalizedBoneNode?.('leftUpperArm');
    const spine = vrm.humanoid?.getNormalizedBoneNode?.('spine');
    if (rArm) rArm.rotation.z = -1.1 + Math.sin(tChar * 3.5) * 0.25;
    if (lArm) lArm.rotation.z = 1.1 - Math.sin(tChar * 3.5) * 0.15;
    if (spine) spine.rotation.x = Math.sin(tChar * 2.0) * 0.04;
  }

  return {
    vrm,
    root: vrm.scene,
    preloadMotion,
    setMotionSync,
    loadBvhMotion,
    attachHandProp,
    setSocketVisible(side, visible) {
      const s = handSockets.get(side);
      if (s) s.visible = Boolean(visible);
    },
    seek(tChar, visemeIdx = 0, blinkIdx = 0, expression = null) {
      resetHumanoidPose();
      if (activeEntry && activeEntry.evaluators.length > 0) {
        const wrapped = activeEntry.duration > 0 ? tChar % activeEntry.duration : 0;
        for (const ev of activeEntry.evaluators) {
          const val = ev.interpolant.evaluate(wrapped);
          if (ev.prop === 'position') {
            ev.node.position.set(val[0], val[1], val[2]);
          } else {
            ev.node.quaternion.set(val[0], val[1], val[2], val[3]);
          }
        }
      } else {
        applyProceduralFallback(tChar);
      }

      const em = vrm.expressionManager;
      if (em) {
        em.setValue('aa', visemeIdx === 2 ? 0.95 : 0);
        em.setValue('ih', visemeIdx === 1 ? 0.75 : 0);
        em.setValue('ou', 0);
        em.setValue('blink', blinkIdx === 2 ? 1.0 : blinkIdx === 1 ? 0.45 : 0);
        for (const mood of ['angry', 'happy', 'sad', 'surprised']) {
          em.setValue(mood, expression === mood ? 0.85 : 0);
        }
      }
      // Deterministic spring-bone reset + single step so hair/cloth never drifts across re-renders
      vrm.springBoneManager?.reset?.();
      vrm.update(1 / 24);
      vrm.scene.updateMatrixWorld(true);
    },
  };
}
