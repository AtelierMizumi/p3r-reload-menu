import * as THREE from 'three';

export interface PropMountTransform {
  readonly anchorBone: string;
  readonly position: readonly [number, number, number];
  readonly rotationDeg: readonly [number, number, number];
  readonly scale: readonly [number, number, number];
}

export type PropMountMap = Readonly<Record<string, PropMountTransform>>;

export interface PropBoundsRef {
  readonly headWidthMeters: number;
  readonly chestMaxZMeters: number;
  readonly minScaleRatio: number;
  readonly maxScaleRatio: number;
  readonly extraChestClearanceZ: number;
}

export interface PropAssetEntry {
  readonly url: string;
  readonly anchorBone: string;
  readonly materialName: string;
  readonly vertexCount: number;
  readonly triangleCount: number;
}

export const MOUNTED_PROPS_TAG = '__p3r_mounted_props__';

const HALF = 1 / 2;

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

function measureCharacterPropBounds(root: THREE.Object3D): {
  headWidthMeters: number;
  chestMaxZMeters: number;
} {
  let headWidthMeters = 0;
  let chestMaxZMeters = 0;

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.visible) return;
    let insideProp = false;
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (cur.userData?.[MOUNTED_PROPS_TAG] === true) {
        insideProp = true;
        break;
      }
      cur = cur.parent;
    }
    if (insideProp) return;

    const geom = obj.geometry;
    if (!geom) return;
    if (!geom.boundingBox) {
      geom.computeBoundingBox();
    }
    const bb = geom.boundingBox;
    if (!bb) return;

    const matNames = Array.isArray(obj.material)
      ? obj.material.map((m) => m?.name ?? '').join('|')
      : (obj.material?.name ?? '');
    const tag = `${obj.name}|${obj.parent?.name ?? ''}|${matNames}`;

    if (tag.includes('H000') || tag.includes('FuHaMk') || tag.includes('F000')) {
      const w = (bb.max.x - bb.min.x) * Math.abs(obj.scale.x);
      if (w > headWidthMeters) {
        headWidthMeters = w;
      }
    }
    if (
      tag.includes('C00') ||
      tag.includes('FuBaMk') ||
      tag.includes('CaRtOp')
    ) {
      const maxZ = obj.position.z + bb.max.z * Math.abs(obj.scale.z);
      if (maxZ > chestMaxZMeters) {
        chestMaxZMeters = maxZ;
      }
    }
  });

  return { headWidthMeters, chestMaxZMeters };
}

/**
 * Mount extracted prop scenes (e.g. Prop_Headphones, Prop_MP3Player) onto matching
 * target character skeleton bones using measurement-driven local transforms and
 * optional character bounds ratios so accessories never clip hair or chest surfaces.
 */
export function mountCharacterAccessories(
  root: THREE.Object3D,
  loadedProps: ReadonlyMap<string, THREE.Object3D>,
  mounts: PropMountMap,
  applyMaterials?: (subtree: THREE.Object3D) => void,
  boundsRef?: PropBoundsRef,
): number {
  unmountCharacterAccessories(root);
  const measured = boundsRef ? measureCharacterPropBounds(root) : null;
  let mountedCount = 0;

  for (const [propKey, propTemplate] of loadedProps.entries()) {
    const mountCfg = mounts[propKey];
    if (!mountCfg) continue;

    const bone = findAnchorBone(root, mountCfg.anchorBone);
    const parentTarget = bone ?? root;

    let scaleFactor = 1;
    let extraZ = 0;
    if (boundsRef && measured) {
      if (
        (propKey === 'headphones' || mountCfg.anchorBone === 'Jnt_C_Head_00') &&
        measured.headWidthMeters > 0 &&
        boundsRef.headWidthMeters > 0
      ) {
        const rawRatio = measured.headWidthMeters / boundsRef.headWidthMeters;
        const damped = 1 + (rawRatio - 1) * HALF;
        scaleFactor = Math.max(
          boundsRef.minScaleRatio,
          Math.min(boundsRef.maxScaleRatio, damped),
        );
      }
      if (
        (propKey === 'mp3Player' || mountCfg.anchorBone === 'Jnt_C_Spine_02') &&
        measured.chestMaxZMeters > boundsRef.chestMaxZMeters
      ) {
        extraZ =
          measured.chestMaxZMeters -
          boundsRef.chestMaxZMeters +
          boundsRef.extraChestClearanceZ;
      }
    }

    const holder = new THREE.Group();
    holder.name = `PropMount_${propKey}`;
    holder.userData[MOUNTED_PROPS_TAG] = true;
    holder.position.set(
      mountCfg.position[0],
      mountCfg.position[1],
      mountCfg.position[2] + extraZ,
    );
    holder.rotation.set(
      THREE.MathUtils.degToRad(mountCfg.rotationDeg[0]),
      THREE.MathUtils.degToRad(mountCfg.rotationDeg[1]),
      THREE.MathUtils.degToRad(mountCfg.rotationDeg[2]),
    );
    holder.scale.set(
      mountCfg.scale[0] * scaleFactor,
      mountCfg.scale[1] * scaleFactor,
      mountCfg.scale[2] * scaleFactor,
    );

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
