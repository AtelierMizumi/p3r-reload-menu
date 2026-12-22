import * as THREE from 'three';

/**
 * Bone scale the way Unreal combines it.
 *
 * three.js multiplies matrices, so a parent's non-uniform scale shears and stretches a rotated child. Unreal keeps
 * translation, rotation and scale apart (`FTransform` multiply): the parent scale stretches the child's offset, then
 * both scales multiply axis by axis. The Camp clips rely on that: they shorten the upper arm (0.923) and give the
 * forearm the inverse (1.084), which must cancel out whatever the elbow angle.
 */

const EPSILON = Number.EPSILON ** (1 / 4);

interface Pose {
  readonly position: THREE.Vector3;
  readonly quaternion: THREE.Quaternion;
  readonly scale: THREE.Vector3;
}

function isUniform(scale: THREE.Vector3): boolean {
  return Math.abs(scale.x - scale.y) < EPSILON && Math.abs(scale.y - scale.z) < EPSILON;
}

/** Correct everything below a bone whose scale is not uniform; poses are relative to that bone's parent. */
function correctBelow(bone: THREE.Object3D, pose: Pose, matrix: THREE.Matrix4): void {
  for (const child of bone.children) {
    if (!(child instanceof THREE.Bone)) continue;
    const childPose: Pose = {
      position: child.position.clone().multiply(pose.scale).applyQuaternion(pose.quaternion).add(pose.position),
      quaternion: pose.quaternion.clone().multiply(child.quaternion),
      scale: pose.scale.clone().multiply(child.scale),
    };
    const childMatrix = new THREE.Matrix4().compose(childPose.position, childPose.quaternion, childPose.scale);
    child.matrixAutoUpdate = false;
    child.matrix.copy(matrix).invert().multiply(childMatrix);
    if (isUniform(childPose.scale)) {
      child.children.forEach(applyUnrealBoneScale);
    } else {
      correctBelow(child, childPose, childMatrix);
    }
  }
}

/** Rewrite the local matrices from `bone` down so three.js lands every bone where Unreal puts it. */
export function applyUnrealBoneScale(bone: THREE.Object3D): void {
  if (!(bone instanceof THREE.Bone)) return;
  bone.matrixAutoUpdate = true;
  if (isUniform(bone.scale)) {
    bone.children.forEach(applyUnrealBoneScale);
    return;
  }
  const pose: Pose = {
    position: bone.position.clone(),
    quaternion: bone.quaternion.clone(),
    scale: bone.scale.clone(),
  };
  correctBelow(bone, pose, new THREE.Matrix4().compose(pose.position, pose.quaternion, pose.scale));
}
