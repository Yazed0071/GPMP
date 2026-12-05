import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { getLocale, readLanguage, readTheme, translate, writePreference } from '../i18n/locale.js';

const LocaleContext = createContext(null);

export function LocaleProvider({ children }) {
  const [language, updateLanguage] = useState(readLanguage);
  const [theme, setTheme] = useState(readTheme);

  useLayoutEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    document.title = translate(language, 'GPMP - Graduation Project Management Platform');
  }, [language]);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-color-scheme: dark)');
    function handleSystemChange(event) {
      if (!readTheme(null)) setTheme(event.matches ? 'dark' : 'light');
    }
    preference.addEventListener('change', handleSystemChange);
    return () => preference.removeEventListener('change', handleSystemChange);
  }, []);

  const setLanguage = useCallback((nextLanguage) => {
    document.documentElement.lang = nextLanguage;
    document.documentElement.dir = nextLanguage === 'ar' ? 'rtl' : 'ltr';
    writePreference('language', nextLanguage);
    updateLanguage(nextLanguage);
  }, []);

  const selectTheme = useCallback((nextTheme) => {
    writePreference('theme', nextTheme);
    setTheme(nextTheme);
  }, []);

  const t = useCallback((source, values, arabic) => translate(language, source, values, arabic), [language]);
  const value = useMemo(() => ({
    t, language, locale: getLocale(language), theme, setLanguage, setTheme: selectTheme,
  }), [t, language, theme, setLanguage, selectTheme]);

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  return useContext(LocaleContext);
}
