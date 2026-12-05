import { expect, test } from 'vitest';
import cutoutsJson from '../../public/assets/env/cut/cutouts.json';
import { CUTOUTS, FURNITURE } from './hall';

type ArtistEntry = { file: string; bbox: number[]; depth_y: number };
const artist: Record<string, ArtistEntry> = cutoutsJson;
/** The cut-out pictures that really are in the repo. */
const files = Object.keys(import.meta.glob('../../public/assets/env/cut/*.png')).map(path => path.replace('../../public/assets/', ''));

test('every cut-out matches the artist\'s cutouts.json and its file exists', () => {
  expect(CUTOUTS.map(c => c.id).sort()).toEqual(Object.keys(artist).sort());
  for (const cut of CUTOUTS) {
    const entry = artist[cut.id]!;
    expect([cut.left, cut.top, cut.right, cut.bottom], cut.id).toEqual(entry.bbox);
    expect(cut.base, cut.id).toBe(entry.depth_y);
    expect(entry.file, cut.id).toBe(`env/cut/${cut.id}.png`);
    expect(files, cut.id).toContain(entry.file);
  }
});

test('each cut-out covers the furniture that blocks the way there', () => {
  const blockerFor: Record<string, keyof typeof FURNITURE> = {
    parts_crate: 'crate', workbench: 'workbench', pack_table: 'packTable', shelf_top: 'shelfTop',
    shelf_bottom: 'shelfBottom', boiler: 'boiler', throne: 'throne', tree: 'tree',
  };
  for (const cut of CUTOUTS) {
    const box = FURNITURE[blockerFor[cut.id]!];
    const overlapsX = cut.left < box.right && box.left < cut.right;
    const overlapsY = cut.top < box.bottom && box.top < cut.bottom;
    expect(overlapsX && overlapsY, cut.id).toBe(true);
  }
});
