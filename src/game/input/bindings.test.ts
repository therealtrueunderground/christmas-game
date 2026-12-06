import { expect, test } from 'vitest';
import { DEFAULT_BINDINGS, parseBindings, rebind } from './bindings';
import { LEFT_HANDS, RIGHT_HANDS, layoutsFor } from './keyboard';

test('defaults preserve both layouts including alternate keys', () => {
  expect(DEFAULT_BINDINGS).toEqual([LEFT_HANDS, RIGHT_HANDS]);
});

test('taking a default key clears its old action if every default is occupied', () => {
  const result = rebind(DEFAULT_BINDINGS, 0, 'action', 'ArrowUp');
  expect(result.taken).toEqual({ player: 1, action: 'up' });
  expect(result.bindings[0].action).toEqual(['ArrowUp']);
  expect(result.bindings[1].up).toEqual([]);
  expect(DEFAULT_BINDINGS[1].up).toEqual(['ArrowUp']);
  expect(parseBindings(result.bindings)).toEqual(result.bindings);
  expect(layoutsFor(1, result.bindings)[0]?.action).toEqual(['ArrowUp', 'Enter', 'NumpadEnter']);
});

test('taking a custom key restores the freed default and taking an alternate leaves the primary', () => {
  const moved = rebind(DEFAULT_BINDINGS, 0, 'up', 'KeyQ').bindings;
  const stolen = rebind(moved, 1, 'action', 'KeyQ').bindings;
  expect(stolen[0].up).toEqual(['KeyW']);
  expect(stolen[1].action).toEqual(['KeyQ', 'NumpadEnter']);
  expect(rebind(stolen, 0, 'up', 'NumpadEnter').bindings[1].action).toEqual(['KeyQ']);
});

test('two rebinds can swap defaults between players', () => {
  const moved = rebind(DEFAULT_BINDINGS, 0, 'up', 'ArrowUp').bindings;
  const swapped = rebind(moved, 1, 'up', 'KeyW').bindings;
  expect(swapped[0].up).toEqual(['ArrowUp']);
  expect(swapped[1].up).toEqual(['KeyW']);
  expect(layoutsFor(2, swapped)).toEqual(swapped);
});

test.each(['Escape', 'KeyP', 'Tab', 'F5', 'F12', 'Unidentified'])('rejects %s', code => {
  const result = rebind(DEFAULT_BINDINGS, 0, 'up', code);
  expect(result.bindings).toBe(DEFAULT_BINDINGS);
  expect(result.reason).toBeDefined();
});

test('garbage falls back per action and valid custom keys win over missing defaults', () => {
  expect(parseBindings({ nope: 123 })).toEqual(DEFAULT_BINDINGS);
  expect(parseBindings([null, 'bad'])).toEqual(DEFAULT_BINDINGS);
  const parsed = parseBindings([{ up: ['KeyI'], action: ['ArrowUp'], snow: ['Escape'] }]);
  expect(parsed).toEqual([{ ...LEFT_HANDS, up: ['KeyI'], action: ['ArrowUp'] }, { ...RIGHT_HANDS, up: [] }]);
});

test('duplicate saved codes are assigned at most once', () => {
  const parsed = parseBindings([{ up: ['KeyQ', 'KeyQ'], down: ['KeyQ'] }]);
  expect(parsed[0].up).toEqual(['KeyQ']);
  expect(parsed[0].down).toEqual(['KeyS']);
});

test('mouse buttons can be bound, and keys saved before that keep the left button on the throw', () => {
  const result = rebind(DEFAULT_BINDINGS, 1, 'action', 'Mouse2');
  expect(result.reason).toBeUndefined();
  expect(result.bindings[1].action).toEqual(['Mouse2', 'NumpadEnter']);
  const saved = [{ ...LEFT_HANDS, snow: ['Space'] }, RIGHT_HANDS];
  expect(parseBindings(saved)[0].snow).toEqual(['Space', 'Mouse0']);
  const moved = rebind(DEFAULT_BINDINGS, 0, 'action', 'Mouse0').bindings;
  expect(parseBindings(moved)[0].snow).toEqual(['Space']);
  expect(parseBindings(moved)[0].action).toEqual(['Mouse0']);
});
