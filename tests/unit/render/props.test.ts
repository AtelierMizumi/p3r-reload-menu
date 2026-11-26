import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { characters, measurements } from '../../../src/generated';
import {
  findAnchorBone,
  mountCharacterAccessories,
  MOUNTED_PROPS_TAG,
  unmountCharacterAccessories,
  type PropMountMap,
} from '../../../src/render/props';

describe('render/props', () => {
  it('exposes derived Makoto props in generated characters and measurement mounts', () => {
    const props = (characters as unknown as { props: Record<string, { url: string; anchorBone: string }> }).props;
    expect(props).toBeDefined();
    expect(props.headphones.url).toBe('/@p3r/raw/props/Prop_Headphones.glb');
    expect(props.mp3Player.url).toBe('/@p3r/raw/props/Prop_MP3Player.glb');

    const pg = measurements['playground-themes'] as { propMounts: PropMountMap };
    expect(pg.propMounts.headphones.anchorBone).toBe('Jnt_C_Head_00');
    expect(pg.propMounts.mp3Player.anchorBone).toBe('Jnt_C_Spine_02');
  });

  it('mounts and unmounts accessories onto matching skeleton bones cleanly', () => {
    const root = new THREE.Group();
    const spine = new THREE.Bone();
    spine.name = 'Jnt_C_Spine_02';
    const head = new THREE.Bone();
    head.name = 'Jnt_C_Head_00';
    spine.add(head);
    root.add(spine);

    const hpObj = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    const mp3Obj = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    const loaded = new Map<string, THREE.Object3D>([
      ['headphones', hpObj],
      ['mp3Player', mp3Obj],
    ]);

    const pg = measurements['playground-themes'] as { propMounts: PropMountMap };
    const count = mountCharacterAccessories(root, loaded, pg.propMounts);
    expect(count).toBe(2);
    expect(findAnchorBone(root, 'Jnt_C_Head_00')?.children.some((c) => c.userData[MOUNTED_PROPS_TAG])).toBe(true);
    expect(findAnchorBone(root, 'Jnt_C_Spine_02')?.children.some((c) => c.userData[MOUNTED_PROPS_TAG])).toBe(true);

    const removed = unmountCharacterAccessories(root);
    expect(removed).toBe(2);
    expect(findAnchorBone(root, 'Jnt_C_Head_00')?.children.length).toBe(0);
  });

  it('scales headphone width and offsets MP3 player Z clearance using character mesh bounds so PC0005 never clips', () => {
    const root = new THREE.Group();
    const spine = new THREE.Bone();
    spine.name = 'Jnt_C_Spine_02';
    const head = new THREE.Bone();
    head.name = 'Jnt_C_Head_00';
    spine.add(head);
    root.add(spine);

    // Simulate PC0005 wider hair/head (-0.143..0.143 = 0.286m) and deeper chest Z (max Z = 0.211m)
    const hairMesh = new THREE.Mesh(new THREE.BoxGeometry(0.286, 0.5, 0.3));
    hairMesh.name = 'SK_PC0005_H000';
    hairMesh.position.set(0, 1.5, 0);
    const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.4, 0.422));
    bodyMesh.name = 'SK_PC0005_C002';
    bodyMesh.position.set(0, 0.7, 0);
    root.add(hairMesh, bodyMesh);

    const hpObj = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.15, 0.09));
    const mp3Obj = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.16, 0.11));
    const loaded = new Map<string, THREE.Object3D>([
      ['headphones', hpObj],
      ['mp3Player', mp3Obj],
    ]);

    const pg = measurements['playground-themes'] as {
      propMounts: PropMountMap;
      propBoundsRef: {
        headWidthMeters: number;
        chestMaxZMeters: number;
        minScaleRatio: number;
        maxScaleRatio: number;
        extraChestClearanceZ: number;
      };
    };
    mountCharacterAccessories(root, loaded, pg.propMounts, undefined, pg.propBoundsRef);

    const hpHolder = findAnchorBone(root, 'Jnt_C_Head_00')?.children.find((c) => c.userData[MOUNTED_PROPS_TAG]);
    const mp3Holder = findAnchorBone(root, 'Jnt_C_Spine_02')?.children.find((c) => c.userData[MOUNTED_PROPS_TAG]);
    expect(hpHolder).toBeDefined();
    expect(mp3Holder).toBeDefined();
    expect(hpHolder!.scale.y).toBeGreaterThan(pg.propMounts.headphones.scale[1]);
    expect(mp3Holder!.position.z).toBeGreaterThan(pg.propMounts.mp3Player.position[2]);
  });
});
