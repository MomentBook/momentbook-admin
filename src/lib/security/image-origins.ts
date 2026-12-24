/**
 * Where the images on the admin's screens come from: journey photos from our
 * CDN, and article images from Wikimedia, which every published guide uses.
 * The content security policy allows these and the origin the environment
 * names, and the article preview shows a link for an image from elsewhere.
 */
export const IMAGE_ORIGINS: readonly string[] = [
  "https://cdn.momentbook.app",
  "https://cdn-dev.momentbook.app",
  // The same two CDNs under the addresses the API gave out until 2026-07-22,
  // which it returns unchanged for a journey stored with them.
  "https://d1mnbpnyxoksha.cloudfront.net",
  "https://d17831w57uibmm.cloudfront.net",
  "https://upload.wikimedia.org",
];

export function isAllowedImageUrl(url: string): boolean {
  try {
    return IMAGE_ORIGINS.includes(new URL(url).origin);
  } catch {
    return false;
  }
}
