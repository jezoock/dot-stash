/**
 * Helpers for URLs that come from data (a server, a user), which are not trusted.
 */

/** The protocols of the image URLs of untrusted data: the network and the memory of the page, and images written in the URL. */
const IMAGE_PROTOCOLS = ['http:', 'https:', 'blob:'];

/** Whether a URL has no scheme: what the URL parser ignores (spaces, controls, tabs, new lines) is left out. */
const isRelative = (url: string) => !/^[a-z][a-z0-9+.-]*:/i.test(url.replace(/[^\x21-\x7e]/g, ''));

/**
 * The URL of an image from untrusted data, when it can be given to an `img`: an `http:`, `https:` or `blob:` URL, a URL
 * relative to the page that stays on its scheme and host (an application page: `file:`, `capacitor:`, `tauri:`, `app:`),
 * or a `data:image/…` URL; else `null` (`javascript:`, `data:text/html`, a value that is not a string). The text is
 * returned as given, without the spaces around it.
 */
export const getSafeImageUrl = (url: unknown): string | null => {
  if (typeof url !== 'string' || url.trim() === '') {
    return null;
  }
  const text = url.trim();
  try {
    const page = new URL((typeof document !== 'undefined' && document.baseURI) || 'http://localhost/');
    const { protocol, host, pathname } = new URL(text, page);

    if (protocol === 'data:') {
      return pathname.toLowerCase().startsWith('image/') ? text : null;
    }
    if (IMAGE_PROTOCOLS.includes(protocol)) {
      return text;
    }
    return protocol !== 'javascript:' && protocol === page.protocol && host === page.host && isRelative(text) ? text : null;
  } catch {
    return null;
  }
};
