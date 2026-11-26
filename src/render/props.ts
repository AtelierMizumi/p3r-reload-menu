import * as THREE from 'three';

export interface PropMountTransform {
  readonly anchorBone: string;
  readonly position: readonly [number, number, number];
  readonly rotationDeg: readonly [number, number, number];
  readonly scale: readonly [number, number, number];
}

export type PropMountMap = Readonly<Record<string, PropMountTransform>>;

export interface PropAssetEntry {
  readonly url: string;
  readonly anchorBone: string;
  readonly materialName: string;
  readonly vertexCount: number;
  readonly triangleCount: number;
}

export const MOUNTED_PROPS_TAG = '__p3r_mounted_props__';

/** Find a Bone by name within a Three.js Object3D subtree. */
export function findAnchorBone(root: THREE.Object3D, boneName: string): THREE.Bone | null {
  let found: THREE.Bone | null = null;
  root.traverse((obj) => {
    if (!found && (obj instanceof THREE.Bone || (obj as THREE.Bone).isBone) && obj.name === boneName) {
      found = obj as THREE.Bone;
    }
  });
  return found;
}

/** Remove previously mounted accessory containers from a character root. */
export function unmountCharacterAccessories(root: THREE.Object3D): number {
  const toDetach: Array<{ parent: THREE.Object3D; child: THREE.Object3D }> = [];
  root.traverse((obj) => {
    if (obj.userData?.[MOUNTED_PROPS_TAG] === true && obj.parent) {
      toDetach.push({ parent: obj.parent, child: obj });
    }
  });
  for (const item of toDetach) {
    item.parent.remove(item.child);
  }
  return toDetach.length;
}

/**
 * Mount extracted prop scenes (e.g. Prop_Headphones, Prop_MP3Player) onto matching
 * target character skeleton bones using measurement-driven local transforms.
 */
export function mountCharacterAccessories(
  root: THREE.Object3D,
  loadedProps: ReadonlyMap<string, THREE.Object3D>,
  mounts: PropMountMap,
  applyMaterials?: (subtree: THREE.Object3D) => void,
): number {
  unmountCharacterAccessories(root);
  let mountedCount = 0;

  for (const [propKey, propTemplate] of loadedProps.entries()) {
    const mountCfg = mounts[propKey];
    if (!mountCfg) continue;

    const bone = findAnchorBone(root, mountCfg.anchorBone);
    const parentTarget = bone ?? root;

    const holder = new THREE.Group();
    holder.name = `PropMount_${propKey}`;
    holder.userData[MOUNTED_PROPS_TAG] = true;
    holder.position.set(mountCfg.position[0], mountCfg.position[1], mountCfg.position[2]);
    holder.rotation.set(
      THREE.MathUtils.degToRad(mountCfg.rotationDeg[0]),
      THREE.MathUtils.degToRad(mountCfg.rotationDeg[1]),
      THREE.MathUtils.degToRad(mountCfg.rotationDeg[2]),
    );
    holder.scale.set(mountCfg.scale[0], mountCfg.scale[1], mountCfg.scale[2]);

    const clone = propTemplate.clone(true);
    if (applyMaterials) {
      applyMaterials(clone);
    }
    holder.add(clone);
    parentTarget.add(holder);
    mountedCount += 1;
  }

  return mountedCount;
}
