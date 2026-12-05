import { expect, test, vi } from 'vitest';
import { menuBack } from '../src/game/input/menuBack';

test('two consecutive presses at the main menu minimize the app', () => {
  const minimize = vi.fn();
  const back = menuBack(minimize);
  back.press(0);
  expect(minimize).not.toHaveBeenCalled();
  back.press(1000);
  expect(minimize).toHaveBeenCalledTimes(1);
  back.press(1100);
  expect(minimize).toHaveBeenCalledTimes(1);
});

test('a submenu or expiry breaks the press sequence', () => {
  const minimize = vi.fn();
  const back = menuBack(minimize);
  back.press(0);
  back.press(2100);
  back.reset();
  back.press(2200);
  expect(minimize).not.toHaveBeenCalled();
  back.press(2300);
  expect(minimize).toHaveBeenCalledTimes(1);
});
