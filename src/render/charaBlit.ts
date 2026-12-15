import * as THREE from 'three';
import { meta } from '../generated';
import type { RgbaTuple } from './color';

export interface CharaDropShadowConfig {
  readonly enabled: boolean;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly color: RgbaTuple;
  readonly opacity: number;
}

export interface CharaBlitOptions {
  readonly clipTopX?: number;
  readonly clipBotX?: number;
  readonly clipFeather?: number;
  readonly maskStrength?: number;
  readonly dropShadow?: CharaDropShadowConfig | null;
}

const CHARA_BLIT_VERT = /* glsl */ `
varying vec2 vUv;
varying vec2 vScreenUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vScreenUv = (gl_Position.xy / gl_Position.w) * 0.5 + 0.5;
}
`;

const CHARA_BLIT_FRAG = /* glsl */ `
uniform sampler2D uCharaTex;
uniform sampler2D uHeroMaskTex;
uniform float uHasMask;
uniform float uMaskStrength;
uniform float uClipTopX;
uniform float uClipBotX;
uniform float uClipFeather;
uniform vec2 uViewportSize;
uniform float uShadowEnabled;
uniform vec2 uShadowOffsetPx;
uniform vec3 uShadowColor;
uniform float uShadowOpacity;
uniform sampler2D uShadowSurfaceMaskTex;
uniform float uHasShadowSurfaceMask;
uniform float uExitTint;
uniform sampler2D uExitMaskTex;
uniform vec3 uExitColor;
uniform float uExitThreshold;
uniform float uExitGain;
uniform float uExitInkLow;
uniform float uExitInkHigh;
varying vec2 vUv;
varying vec2 vScreenUv;

float evalClipAndMask(vec2 uv) {
  float topDownY = 1.0 - uv.y;
  float clipEdge = mix(uClipTopX, uClipBotX, topDownY);
  float clipMask = (uClipTopX >= 1.0 && uClipBotX >= 1.0)
    ? 1.0
    : (1.0 - smoothstep(clipEdge - max(uClipFeather, 0.0001), clipEdge, uv.x));
  float heroFade = (uHasMask > 0.5 && uMaskStrength > 0.0)
    ? clamp(1.0 - texture2D(uHeroMaskTex, vec2(uv.x, topDownY)).a * uMaskStrength, 0.0, 1.0)
    : 1.0;
  return clipMask * heroFade;
}

// Camp change wipe: the outgoing character becomes a flat silhouette inside the exit mask (screen space).
vec3 applyExitTint(vec3 rgb) {
  if (uExitTint < 0.5) return rgb;
  float exitM = clamp((texture2D(uExitMaskTex, gl_FragCoord.xy / uViewportSize).a - uExitThreshold) * uExitGain, 0.0, 1.0);
  // Ink lines stay dark: luminance below the band maps to black, above it to the flat tint colour.
  float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  return mix(rgb, uExitColor * smoothstep(uExitInkLow, uExitInkHigh, lum), exitM);
}

void main() {
  vec4 chara = texture2D(uCharaTex, vUv);
  vec3 straightRgb = chara.a > 0.0001 ? clamp(chara.rgb / chara.a, 0.0, 1.0) : vec3(0.0);
  float mainA = clamp(chara.a * evalClipAndMask(vUv), 0.0, 1.0);

  if (uShadowEnabled < 0.5 || uShadowOpacity <= 0.0) {
    gl_FragColor = vec4(applyExitTint(straightRgb), mainA);
    #include <colorspace_fragment>
    return;
  }

  vec2 shadowUv = vUv + vec2(-uShadowOffsetPx.x / uViewportSize.x, uShadowOffsetPx.y / uViewportSize.y);
  float inBounds = step(0.0, shadowUv.x) * step(shadowUv.x, 1.0) * step(0.0, shadowUv.y) * step(shadowUv.y, 1.0);
  float shSampleA = inBounds > 0.5 ? texture2D(uCharaTex, clamp(shadowUv, vec2(0.0), vec2(1.0))).a : 0.0;
  vec4 surfaceMaskSample = texture2D(uShadowSurfaceMaskTex, vScreenUv);
  float surfaceMask = uHasShadowSurfaceMask > 0.5
    ? (surfaceMaskSample.r * surfaceMaskSample.a)
    : 1.0;
  float shA = clamp(shSampleA * uShadowOpacity * surfaceMask * evalClipAndMask(clamp(shadowUv, vec2(0.0), vec2(1.0))) * inBounds, 0.0, 1.0);

  float outA = mainA + shA * (1.0 - mainA);
  vec3 outRgb = outA > 0.0001
    ? (straightRgb * mainA + uShadowColor * shA * (1.0 - mainA)) / outA
    : vec3(0.0);

  gl_FragColor = vec4(applyExitTint(outRgb), outA);
  #include <colorspace_fragment>
}
`;

