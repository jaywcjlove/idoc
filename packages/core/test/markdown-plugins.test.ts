import path from 'path';
import { getDescription, getPrevOrNextPage, isOutReadme } from '../src/markdown/utils.js';
import { getTocsTree } from '../src/markdown/tocsTree.js';
import { getCodeMeta, codePreviewWarpperStyle } from '../src/markdown/codePreview.js';
import { addCopyButton, copyButton } from '../src/markdown/copyButton.js';
import rehypeUrls from '../src/markdown/rehype-urls.js';
import { config } from '../src/utils/conf.js';
import { withFixture } from '../test-utils/fixture.js';

function text(value: string) {
  return { type: 'text' as const, value };
}

function element(tagName: string, children: unknown[] = [], properties: Record<string, unknown> = {}) {
  return { type: 'element' as const, tagName, properties, children };
}

describe('markdown helpers', () => {
  it('returns undefined when a document has no description paragraph', () => {
    const tree = { type: 'root', children: [element('h1', [text('Title')])] };
    expect(getDescription(tree as Parameters<typeof getDescription>[0])).toBeUndefined();
  });

  it('builds a nested table of contents tree and skips a shallower heading', () => {
    const tree = getTocsTree([
      { number: 2, label: 'Install', href: 'install' },
      { number: 3, label: 'npm', href: 'npm' },
      { number: 3, label: 'yarn', href: 'yarn' },
      { number: 2, label: 'Usage', href: 'usage' },
      { number: 4, label: 'Deep', href: 'deep' },
      { number: 1, label: 'Ignored', href: 'ignored' },
    ]);

    expect(tree).toEqual([
      {
        number: 2,
        label: 'Install',
        href: 'install',
        children: [
          { number: 3, label: 'npm', href: 'npm' },
          { number: 3, label: 'yarn', href: 'yarn' },
        ],
      },
      { number: 2, label: 'Usage', href: 'usage' },
    ]);
  });

  it('parses idoc preview metadata from a code fence', () => {
    expect(getCodeMeta('idoc:preview')).toEqual({ preview: true, iframe: false });
    expect(getCodeMeta('idoc:preview:iframe')).toEqual({ preview: true, iframe: true });
    expect(getCodeMeta('js')).toEqual({ preview: false, iframe: false });
  });

  it('rewrites a preview wrapper from pre/code into div/pre', () => {
    const node = element('pre', [element('code', [text('<div></div>')])], {
      className: ['idoc-demo-warpper'],
    });
    codePreviewWarpperStyle(node as Parameters<typeof codePreviewWarpperStyle>[0]);
    expect(node.tagName).toBe('div');
    expect(node.children[0]).toMatchObject({ tagName: 'pre' });
  });

  it('adds a copy button to language and plain pre blocks', () => {
    const language = element('pre', [element('code', [text('const a = 1')])], {
      className: ['language-js'],
    });
    addCopyButton(language as Parameters<typeof addCopyButton>[0]);
    expect(language.children.at(-1)).toMatchObject({ tagName: 'div', properties: { className: ['copied'] } });

    const plain = element('pre', [element('code', [text('plain')])]);
    addCopyButton(plain as Parameters<typeof addCopyButton>[0]);
    expect(plain.children.at(-1)).toMatchObject({ tagName: 'div' });

    const preview = element('pre', [element('code', [text('demo')])], {
      className: ['language-html'],
      dataMeta: 'preview',
    });
    addCopyButton(preview as Parameters<typeof addCopyButton>[0]);
    expect(preview.children).toHaveLength(1);

    expect(copyButton().children).toHaveLength(2);
  });
});

describe('rehypeUrls and page navigation', () => {
  it('rewrites markdown links, including homepage README links', async () => {
    await withFixture(
      {
        'idoc.yml': 'site: DemoSite',
        'docs/guide.md': 'Guide\n===\n',
        'docs/README.md': 'Docs\n===\n',
        'README.md': 'Home\n===\n',
      },
      async (root) => {
        const fromReadme = path.join(root, 'README.md');
        const docsLink = element('a', [text('Guide')], { href: 'docs/guide.md' });
        rehypeUrls(docsLink as Parameters<typeof rehypeUrls>[0], fromReadme);
        expect(docsLink.properties.href).toBe('guide.html');

        const readmeLink = element('a', [text('Docs')], { href: 'docs/README.md' });
        rehypeUrls(readmeLink as Parameters<typeof rehypeUrls>[0], fromReadme);
        expect(readmeLink.properties.href).toBe('index.html');

        const fromGuide = path.join(root, 'docs/guide.md');
        const sibling = element('a', [text('Docs')], { href: 'README.md' });
        rehypeUrls(sibling as Parameters<typeof rehypeUrls>[0], fromGuide);
        expect(sibling.properties.href).toBe('index.html');

        const external = element('a', [text('GitHub')], { href: 'https://github.com/jaywcjlove/idoc' });
        rehypeUrls(external as Parameters<typeof rehypeUrls>[0], fromGuide);
        expect(external.properties.href).toBe('https://github.com/jaywcjlove/idoc');

        expect(isOutReadme(fromReadme)).toBe(true);
        expect(isOutReadme(fromGuide)).toBe(false);
      },
    );
  });

  it('resolves previous and next pages from chapters', async () => {
    await withFixture(
      {
        'idoc.yml': 'site: DemoSite',
        'docs/a.md': 'A\n===\n',
        'docs/b.md': 'B\n===\n',
        'docs/c.md': 'C\n===\n',
      },
      async (root) => {
        const chapters = [
          { from: path.join(root, 'docs/a.md'), label: 'A', isFolder: false },
          { from: path.join(root, 'docs/folder'), label: 'Folder', isFolder: true },
          { from: path.join(root, 'docs/b.md'), label: 'B', isFolder: false },
          { from: path.join(root, 'docs/c.md'), label: 'C', isFolder: false },
        ];
        const mdPath = path.join(root, 'docs/b.md');
        const htmlPath = path.join(root, 'dist/b.html');

        expect(getPrevOrNextPage('prev', {}, chapters, mdPath, htmlPath).label).toBe('A');
        expect(getPrevOrNextPage('next', {}, chapters, mdPath, htmlPath).label).toBe('C');
        expect(getPrevOrNextPage('next', { raw: 'docs/a.md', label: 'Custom A' }, chapters, mdPath, htmlPath).label).toBe(
          'Custom A',
        );
        expect(getPrevOrNextPage('prev', { label: 'Back' }, chapters, mdPath, htmlPath).label).toBe('Back');
        expect(config.data.dir).toBe(path.join(root, 'docs'));
      },
    );
  });
});
