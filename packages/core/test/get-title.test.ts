import { getDescription, getTitle, isAbsoluteURL } from '../src/markdown/utils.js';

function text(value: string) {
  return { type: 'text' as const, value };
}

function element(tagName: string, children: unknown[] = []) {
  return { type: 'element' as const, tagName, properties: {}, children };
}

function root(children: unknown[]) {
  return { type: 'root' as const, children } as Parameters<typeof getTitle>[0];
}

describe('getTitle', () => {
  it('reads a top-level markdown h1', () => {
    expect(getTitle(root([element('h1', [text('Terms of Service')])]))).toBe('Terms of Service');
  });

  it('reads a nested html h1 used by homepage README files', () => {
    const tree = root([
      element('div', [
        element('h1', [text('Storbit')]),
        element('p', [text('简体中文')]),
      ]),
    ]);
    expect(getTitle(tree)).toBe('Storbit');
  });

  it('returns undefined when the document has no h1', () => {
    expect(getTitle(root([element('p', [text('Storbit is a macOS menu bar utility.')])]))).toBeUndefined();
  });
});

describe('getDescription', () => {
  it('reads the first paragraph with text', () => {
    const tree = root([
      element('p', [text('')]),
      element('p', [text('Storbit is a macOS menu bar utility.')]),
    ]);
    expect(getDescription(tree as Parameters<typeof getDescription>[0])).toBe(
      'Storbit is a macOS menu bar utility.',
    );
  });
});

describe('isAbsoluteURL', () => {
  it('detects absolute urls', () => {
    expect(isAbsoluteURL('https://wangchujiang.com/storbit/')).toBe(true);
    expect(isAbsoluteURL('docs/terms-of-service.html')).toBe(false);
  });
});
