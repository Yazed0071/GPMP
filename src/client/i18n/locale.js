import { arabicMessages } from './ar.js';

const STORAGE_PREFIX = 'gpmp-';

function readPreference(key) {
  try {
    return localStorage.getItem(`${STORAGE_PREFIX}${key}`);
  } catch {
    return null;
  }
}

export function writePreference(key, value) {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${key}`, value);
  } catch {
    // Preferences still work for the current tab when storage is unavailable.
  }
}

export function readLanguage() {
  return readPreference('language') === 'ar' ? 'ar' : 'en';
}

export function readTheme(fallback = globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') {
  const stored = readPreference('theme');
  return stored === 'light' || stored === 'dark' ? stored : fallback;
}

export function translateCurrent(source, values, arabic) {
  return translate(globalThis.document?.documentElement.lang, source, values, arabic);
}

export function getLocale(language = globalThis.document?.documentElement.lang) {
  return language === 'ar' ? 'ar-SA-u-ca-gregory' : 'en-US';
}

export function translate(language, source, values, arabic) {
  if (typeof source !== 'string') return source;
  const message = language === 'ar'
    ? arabic ?? (Object.hasOwn(arabicMessages, source) ? arabicMessages[source] : source)
    : source;
  return values ? message.replace(/\{(\w+)\}/g, (match, key) => Object.hasOwn(values, key) ? values[key] : match) : message;
}
