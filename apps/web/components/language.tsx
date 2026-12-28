'use client';
import { useEffect, useSyncExternalStore } from 'react';
import { indonesian } from '../lib/indonesian';
type Locale = 'en' | 'id';
const translate =
  (locale: Locale) =>
  (key: string, ...values: unknown[]) => {
    const message =
      locale === 'id' && Object.hasOwn(indonesian, key) ? indonesian[key] : key;
    return values.length
      ? message.replace(/\{(\d+)\}/g, (_, i) => String(values[Number(i)] ?? ''))
      : message;
  };
const translators = { en: translate('en'), id: translate('id') };
const key = 'pf_language';
function subscribe(change: () => void) {
  window.addEventListener('storage', change);
  window.addEventListener(key, change);
  return () => {
    window.removeEventListener('storage', change);
    window.removeEventListener(key, change);
  };
}
let fallback: Locale = 'en';
function read(): Locale {
  try {
    return localStorage.getItem(key) === 'id' ? 'id' : 'en';
  } catch {
    return fallback;
  }
}
export function useLanguage() {
  const preference = useSyncExternalStore<Locale | null>(
    subscribe,
    read,
    () => null,
  );
  const lang = preference ?? 'en';
  return {
    lang,
    ready: preference !== null,
    tr: translators[lang],
    t: (en: string, id: string) => (lang === 'id' ? id : en),
  };
}
export function DocumentLanguage() {
  const { lang, ready } = useLanguage();
  useEffect(() => {
    if (ready) document.documentElement.lang = lang;
  }, [lang, ready]);
  return null;
}
export function LanguageToggle() {
  const { t, ready } = useLanguage();
  function toggle() {
    fallback = read() === 'id' ? 'en' : 'id';
    try {
      localStorage.setItem(key, fallback);
    } catch {
      /* In-memory preference */
    }
    window.dispatchEvent(new Event(key));
  }
  return (
    <button
      className="pf-lang"
      type="button"
      disabled={!ready}
      onClick={toggle}
      aria-label={t('Bahasa Indonesia', 'English')}
    >
      <svg
        width="17"
        height="17"
        viewBox="0 0 24 24"
        stroke="currentColor"
        fill="none"
        strokeWidth="1.55"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9.5" />
        <ellipse cx="12" cy="12" rx="4.2" ry="9.5" />
        <path d="M3 12h18" />
      </svg>
      {t('ID', 'EN')}
    </button>
  );
}
