/**
 * Helpers for URLs that come from data (a server, a user), which are not trusted.
 */

/** The protocols of the image URLs of untrusted data: the network and the memory of the page, and images written in the URL. */
const IMAGE_PROTOCOLS = ['http:', 'https:', 'blob:'];

/**
 * The URL of an image from untrusted data, when it can be given to an `img`: an `http:`, `https:` or `blob:` URL, a URL
 * relative to the page, or a `data:image/…` URL; else `null` (`javascript:`, `data:text/html`, a value that is not a
 * string). The text is returned as given, without the spaces around it.
 */
export const getSafeImageUrl = (url: unknown): string | null => {
  if (typeof url !== 'string' || url.trim() === '') {
    return null;
  }
  const text = url.trim();
  try {
    const { protocol, pathname } = new URL(text, (typeof document !== 'undefined' && document.baseURI) || 'http://localhost/');
    return IMAGE_PROTOCOLS.includes(protocol) || (protocol === 'data:' && pathname.toLowerCase().startsWith('image/')) ? text : null;
  } catch {
    return null;
  }
};