const tmpColor = new THREE.Color();

function toLinearColor(rgba: RgbaTuple): THREE.Color {
  return tmpColor.clone().setRGB(rgba[0], rgba[1], rgba[2], THREE.SRGBColorSpace);
}

/** Update the hard drop shadow uniforms on a material created by createCharaBlitMaterial. */
export function setCharaBlitShadow(
  mat: THREE.ShaderMaterial,
  shadow: CharaDropShadowConfig | null,
): void {
  const enabled = Boolean(shadow && shadow.enabled && shadow.opacity > 0);
  mat.uniforms.uShadowEnabled.value = enabled ? 1 : 0;
  if (!shadow) {
    (mat.uniforms.uShadowOffsetPx.value as THREE.Vector2).set(0, 0);
    mat.uniforms.uShadowOpacity.value = 0;
    return;
  }
  (mat.uniforms.uShadowOffsetPx.value as THREE.Vector2).set(shadow.offsetX, shadow.offsetY);
  (mat.uniforms.uShadowColor.value as THREE.Color).copy(toLinearColor(shadow.color));
  mat.uniforms.uShadowOpacity.value = shadow.opacity;
}

/**
 * Restrict character drop shadow to surfaces rendered in `maskTex` (alpha > 0), such as white wedges/arcs.
 * Pass null to allow shadow everywhere.
 */
export function setCharaBlitShadowSurfaceMask(
  mat: THREE.ShaderMaterial,
  maskTex: THREE.Texture | null,
): void {
  mat.uniforms.uShadowSurfaceMaskTex.value = maskTex;
  mat.uniforms.uHasShadowSurfaceMask.value = maskTex ? 1 : 0;
}

/**
 * Camp change-wipe exit tint: inside `maskTex` (screen-space alpha, thresholded as clamp((a - threshold) * gain))
 * the character is replaced by the flat sRGB `color`, keeping ink darker than `inkBand` (sRGB luminance).
 * Pass null to turn it off.
 */
export function setCharaBlitExitTint(
  mat: THREE.ShaderMaterial,
  maskTex: THREE.Texture | null,
  color: RgbaTuple,
  threshold = 0,
  gain = 1,
  inkBand: readonly [number, number] = [0, 0],
): void {
  mat.uniforms.uExitTint.value = maskTex ? 1 : 0;
  mat.uniforms.uExitMaskTex.value = maskTex;
  (mat.uniforms.uExitColor.value as THREE.Color).copy(toLinearColor(color));
  mat.uniforms.uExitThreshold.value = threshold;
  mat.uniforms.uExitGain.value = gain;
  // The band is given in sRGB luminance; the shader works on linear colour.
  mat.uniforms.uExitInkLow.value = toLinearColor([inkBand[0], inkBand[0], inkBand[0], 1]).r;
  mat.uniforms.uExitInkHigh.value = toLinearColor([inkBand[1], inkBand[1], inkBand[1], 1]).r;
}

/** Create the shared 3D character RT blit ShaderMaterial with clip, HeroGaussMask, and 0-extra-draw-call hard drop shadow. */
export function createCharaBlitMaterial(opts: CharaBlitOptions = {}): THREE.ShaderMaterial {
  const shadow = opts.dropShadow ?? null;
  const shadowEnabled = Boolean(shadow && shadow.enabled && shadow.opacity > 0);
  const shadowCol = shadow ? toLinearColor(shadow.color) : new THREE.Color(0, 0, 0);

  return new THREE.ShaderMaterial({
    uniforms: {
      uCharaTex: { value: null },
      uHeroMaskTex: { value: null },
      uHasMask: { value: 0 },
      uMaskStrength: { value: opts.maskStrength ?? 0 },
      uClipTopX: { value: opts.clipTopX ?? 1 },
      uClipBotX: { value: opts.clipBotX ?? 1 },
      uClipFeather: { value: opts.clipFeather ?? 0 },
      uViewportSize: { value: new THREE.Vector2(meta.logicalWidth, meta.logicalHeight) },
      uShadowEnabled: { value: shadowEnabled ? 1 : 0 },
      uShadowOffsetPx: {
        value: new THREE.Vector2(shadow?.offsetX ?? 0, shadow?.offsetY ?? 0),
      },
      uShadowColor: { value: shadowCol },
      uShadowOpacity: { value: shadow?.opacity ?? 0 },
      uShadowSurfaceMaskTex: { value: null },
      uHasShadowSurfaceMask: { value: 0 },
      uExitTint: { value: 0 },
      uExitMaskTex: { value: null },
      uExitColor: { value: new THREE.Color(0, 0, 0) },
      uExitThreshold: { value: 0 },
      uExitGain: { value: 1 },
      uExitInkLow: { value: 0 },
      uExitInkHigh: { value: 0 },
    },
    vertexShader: CHARA_BLIT_VERT,
    fragmentShader: CHARA_BLIT_FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
