// Interface language. To add one: copy ru.ts to kk.ts / en.ts, translate, and list it below.
import { ru, type StringKey, type Strings } from './ru';

const DICTIONARIES = { ru } satisfies Record<string, Strings>;

export type Language = keyof typeof DICTIONARIES;
export const LANGUAGES = Object.keys(DICTIONARIES) as Language[];
export type { StringKey };

let current: Strings = ru;

export function setLanguage(language: Language) {
  current = DICTIONARIES[language];
  document.documentElement.lang = language;
  translatePage();
}

export function t(key: StringKey, values: Record<string, string | number> = {}) {
  return current[key].replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ''));
}

export const languageName = (language: Language) => DICTIONARIES[language]['language.name'];

/** Fills every element marked data-text="key" in index.html. */
export function translatePage(root: ParentNode = document) {
  for (const node of root.querySelectorAll<HTMLElement>('[data-text]')) {
    const key = node.dataset.text as StringKey;
    if (key in current) node.textContent = t(key);
  }
}
