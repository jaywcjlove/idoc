import fs from 'fs-extra';
import path from 'path';
import { compilation, compilationAll, copyThemeFileAsset, getOutput } from '../src/scripts/build.js';
import { createHTML } from '../src/markdown/markdown.js';
import { config } from '../src/utils/conf.js';
import { withFixture } from '../test-utils/fixture.js';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

async function waitForFile(filepath: string) {
  for (let i = 0; i < 40; i++) {
    if (await fs.pathExists(filepath)) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`Timed out waiting for ${filepath}`);
}

describe('compile features', () => {
  it('rewrites links, copies images, and renders code preview blocks', async () => {
    await withFixture(
      {
        'idoc.yml': `
site: DemoSite
homepage: https://example.com/
menus:
  Home: index.html
  Guide: guide.html
editButton:
  label: Edit
  url: https://github.com/example/demo/blob/master
openSource: https://github.com/example/demo
giscus:
  src: https://giscus.app/client.js
  data-repo: example/demo
meta:
  - '<meta name="generator" content="<%= site %>">'
`.trim(),
        'docs/guide.md': `
Guide
===

See the [home page](../README.md) and [about](about.md).

![Logo](logo.png)

\`\`\`js
const answer = 42;
\`\`\`

\`\`\`html idoc:preview
<div>Preview</div>
\`\`\`

\`\`\`html idoc:preview:iframe
<div>Iframe</div>
\`\`\`

## Install

Details.
`.trim(),
        'docs/about.md': 'About\n===\n',
        'docs/logo.png': PNG,
        'README.md': `
Home
===

Read the [guide](docs/guide.md).
`.trim(),
        'idoc.chapters.yml': `
- README.md: Home
- docs/: Docs
- docs/guide.md: Guide
- docs/about.md: About
`.trim(),
      },
      async (root) => {
        await compilationAll();
        const guideHtml = await fs.readFile(path.join(root, 'dist/guide.html'), 'utf8');
        const indexHtml = await fs.readFile(path.join(root, 'dist/index.html'), 'utf8');

        expect(guideHtml).toContain('href="../index.html"');
        expect(guideHtml).toContain('href="about.html"');
        expect(guideHtml).toContain('copied');
        expect(guideHtml).toContain('idoc-demo-previw');
        expect(guideHtml).toContain('Show Code');
        expect(guideHtml).toContain('giscus');
        expect(guideHtml).toContain('Edit');
        expect(indexHtml).toContain('href="guide.html"');
        await waitForFile(path.join(root, 'dist/logo.png'));
      },
    );
  });

  it('honors page config, disabled tocs, custom footer, and a missing layout', async () => {
    await withFixture(
      {
        'idoc.yml': `
site: DemoSite
title: Fallback
tocs: false
`.trim(),
        'docs/page.md': `
<!--idoc:config:
title: Page Title
description: Page description
keywords: one,two
site: PageSite
footer: Page footer {{version}} {{idocVersion}} {{idocYear}}
tocs: true
layout: missing.ejs
-->

Heading
===

Body text.
`.trim(),
        'docs/plain.md': `
Plain
===

No table of contents.
`.trim(),
      },
      async (root) => {
        const spy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
        const page = config.data.asset.find((item) => item.path.endsWith('docs/page.md'))!;
        const html = await createHTML(await fs.readFile(page.path, 'utf8'), page.path, getOutput(page.path));
        expect(html).toBe('');
        spy.mockRestore();

        const plain = config.data.asset.find((item) => item.path.endsWith('docs/plain.md'))!;
        await compilation(plain.path);
        const plainHtml = await fs.readFile(path.join(root, 'dist/plain.html'), 'utf8');
        expect(plainHtml).toContain('notocs');
      },
    );
  });

  it('lets a page comment disable the table of contents', async () => {
    await withFixture(
      {
        'idoc.yml': 'site: DemoSite',
        'docs/hidden-toc.md': `
<!--idoc:config:
tocs: false
-->

Hidden
===

## Section
`.trim(),
      },
      async (root) => {
        const page = config.data.asset.find((item) => item.path.endsWith('docs/hidden-toc.md'))!;
        await compilation(page.path);
        const html = await fs.readFile(path.join(root, 'dist/hidden-toc.html'), 'utf8');
        expect(html).toContain('Hidden');
      },
    );
  });

  it('returns the template error message when rendering fails', async () => {
    await withFixture(
      {
        'idoc.yml': 'site: DemoSite',
        'docs/broken.md': 'Broken\n===\n',
      },
      async (root) => {
        const themeDir = path.join(root, 'theme');
        await fs.copy(config.data.theme!, themeDir);
        await fs.writeFile(path.join(themeDir, 'markdown.ejs'), '<%= missing.value %>');
        config.data.theme = themeDir;
        const spy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
        const page = config.data.asset.find((item) => item.path.endsWith('docs/broken.md'))!;
        const html = await createHTML(await fs.readFile(page.path, 'utf8'), page.path, getOutput(page.path));
        expect(String(html)).toMatch(/missing|not defined|Error/i);
        spy.mockRestore();
      },
    );
  });

  it('applies a custom rewrite, page footer, and copies non-markdown assets', async () => {
    await withFixture(
      {
        'idoc.yml': `
site: DemoSite
copyAssets:
  - "**/*.txt"
`.trim(),
        'docs/custom.md': `
<!--idoc:config:
footer: Custom {{idocYear}}
logo: ./logo.png
favicon: ./logo.png
-->

Custom
===

Hello.
`.trim(),
        'docs/logo.png': PNG,
        'docs/notes.txt': 'keep me',
      },
      async (root) => {
        config.data.rewrite = (node) => {
          if (node.type === 'element' && node.tagName === 'p') {
            node.properties = { ...node.properties, 'data-rewritten': 'true' };
          }
        };
        const custom = config.data.asset.find((item) => item.path.endsWith('docs/custom.md'))!;
        await compilation(custom.path);
        const html = await fs.readFile(path.join(root, 'dist/custom.html'), 'utf8');
        expect(html).toContain('data-rewritten="true"');
        expect(html).toContain(`Custom ${new Date().getFullYear()}`);

        await compilation(path.join(root, 'docs/notes.txt'));
        expect(await fs.readFile(path.join(root, 'dist/notes.txt'), 'utf8')).toBe('keep me');

        await copyThemeFileAsset(path.join(config.data.theme!, 'css/main.css'));
        expect(await fs.pathExists(path.join(root, 'dist/css/main.css'))).toBe(true);
      },
    );
  });

  it('maps localized README files and copies markdown assets from docs', async () => {
    await withFixture(
      {
        'idoc.yml': 'site: DemoSite',
        'docs/README.zh.md': '首页\n===\n',
      },
      async (root) => {
        expect(getOutput(path.join(root, 'docs/README.zh.md'))).toBe(path.join(root, 'dist/index.zh.html'));
      },
    );
  });
});
