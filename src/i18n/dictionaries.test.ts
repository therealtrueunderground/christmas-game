import { describe, expect, test } from 'vitest';
import { en } from './en';
import { kk } from './kk';
import { ru, type StringKey } from './ru';

/** Words that are spelled the same in Kazakh and Russian, names included. */
const SAME_AS_RUSSIAN: readonly StringKey[] = ['game.shortTitle', 'settings.music', 'hud.combo', 'finale.signature'];

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();

describe.each([['kk', kk], ['en', en]] as const)('%s dictionary', (_, dictionary) => {
  test('translates every text, none left empty or in Russian', () => {
    for (const key of Object.keys(ru) as StringKey[]) {
      expect(dictionary[key].trim(), key).not.toBe('');
      if (!SAME_AS_RUSSIAN.includes(key)) expect(dictionary[key], key).not.toBe(ru[key]);
    }
  });

  test('keeps the same {placeholders} as Russian', () => {
    for (const key of Object.keys(ru) as StringKey[]) expect(placeholders(dictionary[key]), key).toEqual(placeholders(ru[key]));
  });
});
