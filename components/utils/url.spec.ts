import { describe, expect, it, vi } from 'vitest';
import { getSafeImageUrl } from './url';

describe('getSafeImageUrl', () => {
  it.each([
    'https://example.com/a.png',
    'http://example.com/a.png',
    '//example.com/a.png',
    '/avatars/a.png',
    'a.png',
    'blob:https://example.com/1-2',
    'data:image/png;base64,AAAA',
  ])('keeps %s', url => {
    expect(getSafeImageUrl(url)).toBe(url);
  });

  it.each(['file:///opt/app/index.html', 'capacitor://localhost/', 'tauri://localhost/index.html', 'app://bundle/index.html'])(
    'on a page of %s, keeps a relative URL, and no absolute one of its scheme',
    base => {
      vi.stubGlobal('document', { baseURI: base });
      const kept = ['avatars/a.png', '/a.png', 'https://example.com/a.png', 'data:image/png;base64,AAAA'];
      const refused = [`${new URL(base).protocol}///etc/passwd`, '//other.host/a.png', 'javascript:alert(1)', 'data:text/html,x'];

      expect(kept.map(getSafeImageUrl)).toEqual(kept);
      expect(refused.map(getSafeImageUrl)).toEqual(refused.map(() => null));
      vi.unstubAllGlobals();
    },
  );

  it('removes the spaces around a URL', () => {
    expect(getSafeImageUrl('  /a.png ')).toBe('/a.png');
  });

  it.each([
    'javascript:alert(1)',
    ' JavaScript:alert(1)',
    'java\tscript:alert(1)',
    'vbscript:x',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    'http://[',
    '',
    '  ',
  ])('refuses %s', url => {
    expect(getSafeImageUrl(url)).toBeNull();
  });

  it.each([undefined, null, 42, {}, ['/a.png'], { toString: () => '/a.png' }])('refuses %s, not a string', value => {
    expect(getSafeImageUrl(value)).toBeNull();
  });
});
