import * as THREE from 'three';
import { textureImageSource } from '../engine/assets';

/**
 * Off-thread decode plus sliced upload for large image textures.
 *
 * `renderer.initTexture` on an <img> decodes the PNG on the main thread inside texSubImage2D (0.1-0.5 s for a Camp
 * atlas). Here the file is decoded by createImageBitmap on a browser worker thread, and its rows reach the GPU in
 * slices, one per call, so the menu keeps animating while other screens load. Firefox gets a single slice.
 */

/** Pixels sent per slice (1024 * 1024, about 4 MB). */
const SLICE_PIXELS = 1 << (4 * 4 + 4);

/**
 * Firefox converts the whole bitmap again for every texSubImage2D call, whatever part of it the call reads: 16 slices
 * of a 4096 px atlas took 2.3 s of GPU-process time against 0.1 s for one full upload. So it gets one slice.
 */
export function slicePixelsFor(userAgent: string): number {
  return /\bGecko\/\d/.test(userAgent) ? Number.POSITIVE_INFINITY : SLICE_PIXELS;
}

interface TextureProperties {
  __webglTexture?: WebGLTexture;
  __webglInit?: boolean;
  __version?: number;
}

interface RendererInternals {
  readonly properties: { get(object: unknown): TextureProperties; remove(object: unknown): void };
  readonly state: {
    activeTexture(slot: number): void;
    bindTexture(type: number, texture: WebGLTexture | null): void;
  };
}

/** Waits for the next moment work may run (idle callback, timer...). */
export type YieldFn = () => Promise<void>;

export function sliceRows(width: number, height: number, slicePixels = SLICE_PIXELS): ReadonlyArray<readonly [number, number]> {
  const rows = Math.max(1, Math.floor(slicePixels / Math.max(1, width)));
  const out: Array<readonly [number, number]> = [];
  for (let y = 0; y < height; y += rows) {
    out.push([y, Math.min(rows, height - y)]);
  }
  return out;
}

function usesMipmaps(tex: THREE.Texture): boolean {
  return (
    tex.generateMipmaps && tex.minFilter !== THREE.LinearFilter && tex.minFilter !== THREE.NearestFilter
  );
}

/** Only plain 8-bit RGBA images take this path; anything else goes through three.js. */
function canSlice(tex: THREE.Texture): tex is THREE.Texture & { image: HTMLImageElement } {
  return (
    typeof createImageBitmap === 'function' &&
    typeof HTMLImageElement !== 'undefined' &&
    tex.image instanceof HTMLImageElement &&
    textureImageSource(tex.image) !== undefined &&
    tex.format === THREE.RGBAFormat &&
    tex.type === THREE.UnsignedByteType &&
    !tex.premultiplyAlpha &&
    tex.anisotropy <= 1 &&
    (tex.colorSpace === THREE.NoColorSpace || tex.colorSpace === THREE.SRGBColorSpace)
  );
}

function glWrap(gl: WebGL2RenderingContext, wrap: THREE.Wrapping): number {
  if (wrap === THREE.RepeatWrapping) return gl.REPEAT;
  return wrap === THREE.MirroredRepeatWrapping ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE;
}

function glFilter(gl: WebGL2RenderingContext, filter: THREE.TextureFilter): number {
  switch (filter) {
    case THREE.NearestFilter:
      return gl.NEAREST;
    case THREE.NearestMipmapNearestFilter:
      return gl.NEAREST_MIPMAP_NEAREST;
    case THREE.NearestMipmapLinearFilter:
      return gl.NEAREST_MIPMAP_LINEAR;
    case THREE.LinearMipmapNearestFilter:
      return gl.LINEAR_MIPMAP_NEAREST;
    case THREE.LinearMipmapLinearFilter:
      return gl.LINEAR_MIPMAP_LINEAR;
    default:
      return gl.LINEAR;
  }
}

const decoding = new WeakMap<THREE.Texture, Promise<ImageBitmap>>();

async function decodeImage(tex: THREE.Texture & { image: HTMLImageElement }): Promise<ImageBitmap> {
  const source = textureImageSource(tex.image);
  if (!source) throw new Error('image was not loaded through loadTextureImage');
  return createImageBitmap(source, {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
    imageOrientation: tex.flipY ? 'flipY' : 'from-image',
  });
}

/** Start decoding a texture that is about to be uploaded, so its slices do not wait for the decoder. */
export function predecodeTexture(tex: THREE.Texture): void {
  if (!canSlice(tex) || decoding.has(tex)) return;
  const job = decodeImage(tex);
  job.catch(() => undefined);
  decoding.set(tex, job);
}

/**
 * Put `tex` on the GPU without blocking a frame. Resolves once three.js will bind it as is. If a screen draws the
 * texture first, three.js uploads it itself and the sliced copy is dropped.
 */
export async function uploadTextureSliced(
  renderer: THREE.WebGLRenderer,
  tex: THREE.Texture,
  yieldFn: YieldFn,
): Promise<void> {
  const internals = renderer as unknown as RendererInternals;
  const isUploaded = (): boolean => internals.properties.get(tex).__version === tex.version;
  if (isUploaded()) {
    void decoding.get(tex)?.then((unused) => unused.close(), () => undefined);
    decoding.delete(tex);
    return;
  }
  if (!canSlice(tex)) {
    renderer.initTexture(tex);
    return;
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await (decoding.get(tex) ?? decodeImage(tex));
  } catch {
    decoding.delete(tex);
    if (!isUploaded()) renderer.initTexture(tex);
    return;
  }

  decoding.delete(tex);
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const { width, height } = bitmap;
  const mipmapped = usesMipmaps(tex);
  const glTex = gl.createTexture();
  const bind = (): void => {
    internals.state.activeTexture(gl.TEXTURE0);
    internals.state.bindTexture(gl.TEXTURE_2D, glTex);
  };
  const levels = mipmapped ? Math.floor(Math.log2(Math.max(width, height))) + 1 : 1;
  bind();
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, glWrap(gl, tex.wrapS));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, glWrap(gl, tex.wrapT));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, glFilter(gl, tex.magFilter));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, glFilter(gl, tex.minFilter));
  gl.texStorage2D(
    gl.TEXTURE_2D,
    levels,
    tex.colorSpace === THREE.SRGBColorSpace ? gl.SRGB8_ALPHA8 : gl.RGBA8,
    width,
    height,
  );

  for (const [y, rows] of sliceRows(width, height, slicePixelsFor(navigator.userAgent))) {
    await yieldFn();
    if (isUploaded() || gl.isContextLost()) {
      bitmap.close();
      gl.deleteTexture(glTex);
      return;
    }
    bind();
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, width, rows, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
  }
  if (mipmapped) {
    bind();
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  bitmap.close();

  const props = internals.properties.get(tex);
  props.__webglTexture = glTex;
  props.__webglInit = true;
  props.__version = tex.version;
  tex.addEventListener('dispose', function release() {
    tex.removeEventListener('dispose', release);
    gl.deleteTexture(glTex);
    internals.properties.remove(tex);
  });
}
