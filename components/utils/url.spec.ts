import { describe, expect, it } from 'vitest';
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
