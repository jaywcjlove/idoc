import path from 'path';
import { formatChapters, getFormatChapter } from '../src/utils/chapters.js';
import { config, isActive, isIncludesDocs, isScope } from '../src/utils/conf.js';
import { withFixture } from '../test-utils/fixture.js';

describe('chapters and scope', () => {
  it('formats chapter paths, folders, README files, and external links', async () => {
    await withFixture(
      {
        'idoc.yml': 'site: DemoSite',
        'docs/guide.md': 'Guide\n===\n',
      },
      async (root) => {
        const current = path.join(root, 'dist/guide.html');
        expect(getFormatChapter({ 'guide.md': 'Guide' }, current)).toMatchObject({
          label: 'Guide',
          isFolder: false,
          active: true,
        });
        expect(getFormatChapter({ 'api/': 'API' }, current)).toMatchObject({
          label: 'API',
          isFolder: true,
        });
        expect(getFormatChapter({ 'README.md': 'Home' }, current).to).toMatch(/index\.html$/);
        expect(getFormatChapter({ 'README.zh.md': '首页' }, current).to).toMatch(/index\.zh\.html$/);
        expect(getFormatChapter({ 'https://example.com': 'Site' }, current)).toMatchObject({
          href: 'https://example.com',
          isFolder: false,
        });
      },
    );
  });

  it('filters chapters by public and private scopes', async () => {
    await withFixture(
      {
        'idoc.yml': `
site: DemoSite
menus:
  Docs: docs.html docs
  Blog: blog.html blog
`.trim(),
        'docs/guide.md': 'Guide\n===\n',
      },
      async (root) => {
        const chapters = [{ 'docs/guide.md': 'Guide' }, { 'blog/post.md': 'Post' }, { 'other.md': 'Other' }];
        config.data.scope = ['docs', 'blog'];
        config.data.scopePrivate = ['blog'];

        const docsChapters = formatChapters(chapters, path.join(root, 'dist/docs/guide.html'));
        expect(docsChapters.map((item) => item.label)).toEqual(['Guide']);

        const blogChapters = formatChapters(chapters, path.join(root, 'dist/blog/post.html'));
        expect(blogChapters.map((item) => item.label)).toEqual(['Post']);

        const outside = formatChapters(chapters, path.join(root, 'dist/index.html'));
        expect(outside).toEqual([]);

        config.data.scope = ['docs'];
        config.data.scopePrivate = ['docs/secret'];
        const publicWithPrivate = formatChapters(
          [{ 'docs/guide.md': 'Guide' }, { 'docs/secret/page.md': 'Secret' }],
          path.join(root, 'dist/docs/guide.html'),
        );
        expect(publicWithPrivate.map((item) => item.label)).toEqual(['Guide']);
      },
    );
  });

  it('detects scoped and active output paths', async () => {
    await withFixture({ 'idoc.yml': 'site: DemoSite', 'docs/guide.md': 'Guide\n===\n' }, async (root) => {
      const guide = path.join(root, 'dist/docs/guide.html');
      expect(isScope(guide, 'docs')).toBe(true);
      expect(isScope(guide)).toBe(false);
      expect(isActive(guide, guide)).toBe(true);
      expect(isActive(path.join(root, 'dist/docs/index.html'), guide)).toBe(true);
      expect(isActive(path.join(root, 'dist/blog/index.html'), guide)).toBe(false);
      expect(isIncludesDocs(path.join(root, 'docs/guide.md'))).toBe(true);
      expect(isIncludesDocs(path.join(root, 'README.md'))).toBe(false);
      expect(config.getRelativePath(guide)).toBe('../');
      expect(config.getRelativePath(path.join(root, 'dist/index.html'))).toBe('');
    });
  });
});
