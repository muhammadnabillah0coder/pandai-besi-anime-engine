/**
 * VRM 3D Cel-Rig Actor + Deterministic BVH Motion Player (Opsi 3):
 * - Loads any VRoid Studio .vrm via @pixiv/three-vrm.
 * - Retargets .bvh motion clips (from Colab Video-to-Motion or Mixamo) onto VRM humanoid bones.
 * - Steps AnimationMixer strictly at quantized charTime (8/12/24 fps + hitstop).
 * - Drives discrete 3-state lip-sync (aa/ih/ou) and blink expressions with zero cross-fade.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BVHLoader } from 'three/addons/loaders/BVHLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { attachColoredOutlines } from '../shaders/outline.js';
import { retargetTrackName } from './motion-retarget.js';

function buildVrmNodeMap(vrm) {
  const map = {};
  const humanoid = vrm.humanoid;
  if (!humanoid) return map;
  const boneNames = [
    'hips', 'spine', 'chest', 'upperChest', 'neck', 'head',
    'leftShoulder', 'leftUpperArm', 'leftLowerArm', 'leftHand',
    'rightShoulder', 'rightUpperArm', 'rightLowerArm', 'rightHand',
    'leftUpperLeg', 'leftLowerLeg', 'leftFoot',
    'rightUpperLeg', 'rightLowerLeg', 'rightFoot',
  ];
  for (const name of boneNames) {
    const node = humanoid.getNormalizedBoneNode?.(name) || humanoid.getRawBoneNode?.(name);
    if (node && node.name) map[name] = node.name;
  }
  return map;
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

  const mixer = new THREE.AnimationMixer(vrm.scene);
  const nodeMap = buildVrmNodeMap(vrm);
  let activeAction = null;

  async function loadBvhMotion(url) {
    const bvhLoader = new BVHLoader();
    const result = await bvhLoader.loadAsync(url);
    const tracks = [];
    for (const tr of result.clip.tracks) {
      const mapped = retargetTrackName(tr.name, nodeMap);
      if (!mapped) continue;
      const cloned = tr.clone();
      cloned.name = mapped;
      tracks.push(cloned);
    }
    const retargetedClip = new THREE.AnimationClip(result.clip.name || 'colab_motion', result.clip.duration, tracks);
    mixer.stopAllAction();
    activeAction = mixer.clipAction(retargetedClip);
    activeAction.play();
    return { duration: retargetedClip.duration, trackCount: tracks.length };
  }

  if (bvhUrl) {
    await loadBvhMotion(bvhUrl);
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
    loadBvhMotion,
    seek(tChar, visemeIdx = 0, blinkIdx = 0) {
      if (activeAction) {
        mixer.setTime(tChar);
      } else {
        applyProceduralFallback(tChar);
      }

      const em = vrm.expressionManager;
      if (em) {
        em.setValue('aa', visemeIdx === 2 ? 0.95 : 0);
        em.setValue('ih', visemeIdx === 1 ? 0.75 : 0);
        em.setValue('ou', 0);
        em.setValue('blink', blinkIdx === 2 ? 1.0 : blinkIdx === 1 ? 0.45 : 0);
      }
      vrm.update(1 / 24);
    },
  };
}
