// Player preferences, kept between visits.
import { LANGUAGES, type Language } from '../i18n';

const KEY = 'nutcracker.settings.v1';

export type Settings = { music: number; effects: number; hints: boolean; language: Language };

const DEFAULTS: Settings = { music: .6, effects: .8, hints: true, language: 'ru' };

const volume = (n: unknown, fallback: number) => (typeof n === 'number' && n >= 0 && n <= 1 ? n : fallback);

export function readSettings(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    return {
      music: volume(raw.music, DEFAULTS.music),
      effects: volume(raw.effects, DEFAULTS.effects),
      hints: typeof raw.hints === 'boolean' ? raw.hints : DEFAULTS.hints,
      language: LANGUAGES.includes(raw.language as Language) ? raw.language as Language : DEFAULTS.language,
    };
  } catch { return { ...DEFAULTS }; }
}

export function saveSettings(settings: Settings) {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* settings stay for this session only */ }
}
