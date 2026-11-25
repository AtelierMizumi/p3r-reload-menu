import * as THREE from 'three';

const BITS_PER_BYTE = 4 + 4;
const BYTE_MASK = (1 << BITS_PER_BYTE) - 1;
const SHIFT_R = BITS_PER_BYTE * 3;
const SHIFT_G = BITS_PER_BYTE * 2;
const SHIFT_B = BITS_PER_BYTE;
const INV_BYTE_MAX = 1 / BYTE_MASK;

export type RgbaTuple = [number, number, number, number];

/** Unpack a big-endian 0xRRGGBBAA uint32 into normalized [r, g, b, a] channels in [0, 1]. */
export function unpackRgbaU32(packed: number): RgbaTuple {
  const u = packed >>> 0;
  return [
    ((u >>> SHIFT_R) & BYTE_MASK) * INV_BYTE_MAX,
    ((u >>> SHIFT_G) & BYTE_MASK) * INV_BYTE_MAX,
    ((u >>> SHIFT_B) & BYTE_MASK) * INV_BYTE_MAX,
    (u & BYTE_MASK) * INV_BYTE_MAX,
  ];
}

/** Convert a normalized [r, g, b] tuple to a Three.js CSS color style string without string literals. */
export function rgbTupleToStyle(rgba: RgbaTuple): string {
  return new THREE.Color(rgba[0], rgba[1], rgba[2]).getStyle();
}
