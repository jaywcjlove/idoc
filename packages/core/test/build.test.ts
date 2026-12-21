import fs from 'fs-extra';
import path from 'path';
import { build, getOutput } from '../src/scripts/build.js';
import { formatHTML } from '../src/markdown/markdown.js';
import { config } from '../src/utils/conf.js';
import { readHtmlTitle, withFixture } from '../test-utils/fixture.js';

describe('build output', () => {
  it('maps README.md to index.html and keeps other markdown names', async () => {
    await withFixture(
      {
        'idoc.yml': 'site: Storbit',
        'docs/terms-of-service.md': 'Terms of Service\n===\n',
        'README.md': '<h1>Storbit</h1>\n',
      },
      async (root) => {
        expect(getOutput(path.join(root, 'README.md'))).toBe(path.join(root, 'dist/index.html'));
        expect(getOutput(path.join(root, 'docs/terms-of-service.md'))).toBe(
          path.join(root, 'dist/terms-of-service.html'),
        );
      },
    );
  });

  it('builds the homepage without using the terms page title', async () => {
    await withFixture(
      {
        'idoc.yml': `
site: Storbit
tocs: false
sideEffectFiles:
  - README.md
`.trim(),
        'docs/terms-of-service.md': `
Terms of Service
===

Welcome to Storbit.
`.trim(),
        'README.md': `
<div align="center">
  <h1>Storbit</h1>
</div>

Storbit is a macOS menu bar utility.
`.trim(),
      },
      async (root) => {
        await build();

        const indexHtml = await fs.readFile(path.join(root, 'dist/index.html'), 'utf8');
        const termsHtml = await fs.readFile(path.join(root, 'dist/terms-of-service.html'), 'utf8');

        expect(readHtmlTitle(termsHtml)).toBe('Terms of Service Storbit');
        expect(readHtmlTitle(indexHtml)).toBe('Storbit Storbit');
        expect(readHtmlTitle(indexHtml)).not.toContain('Terms of Service');
        expect(await fs.pathExists(path.join(root, 'dist/css/main.css'))).toBe(true);
        expect(await fs.pathExists(path.join(root, 'dist/sitemap.txt'))).toBe(true);
      },
    );
  });

  it('formats html and can minify when configured', async () => {
    await withFixture({ 'idoc.yml': 'site: DemoSite' }, async () => {
      const pretty = await formatHTML('<div>  <p>Hello</p>  </div>');
      expect(pretty).toContain('<p>Hello</p>');

      config.data.minify = true;
      const minified = await formatHTML('<div>  <p>Hello</p>  </div>');
      expect(minified.replace(/\s+/g, '')).toContain('<p>Hello</p>');
    });
  });
});
