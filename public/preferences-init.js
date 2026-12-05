(() => {
  let language = 'en';
  let theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  try {
    if (localStorage.getItem('gpmp-language') === 'ar') language = 'ar';
    const savedTheme = localStorage.getItem('gpmp-theme');
    if (savedTheme === 'dark' || savedTheme === 'light') theme = savedTheme;
  } catch {
    // Continue with the defaults when storage is unavailable.
  }
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  document.documentElement.dataset.theme = theme;
})();
