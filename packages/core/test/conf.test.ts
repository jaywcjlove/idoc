import fs from 'fs-extra';
import path from 'path';
import { config } from '../src/utils/conf.js';
import { withFixture } from '../test-utils/fixture.js';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

describe('config loading', () => {
  it('reads package.json metadata, version placeholders, menus, and logo files', async () => {
    await withFixture(
      {
        'package.json': JSON.stringify({
          name: 'storbit',
          title: 'Storbit',
          version: '1.2.3',
          keywords: ['macos', 'utility'],
          homepage: 'https://example.com/storbit/',
          repository: { url: 'git+https://github.com/example/storbit.git' },
        }),
        'idoc.yml': `
site: Storbit {{version}}
logo: ./logo.png
favicon: ./logo.png
menus:
  Home: index.html
  Docs:
    url: docs/index.html
    target: _blank
  GitHub: https://github.com/example/storbit
footer: Version {{version}} / {{idocVersion}} / {{idocYear}}
cacheFileStat: true
copyAssets:
  - "**/*.png"
`.trim(),
        'logo.png': PNG,
        'docs/guide.md': 'Guide\n===\n',
        'docs/shot.png': PNG,
        'README.md': 'Home\n===\n',
      },
      async (root) => {
        expect(config.data.version).toBe('1.2.3');
        expect(config.data.site).toContain('Storbit');
        expect(config.data.site).toContain('1.2.3');
        expect(config.data.keywords).toBe('macos,utility');
        expect(config.data.homepage).toBe('https://example.com/storbit/');
        expect(config.data.footer).toContain('1.2.3');
        expect(config.data.logo).toMatchObject({ path: path.join(root, 'logo.png') });
        expect(config.data.asset.some((item) => item.path.split(/[\\/]/).pop() === 'shot.png')).toBe(true);
        expect(config.data.readme).toBe(path.join(root, 'README.md'));

        const menus = config.getMenuData(path.join(root, 'dist/index.html'));
        expect(menus.find((item) => item.name === 'Home')?.url).toBe('index.html');
        expect(menus.find((item) => item.name === 'Docs')?.target).toBe('_blank');
        expect(menus.find((item) => item.name === 'GitHub')?.url).toBe('https://github.com/example/storbit');

        const nestedMenus = config.getMenuData(path.join(root, 'dist/docs/guide.html'));
        expect(nestedMenus.find((item) => item.name === 'Home')?.url).toMatch(/index\.html$/);
      },
    );
  });

  it('uses a custom site version token and a docs README as the homepage', async () => {
    await withFixture(
      {
        'package.json': JSON.stringify({ name: 'demo', version: '9.9.9' }),
        'idoc.yml': 'site: Demo {{version:beta}}',
        'docs/README.md': 'Docs Home\n===\n',
        'docs/guide.md': 'Guide\n===\n',
      },
      async (root) => {
        expect(config.data.site).toContain('<sup>beta</sup>');
        expect(config.data.readme).toBe(path.join(root, 'docs/README.md'));
      },
    );
  });

  it('applies the all setter and reports a missing side-effect file', async () => {
    await withFixture(
      {
        'idoc.yml': `
site: DemoSite
sideEffectFiles:
  - missing.md
`.trim(),
        'docs/guide.md': 'Guide\n===\n',
      },
      async () => {
        const spy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
        await config.getFiles();
        expect(spy.mock.calls.some((call) => String(call[0]).includes('create') || String(call.join(' ')).includes('does not exist'))).toBe(
          true,
        );
        spy.mockRestore();

        config.all = {
          ...config.data,
          site: 'Updated',
          footer: 'Footer {{version}}',
          logo: 'data:image/png;base64,abc',
          favicon: 'data:image/png;base64,abc',
        };
        expect(config.data.site).toBe('Updated');
        expect(config.data.footer).toContain('Footer');
      },
    );
  });
});
