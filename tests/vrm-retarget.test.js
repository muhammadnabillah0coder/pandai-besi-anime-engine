import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BVHLoader } from 'three/examples/jsm/loaders/BVHLoader.js';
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

  it('parses all Colab-generated BVH clips cleanly with Three.js BVHLoader', () => {
    const bvhFiles = [
      'kaelen_strike.bvh',
      'kaelen_walk.bvh',
      'vargas_stance.bvh',
      'kaelen_dodge.bvh',
      'kaelen_forge_60fps.bvh',
      'kaelen_run_60fps.bvh',
      'vargas_slash_60fps.bvh',
      'golem_slam_60fps.bvh',
    ];
    for (const fn of bvhFiles) {
      const bvhText = fs.readFileSync(path.resolve(`assets/motions/${fn}`), 'utf8');
      const parsed = new BVHLoader().parse(bvhText);
      expect(parsed.skeleton.bones.length).toBeGreaterThanOrEqual(12);
      expect(parsed.clip.tracks.length).toBeGreaterThanOrEqual(12);
      expect(parsed.clip.duration).toBeGreaterThan(2.0);
    }
  });
});
