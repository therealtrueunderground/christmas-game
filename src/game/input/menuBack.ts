export function menuBack(minimize: () => void) {
  let previous = -Infinity;
  return {
    reset() { previous = -Infinity; },
    press(now: number) {
      if (now - previous <= 2000) {
        previous = -Infinity;
        minimize();
      } else previous = now;
    },
  };
}
