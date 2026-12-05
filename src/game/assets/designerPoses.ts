import type Phaser from 'phaser';
import handoff from '../../../docs/art/animations.json';
import { designerImages, frameIndex, images, type DesignerTexture, type ImageId } from './manifest';

const clips = new Map(handoff.animations.flatMap(clip => {
  if (!Object.hasOwn(designerImages, clip.texture)) return [];
  const texture = clip.texture as DesignerTexture;
  const size = designerImages[texture].frames?.length ?? 0;
  if (!clip.frames.length || clip.frameRate <= 0 || clip.frames.some(frame => !Number.isInteger(frame) || frame < 0 || frame >= size)) return [];
  return [[clip.key, { ...clip, texture }] as const];
}));

export function designerFrame(textures: Pick<Phaser.Textures.TextureManager, 'exists'>, key: string, ms: number) {
  const clip = clips.get(key);
  if (!clip || !textures.exists(clip.texture)) return null;
  const position = Math.floor(Math.max(0, ms) * clip.frameRate / 1000);
  const index = clip.repeat === -1 ? position % clip.frames.length : Math.min(position, clip.frames.length - 1);
  return { texture: clip.texture, frame: clip.frames[index]! };
}

export function paintPose(textures: Phaser.Textures.TextureManager, sprite: Phaser.GameObjects.Image,
  base: ImageId, frame: string, clip: string, ms: number, scale = 1, fallbackTexture: string = base) {
  const pose = designerFrame(textures, clip, ms);
  const texture = pose?.texture ?? fallbackTexture;
  const index = pose?.frame ?? frameIndex(base, frame);
  const spec = pose ? designerImages[pose.texture] : images[base];
  if (sprite.texture.key !== texture) sprite.setTexture(texture, index);
  else if (String(sprite.frame.name) !== String(index)) sprite.setFrame(index);
  return sprite.setOrigin(...spec.origin).setScale(scale * images[base].height / spec.height);
}
