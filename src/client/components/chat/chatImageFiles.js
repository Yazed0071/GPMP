const IMAGE_EXTENSIONS = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
};

export const CHAT_IMAGE_TYPES = Object.keys(IMAGE_EXTENSIONS).join(',');

export function isChatImageMime(type) {
  return Object.hasOwn(IMAGE_EXTENSIONS, type);
}

export function isChatImageFile(file) {
  return isChatImageMime(file.type) || (!file.type && /\.(png|jpe?g|gif|webp)$/i.test(file.name));
}

// Some browsers expose screenshots in clipboard items, while others fill the files list.
export function clipboardImages(clipboard) {
  if (!clipboard) return [];
  const files = Array.from(clipboard.files || []).filter(isChatImageFile);
  const images = files.length ? files : Array.from(clipboard.items || [])
    .filter((item) => item.kind === 'file' && (isChatImageMime(item.type) || !item.type))
    .map((item) => item.getAsFile())
    .filter((file) => file && isChatImageFile(file));

  return images.map((file) => {
    const expected = IMAGE_EXTENSIONS[file.type];
    const current = /\.(png|jpe?g|gif|webp)$/i.exec(file.name)?.[0].toLowerCase();
    if (!expected || current === expected || (current === '.jpeg' && expected === '.jpg')) return file;
    return new File([file], `pasted-image${expected}`, { type: file.type, lastModified: file.lastModified });
  });
}
