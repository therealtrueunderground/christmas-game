// Whether the game is played with fingers. Phones and tablets get the on-screen stick, touch help
// and a layout for a landscape screen; one-keyboard co-op makes no sense there.
import { android } from './android';

export const touchFirst = android || window.matchMedia('(pointer: coarse)').matches;
