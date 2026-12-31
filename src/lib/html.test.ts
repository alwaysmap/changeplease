import { describe, it, expect } from 'vitest';
import { escapeHtml } from './html';

describe('escapeHtml', () => {
  it('escapes all HTML special characters', () => {
    expect(escapeHtml(`<a href="x" title='y'>a & b</a>`)).toBe(
      '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;a &amp; b&lt;/a&gt;',
    );
  });

  it('leaves plain strings unchanged', () => {
    expect(escapeHtml('Purple Door Coffee')).toBe('Purple Door Coffee');
  });
});
