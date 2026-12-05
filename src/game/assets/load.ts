import type Phaser from 'phaser';
import { placeholder } from './art';
import { acceptsDimensions, designerImages, images, sounds, type ImageId, type ImageSpec, type SoundId } from './manifest';

const base = new URL(import.meta.env.BASE_URL, document.baseURI);
async function read(url: string, signal: AbortSignal): Promise<Response | null> {
  try {
    const response = await fetch(new URL(url, base), { signal, cache: 'no-cache' });
    return response.ok ? response : null;
  } catch { return null; }
}

async function inventory(signal: AbortSignal): Promise<Set<string>> {
  try {
    const response = await read('asset-inventory.json', signal);
    const data: unknown = await response?.json();
    return new Set(Array.isArray(data) ? data.filter((value): value is string => typeof value === 'string') : []);
  } catch { return new Set(); }
}

async function loadPng(path: string, signal: AbortSignal): Promise<HTMLImageElement | null> {
  const response = await read(`assets/${path}`, signal);
  if (!response) return null;
  try {
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      return image;
    } finally { URL.revokeObjectURL(url); }
  } catch { return null; }
}

export async function prepareAssets(textures: Phaser.Textures.TextureManager) {
  const signal = AbortSignal.timeout(4800);
  const installed = await inventory(signal);
  const clips = new Map<SoundId, ArrayBuffer>();
  const loadImage = async (id: string, spec: ImageSpec, fallback?: ImageId) => {
    const file = installed.has(spec.path) ? await loadPng(spec.path, signal) : null;
    const source = file && acceptsDimensions(spec, file.naturalWidth, file.naturalHeight) ? file : fallback && placeholder(fallback);
    if (!source) return;
    if (source instanceof HTMLImageElement) {
      if (spec.frames) textures.addSpriteSheet(id, source, { frameWidth: spec.width, frameHeight: spec.height, endFrame: spec.frames.length - 1 });
      else textures.addImage(id, source);
    } else {
      const texture = textures.addCanvas(id, source);
      if (!texture) throw new Error(`Cannot register texture: ${id}`);
      spec.frames?.forEach((_, index) => texture.add(index, 0, index * spec.width, 0, spec.width, spec.height));
    }
  };
  const imageJobs = (Object.keys(images) as ImageId[]).map(id => loadImage(id, images[id], id));
  const designerJobs = Object.entries(designerImages).map(([id, spec]) => loadImage(id, spec));
  const soundJobs = (Object.keys(sounds) as SoundId[]).map(async id => {
    const { path } = sounds[id];
    if (!installed.has(path)) return;
    try {
      const response = await read(`assets/${path}`, signal);
      if (response) clips.set(id, await response.arrayBuffer());
    } catch { /* Missing or unreadable recordings use the same synthesized cue. */ }
  });
  await Promise.all([...imageJobs, ...designerJobs, ...soundJobs]);
  return clips;
}
