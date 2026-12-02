export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// A link must start with http:// or https:// (same rule as the backend)
export function isWebLink(text) {
  return /^https?:\/\/\S+$/i.test(text.trim());
}
