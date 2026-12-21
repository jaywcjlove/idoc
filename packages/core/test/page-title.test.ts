import fs from 'fs-extra';
import path from 'path';
import { compilation } from '../src/scripts/build.js';
import { config } from '../src/utils/conf.js';
import { readHtmlTitle, withFixture } from '../test-utils/fixture.js';

const storbitFixture = {
  'idoc.yml': `
site: Storbit
tocs: false
sideEffectFiles:
  - README.md
  - README.zh.md
`.trim(),
  'docs/terms-of-service.md': `
Terms of Service
===

Welcome to Storbit.
`.trim(),
  'docs/privacy-policy.md': `
Privacy Policy
===

Thank you for using Storbit.
`.trim(),
  'README.md': `
<div align="center">
  <h1>Storbit</h1>
</div>

Storbit is a macOS menu bar utility.
`.trim(),
  'README.zh.md': `
<div align="center">
  <h1>Storbit</h1>
</div>

Storbit 是一款 macOS 菜单栏工具。

<!--idoc:config:
title: Storbit
-->
`.trim(),
};

describe('page titles', () => {
  it('keeps Terms of Service on the terms page and uses the homepage h1 for README.md', async () => {
    await withFixture(storbitFixture, async (root) => {
      const assetPath = (suffix: string) => config.data.asset.find((item) => item.path.endsWith(suffix))!.path;

      await compilation(assetPath('docs/terms-of-service.md'));
      await compilation(assetPath('README.md'));
      await compilation(assetPath('README.zh.md'));

      const indexHtml = await fs.readFile(path.join(root, 'dist/index.html'), 'utf8');
      const termsHtml = await fs.readFile(path.join(root, 'dist/terms-of-service.html'), 'utf8');
      const indexZhHtml = await fs.readFile(path.join(root, 'dist/index.zh.html'), 'utf8');

      expect(readHtmlTitle(termsHtml)).toBe('Terms of Service Storbit');
      expect(readHtmlTitle(indexHtml)).toBe('Storbit Storbit');
      expect(readHtmlTitle(indexHtml)).not.toContain('Terms of Service');
      expect(readHtmlTitle(indexZhHtml)).toBe('Storbit Storbit');
    });
  });

  it('does not leak a previous page title into a later page without its own heading', async () => {
    await withFixture(
      {
        'idoc.yml': `
site: DemoSite
title: Global Fallback
`.trim(),
        'docs/terms-of-service.md': `
Terms of Service
===

Welcome.
`.trim(),
        'docs/no-heading.md': `
This page has no heading.
`.trim(),
      },
      async (root) => {
        const assetPath = (suffix: string) => config.data.asset.find((item) => item.path.endsWith(suffix))!.path;
        await compilation(assetPath('docs/terms-of-service.md'));
        await compilation(assetPath('docs/no-heading.md'));

        const termsHtml = await fs.readFile(path.join(root, 'dist/terms-of-service.html'), 'utf8');
        const noHeadingHtml = await fs.readFile(path.join(root, 'dist/no-heading.html'), 'utf8');

        expect(readHtmlTitle(termsHtml)).toBe('Terms of Service DemoSite');
        expect(readHtmlTitle(noHeadingHtml)).toBe('Global Fallback DemoSite');
        expect(config.data.title).toBe('Global Fallback');
      },
    );
  });

  it('lets a page comment config override the extracted heading', async () => {
    await withFixture(
      {
        'idoc.yml': 'site: DemoSite',
        'docs/custom.md': `
<!--idoc:config:
title: Custom Title
-->

Ignored Heading
===
`.trim(),
      },
      async (root) => {
        const custom = config.data.asset.find((item) => item.path.endsWith('docs/custom.md'))!;
        await compilation(custom.path);
        const html = await fs.readFile(path.join(root, 'dist/custom.html'), 'utf8');
        expect(readHtmlTitle(html)).toBe('Custom Title DemoSite');
      },
    );
  });
});
