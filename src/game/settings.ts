// Player preferences, kept between visits.
import { LANGUAGES, type Language } from '../i18n';
import { parseBindings, type Bindings } from './input/bindings';

const KEY = 'nutcracker.settings.v1';

export type Settings = { music: number; effects: number; hints: boolean; language: Language; bindings?: Bindings };

const DEFAULTS: Omit<Settings, 'language'> = { music: .6, effects: .8, hints: true };

/**
 * The game's language on first launch: the first of the device's languages the game speaks
 * ("kk-KZ" counts as Kazakh), English otherwise. A choice made in Settings wins after that.
 */
export function deviceLanguage(preferred: readonly string[]): Language {
  for (const tag of preferred) {
    const base = tag.toLowerCase().split('-')[0] as Language;
    if (LANGUAGES.includes(base)) return base;
  }
  return 'en';
}

const volume = (n: unknown, fallback: number) => (typeof n === 'number' && n >= 0 && n <= 1 ? n : fallback);

export function readSettings(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    return {
      bindings: parseBindings(raw.bindings),
      music: volume(raw.music, DEFAULTS.music),
      effects: volume(raw.effects, DEFAULTS.effects),
      hints: typeof raw.hints === 'boolean' ? raw.hints : DEFAULTS.hints,
      language: LANGUAGES.includes(raw.language as Language) ? raw.language as Language : deviceLanguage(navigator.languages),
    };
  } catch { return { ...DEFAULTS, language: deviceLanguage(navigator.languages) }; }
}

export function saveSettings(settings: Settings) {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* settings stay for this session only */ }
}
