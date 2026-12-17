import { describe, expect, it } from 'vitest';
import { mapBoneNameToVrm, normalizeBoneKey, retargetTrackName } from '../src/stage/motion-retarget.js';

describe('VRM / BVH motion retargeting', () => {
  it('normalizes Mixamo and standard BVH bone names into VRM humanoid names', () => {
    expect(normalizeBoneKey('mixamorig:RightForeArm')).toBe('mixamorig_rightforearm');
    expect(mapBoneNameToVrm('mixamorig:RightForeArm')).toBe('rightLowerArm');
    expect(mapBoneNameToVrm('LeftUpLeg')).toBe('leftUpperLeg');
    expect(mapBoneNameToVrm('Hips')).toBe('hips');
    expect(mapBoneNameToVrm('UnknownAccessoryBone')).toBeNull();
  });

  it('retargets rotation tracks and restricts position tracks to hips only', () => {
    const vrmNodes = { hips: 'J_Bip_C_Hips', rightUpperArm: 'J_Bip_R_UpperArm' };
    expect(retargetTrackName('.bones[mixamorig:Hips].position', vrmNodes)).toBe('J_Bip_C_Hips.position');
    expect(retargetTrackName('.bones[RightArm].quaternion', vrmNodes)).toBe('J_Bip_R_UpperArm.quaternion');
    expect(retargetTrackName('.bones[RightArm].position', vrmNodes)).toBeNull();
  });
});
