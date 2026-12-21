import fs from 'fs-extra';
import os from 'os';
import path from 'path';
import { copyFile } from '../src/utils/copy.js';
import { CacheFile, cacheFile } from '../src/utils/cacheFileStat.js';
import { createSitemap } from '../src/utils/createSitemap.js';
import { log, output } from '../src/utils/log.js';
import { copyAsset, copyied } from '../src/markdown/copyAsset.js';
import { config, getOutputCurrentPath, transformLogoOrFavicon } from '../src/utils/conf.js';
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

describe('copy, cache, sitemap, and assets', () => {
  it('replaces template placeholders when copying a file', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'idoc-copy-'));
    const from = path.join(dir, 'from.txt');
    const to = path.join(dir, 'to.txt');
    await fs.writeFile(from, 'site={{site}} dir={{dir}}');
    await copyFile(from, to, { site: 'Demo', dir: 'docs' });
    expect(await fs.readFile(to, 'utf8')).toBe('site=Demo dir=docs');
    await fs.remove(dir);
  });

  it('stores, updates, loads, and removes file stats', async () => {
    const originalCwd = process.cwd();
    const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'idoc-cache-')));
    const filepath = path.join(root, 'README.md');
    try {
      process.chdir(root);
      await fs.writeFile(filepath, '# Demo\n');
      const cache = new CacheFile('.idoc');
      await cache.init(true);
      const stat = await fs.stat(filepath);
      cache.add({
        path: filepath,
        atime: stat.atime,
        mtime: stat.mtime,
        ctime: stat.ctime,
        birthtime: stat.birthtime,
      } as Parameters<typeof cache.add>[0]);
      expect(cache.get(filepath).mtime).toBeTruthy();
      await cache.update(filepath);
      await cache.save();
      cache.add({
        path: filepath,
        atime: stat.atime,
        mtime: stat.mtime,
        ctime: stat.ctime,
        birthtime: stat.birthtime,
      } as Parameters<typeof cache.add>[0]);
      cache.remove(filepath);
      cache.remove(filepath);
      expect(cache.get(filepath)).toEqual({});

      const loaded = new CacheFile('.idoc');
      await loaded.init(true);
      await loaded.load();
      expect(loaded.get(filepath).mtime).toBeTruthy();

      await cacheFile.init(false);
      await cacheFile.load();
      await cacheFile.save();
    } finally {
      process.chdir(originalCwd);
      await fs.remove(root);
    }
  });

  it('writes sitemap urls when a homepage is configured', async () => {
    await withFixture(
      {
        'idoc.yml': `
site: DemoSite
homepage: https://example.com/docs/
`.trim(),
        'docs/guide.md': 'Guide\n===\n',
        'docs/api/install.md': 'Install\n===\n',
        'docs/logo.png': PNG,
      },
      async (root) => {
        config.data.homepage = 'https://example.com/docs/';
        await fs.ensureDir(path.join(root, 'dist'));
        await createSitemap();
        const sitemap = await fs.readFile(path.join(root, 'dist/sitemap.txt'), 'utf8');
        expect(sitemap).toContain('https://example.com/docs/guide.html');
        expect(sitemap).toContain('https://example.com/docs/api/install.html');
        expect(sitemap).not.toContain('logo.png');
        expect(sitemap).not.toMatch(/https:\/\/example\.com\/[A-Za-z]:\//);
      },
    );
  });

  it('logs compiled and copied files', () => {
    const spy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    output()('/tmp/from.md', '/tmp/to.html');
    log()('/tmp/from.md');
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('copies local images and skips remote or missing assets', async () => {
    await withFixture(
      {
        'idoc.yml': 'site: DemoSite',
        'docs/guide.md': 'Guide\n===\n![Logo](logo.png)\n',
        'docs/logo.png': PNG,
      },
      async (root) => {
        const mdpath = path.join(root, 'docs/guide.md');
        const img = {
          type: 'element' as const,
          tagName: 'img',
          properties: { src: 'logo.png' },
          children: [],
        };
        copyAsset(img, mdpath);
        expect(img.properties.src).toContain('logo.png');
        await waitForFile(path.join(root, 'dist/logo.png'));

        const remote = {
          type: 'element' as const,
          tagName: 'img',
          properties: { src: 'https://example.com/logo.png' },
          children: [],
        };
        copyAsset(remote, mdpath);
        expect(remote.properties.src).toBe('https://example.com/logo.png');

        const missing = {
          type: 'element' as const,
          tagName: 'a',
          properties: { href: 'missing.pdf' },
          children: [],
        };
        copyAsset(missing, mdpath);

        const hash = {
          type: 'element' as const,
          tagName: 'a',
          properties: { href: '#install' },
          children: [],
        };
        copyAsset(hash, mdpath);

        copyied(path.join(root, 'docs'), path.join(root, 'dist/docs'));
      },
    );
  });

  it('transforms local, svg, and data-uri logos', async () => {
    await withFixture(
      {
        'idoc.yml': 'site: DemoSite',
        'logo.png': PNG,
        'logo.svg': '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
      },
      async (root) => {
        const png = transformLogoOrFavicon('logo.png');
        expect(png.path).toBe(path.join(root, 'logo.png'));
        expect(png.base64).toMatch(/^data:image\//);
        expect(getOutputCurrentPath(path.join(root, 'logo.png'))).toBe(path.join(root, 'dist/logo.png'));

        const svg = transformLogoOrFavicon({ raw: 'logo.svg' });
        expect(svg.code).toContain('<svg');

        const dataUri = transformLogoOrFavicon('data:image/png;base64,abc');
        expect(dataUri.base64).toBe('data:image/png;base64,abc');

        const missing = transformLogoOrFavicon('missing.png');
        expect(missing.path).toBeUndefined();
      },
    );
  });
});
