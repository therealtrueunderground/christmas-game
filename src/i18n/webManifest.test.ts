import { expect, test } from 'vitest';
import { LANGUAGES } from './index';
import { en } from './en';
import { kk } from './kk';
import { ru } from './ru';

const DICTIONARIES = { kk, ru, en };
// The home screen manifests are plain files in public/, so check they say what the game says.
const manifests: Record<string, string> = import.meta.glob('../../public/manifest-*.webmanifest', { query: '?raw', import: 'default', eager: true });
const publicFiles = Object.keys(import.meta.glob('../../public/**/*.png')).map(path => path.replace('../../public/', ''));

test.each(LANGUAGES)('the %s home screen manifest uses the game\'s own names and existing icons', language => {
  const raw = manifests[`../../public/manifest-${language}.webmanifest`];
  expect(raw, `manifest-${language}.webmanifest`).toBeDefined();
  const manifest = JSON.parse(raw!) as { name: string; short_name: string; description: string; lang: string; icons: { src: string }[] };
  const strings = DICTIONARIES[language];
  expect(manifest.name).toBe(strings['game.title']);
  expect(manifest.short_name).toBe(strings['game.shortTitle']);
  expect(manifest.description).toBe(strings['game.tagline']);
  expect(manifest.lang).toBe(language);
  for (const icon of manifest.icons) expect(publicFiles, icon.src).toContain(icon.src);
});
