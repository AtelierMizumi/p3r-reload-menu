import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { applyUnrealBoneScale } from '../../../src/render/boneScale';

/** Upper arm shortened, forearm compensated, elbow bent: the pose of the Camp Skill clip. */
function bentArm(elbowDeg: number): { arm: THREE.Bone; forearm: THREE.Bone; hand: THREE.Bone } {
  const arm = new THREE.Bone();
  const forearm = new THREE.Bone();
  const hand = new THREE.Bone();
  arm.add(forearm);
  forearm.add(hand);
  arm.scale.set(0.923, 1, 1);
  forearm.position.set(0.261, 0, 0);
  forearm.scale.set(1 / 0.923, 1, 1);
  forearm.rotation.z = THREE.MathUtils.degToRad(elbowDeg);
  hand.position.set(0.24, 0, 0);
  return { arm, forearm, hand };
}

function worldDistance(a: THREE.Object3D, b: THREE.Object3D): number {
  return new THREE.Vector3().setFromMatrixPosition(a.matrixWorld).distanceTo(new THREE.Vector3().setFromMatrixPosition(b.matrixWorld));
}

describe('applyUnrealBoneScale', () => {
  it.each([0, 45, 100])('keeps the forearm length when the elbow bends %d degrees', (deg) => {
    const { arm, forearm, hand } = bentArm(deg);
    applyUnrealBoneScale(arm);
    arm.updateMatrixWorld(true);
    expect(worldDistance(forearm, hand)).toBeCloseTo(0.24, 5);
    expect(worldDistance(arm, forearm)).toBeCloseTo(0.261 * 0.923, 5);
    const e = hand.matrixWorld.elements;
    expect(Math.hypot(e[0], e[1], e[2])).toBeCloseTo(1, 5);
    expect(Math.hypot(e[4], e[5], e[6])).toBeCloseTo(1, 5);
  });

  it('leaves an unscaled skeleton to three.js, also after a scaled pose', () => {
    const { arm, forearm, hand } = bentArm(100);
    applyUnrealBoneScale(arm);
    arm.scale.set(1, 1, 1);
    forearm.scale.set(1, 1, 1);
    applyUnrealBoneScale(arm);
    expect(forearm.matrixAutoUpdate).toBe(true);
    expect(hand.matrixAutoUpdate).toBe(true);
    arm.updateMatrixWorld(true);
    expect(worldDistance(forearm, hand)).toBeCloseTo(0.24, 5);
  });
});
