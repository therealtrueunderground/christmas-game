import { expect, test } from 'vitest';
import { deviceLanguage } from './settings';

test('the game starts in the device language when it has one', () => {
  expect(deviceLanguage(['kk-KZ', 'ru-RU'])).toBe('kk');
  expect(deviceLanguage(['ru-RU', 'en-US'])).toBe('ru');
  expect(deviceLanguage(['en-GB'])).toBe('en');
});

test('a device language the game does not speak is skipped, and English is the fallback', () => {
  expect(deviceLanguage(['de-DE', 'ru'])).toBe('ru');
  expect(deviceLanguage(['tr-TR', 'de-DE'])).toBe('en');
  expect(deviceLanguage([])).toBe('en');
});
