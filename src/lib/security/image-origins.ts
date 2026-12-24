/**
 * Where the images on the admin's screens come from: journey photos from our
 * CDN, and article images from Wikimedia, which every published guide uses.
 * The content security policy allows only these, and the article preview
 * says so for an image from anywhere else.
 */
export const IMAGE_ORIGINS: readonly string[] = [
  "https://cdn.momentbook.app",
  "https://cdn-dev.momentbook.app",
  "https://upload.wikimedia.org",
];

export function isAllowedImageUrl(url: string): boolean {
  try {
    return IMAGE_ORIGINS.includes(new URL(url).origin);
  } catch {
    return false;
  }
}
