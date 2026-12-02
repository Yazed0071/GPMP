export const IS_DEMO = import.meta.env.MODE === 'demo';

// The folder the website is served from: "/" normally, "/GPMP/" on GitHub Pages
export const BASE_URL = import.meta.env.BASE_URL;

// Address of a file in public/ (e.g. the logo) that also works under a sub-folder
export function asset(path) {
  return `${BASE_URL}${String(path).replace(/^\//, '')}`;
}

// Shown under the login form and in the demo badge
export const DEMO_PASSWORD_HINT = 'Gpmp@2026';
