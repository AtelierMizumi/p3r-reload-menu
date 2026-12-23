import { assets, fonts, menuGraph } from '../generated';
import type { SubStateId } from './fsm';

const fontPromiseCache = new Map<string, Promise<void>>();
const imagePromiseCache = new Map<string, Promise<HTMLImageElement | null>>();
/** File bytes behind each loaded image, so the off-thread decoder never asks the network for them again. */
const imageSources = new WeakMap<HTMLImageElement, Blob>();
const jsonPromiseCache = new Map<string, Promise<unknown>>();

function uePathToTextureKey(ueAssetPath: string): string {
  const rel = ueAssetPath.replace(/^P3R\/Content\//, '').replace(/\.uasset$/, '');
  return `textures/${rel}.png`;
}

export function loadBootFonts(): Promise<void> {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve();
  }

  const jobs: Promise<void>[] = [];
  for (const face of Object.values(fonts.faces)) {
    let job = fontPromiseCache.get(face.family);
    if (!job) {
      job = (async () => {
        const fontFace = new FontFace(face.family, `url(${face.url})`);
        const loaded = await fontFace.load();
        document.fonts.add(loaded);
      })();
      fontPromiseCache.set(face.family, job);
    }
    jobs.push(job);
  }

  return Promise.all(jobs).then(() => document.fonts.ready.then(() => undefined));
}

export function textureImageSource(image: HTMLImageElement): Blob | undefined {
  return imageSources.get(image);
}

function loadImageElement(src: string, url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    // No img.decode(): that copy is not the one WebGL uploads, so it would only decode every atlas twice.
    img.onload = () => resolve(img);
    img.onerror = () => {
      reject(new Error(`Failed to load texture image: ${url}`));
    };
    img.src = src;
  });
}

async function loadImageFromBytes(url: string): Promise<HTMLImageElement> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Failed to load texture image: ${url}`);
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await loadImageElement(objectUrl, url);
    imageSources.set(img, blob);
    return img;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function loadTextureImage(assetKeyOrUrl: string): Promise<HTMLImageElement | null> {
  const url = assets[assetKeyOrUrl] ?? assetKeyOrUrl;
  const cached = imagePromiseCache.get(url);
  if (cached) return cached;

  if (typeof Image === 'undefined') {
    const empty = Promise.resolve(null);
    imagePromiseCache.set(url, empty);
    return empty;
  }

  const job = loadImageFromBytes(url);
  imagePromiseCache.set(url, job);
  return job;
}

export function loadJsonAsset<T = unknown>(assetKeyOrUrl: string): Promise<T> {
  const url = assets[assetKeyOrUrl] ?? assetKeyOrUrl;
  const cached = jsonPromiseCache.get(url);
  if (cached) return cached as Promise<T>;

  const job = fetch(url).then(async (res) => {
    if (!res.ok) {
      throw new Error(`Failed to fetch JSON asset ${url}: ${res.status}`);
    }
    return (await res.json()) as T;
  });
  jsonPromiseCache.set(url, job);
  return job;
}

export async function preloadState(id: SubStateId): Promise<void> {
  const subStates = menuGraph.subStates as Record<string, { assets: readonly string[] }>;
  const entry = subStates[id];
  if (!entry) {
    throw new Error(`Unknown subStateId for preloadState: ${String(id)}`);
  }

  const texturePromises: Promise<unknown>[] = [];
  for (const uePath of entry.assets) {
    const texKey = uePathToTextureKey(uePath);
    if (texKey in assets) {
      texturePromises.push(loadTextureImage(texKey));
    }
  }

  // The root menu is all sprites; 10 MB of fonts must not hold back the first picture.
  if (!id.startsWith('root.')) texturePromises.push(loadBootFonts());
  await Promise.all(texturePromises);
}
