/**
 * Pure BVH / Mixamo / MediaPipe -> VRM Humanoid Bone Name Mapper.
 * Kept Three.js-free so Vitest can verify bone mapping deterministically.
 */

export const BONE_TO_VRM_MAP = {
  hips: 'hips',
  hip: 'hips',
  pelvis: 'hips',
  mixamorig_hips: 'hips',
  spine: 'spine',
  mixamorig_spine: 'spine',
  spine1: 'chest',
  chest: 'chest',
  mixamorig_spine1: 'chest',
  spine2: 'upperChest',
  upperchest: 'upperChest',
  mixamorig_spine2: 'upperChest',
  neck: 'neck',
  mixamorig_neck: 'neck',
  head: 'head',
  mixamorig_head: 'head',
  leftshoulder: 'leftShoulder',
  mixamorig_leftshoulder: 'leftShoulder',
  leftarm: 'leftUpperArm',
  leftupperarm: 'leftUpperArm',
  mixamorig_leftarm: 'leftUpperArm',
  leftforearm: 'leftLowerArm',
  leftlowerarm: 'leftLowerArm',
  mixamorig_leftforearm: 'leftLowerArm',
  lefthand: 'leftHand',
  mixamorig_lefthand: 'leftHand',
  rightshoulder: 'rightShoulder',
  mixamorig_rightshoulder: 'rightShoulder',
  rightarm: 'rightUpperArm',
  rightupperarm: 'rightUpperArm',
  mixamorig_rightarm: 'rightUpperArm',
  rightforearm: 'rightLowerArm',
  rightlowerarm: 'rightLowerArm',
  mixamorig_rightforearm: 'rightLowerArm',
  righthand: 'rightHand',
  mixamorig_righthand: 'rightHand',
  leftupleg: 'leftUpperLeg',
  leftupperleg: 'leftUpperLeg',
  leftthigh: 'leftUpperLeg',
  mixamorig_leftupleg: 'leftUpperLeg',
  leftleg: 'leftLowerLeg',
  leftlowerleg: 'leftLowerLeg',
  leftshin: 'leftLowerLeg',
  mixamorig_leftleg: 'leftLowerLeg',
  leftfoot: 'leftFoot',
  mixamorig_leftfoot: 'leftFoot',
  rightupleg: 'rightUpperLeg',
  rightupperleg: 'rightUpperLeg',
  rightthigh: 'rightUpperLeg',
  mixamorig_rightupleg: 'rightUpperLeg',
  rightleg: 'rightLowerLeg',
  rightlowerleg: 'rightLowerLeg',
  rightshin: 'rightLowerLeg',
  mixamorig_rightleg: 'rightLowerLeg',
  rightfoot: 'rightFoot',
  mixamorig_rightfoot: 'rightFoot',
};

/** Normalize any BVH/Mixamo/Colab bone name into a canonical lookup key. */
export function normalizeBoneKey(rawName) {
  return String(rawName || '')
    .trim()
    .toLowerCase()
    .replace(/^mixamorig:/, 'mixamorig_')
    .replace(/[\s\-.:]+/g, '');
}

/** Resolve a raw bone name to a VRM humanoid bone name (or null if unmapped). */
export function mapBoneNameToVrm(rawName) {
  const key = normalizeBoneKey(rawName);
  if (BONE_TO_VRM_MAP[key]) return BONE_TO_VRM_MAP[key];
  const noPrefix = key.replace(/^mixamorig_?/, '');
  return BONE_TO_VRM_MAP[noPrefix] || null;
}

/**
 * Retarget a list of animation track names from BVH/Mixamo to target VRM node names.
 * `vrmNodeMap` maps VRM humanoid bone name -> actual Three.js Object3D node name.
 */
export function retargetTrackName(trackName, vrmNodeMap) {
  const dotIdx = trackName.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const bonePart = trackName.slice(0, dotIdx).replace(/^\.bones\[(.*)\]$/, '$1');
  const propPart = trackName.slice(dotIdx + 1);
  if (propPart !== 'quaternion' && propPart !== 'position') return null;

  const vrmBone = mapBoneNameToVrm(bonePart);
  if (!vrmBone || !vrmNodeMap[vrmBone]) return null;
  // Only preserve root translation on hips to avoid limb stretching
  if (propPart === 'position' && vrmBone !== 'hips') return null;
  return `${vrmNodeMap[vrmBone]}.${propPart}`;
}
