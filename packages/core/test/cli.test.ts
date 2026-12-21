import fs from 'fs-extra';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import inquirer from 'inquirer';
import chokidar from 'chokidar';
import { newDoc } from '../src/scripts/new-doc.js';
import { init } from '../src/scripts/init.js';
import { watch } from '../src/scripts/watch.js';
import { isCliEntry, runCli } from '../src/idoc.js';
import { config } from '../src/utils/conf.js';
import { findAsset, withFixture } from '../test-utils/fixture.js';

async function waitForFile(filepath: string, exists = true) {
  for (let i = 0; i < 40; i++) {
    if ((await fs.pathExists(filepath)) === exists) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`Timed out waiting for ${filepath} to ${exists ? 'exist' : 'be removed'}`);
}

describe('cli helpers', () => {
  it('detects CLI entry paths, including npm bin symlinks', async () => {
    const cliPath = fileURLToPath(new URL('../src/idoc.ts', import.meta.url));
    const moduleUrl = new URL('../src/idoc.ts', import.meta.url).href;
    expect(isCliEntry('', moduleUrl)).toBe(false);
    expect(isCliEntry(cliPath, moduleUrl)).toBe(true);
    expect(isCliEntry(fileURLToPath(new URL('../src/index.ts', import.meta.url)), moduleUrl)).toBe(false);
    expect(isCliEntry(path.join(os.tmpdir(), 'idoc-missing-cli'), moduleUrl)).toBe(false);

    const linkDir = await fs.mkdtemp(path.join(os.tmpdir(), 'idoc-cli-link-'));
    const linkPath = path.join(linkDir, 'idoc');
    try {
      await fs.symlink(cliPath, linkPath);
      expect(isCliEntry(linkPath, moduleUrl)).toBe(true);
    } finally {
      await fs.remove(linkDir);
    }
  });

  it('creates a markdown document and refuses to overwrite it without force', async () => {
    await withFixture({ 'idoc.yml': 'site: DemoSite', 'docs/.keep': '' }, async (root) => {
      const spy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
      await newDoc('hello.md', 'Hello World');
      const created = path.join(root, 'docs/hello.md');
      expect(await fs.readFile(created, 'utf8')).toBe('Hello World\n===');

      await newDoc('hello.md', 'Ignored');
      expect(await fs.readFile(created, 'utf8')).toBe('Hello World\n===');

      await newDoc('hello.md', 'Replaced', { force: true });
      expect(await fs.readFile(created, 'utf8')).toBe('Replaced\n===');

      await newDoc('nested/page.md', '');
      expect(await fs.readFile(path.join(root, 'docs/nested/page.md'), 'utf8')).toBe('page\n===');
      spy.mockRestore();
    });
  });

  it('initializes a project from prompts and can copy the default theme', async () => {
    const originalCwd = process.cwd();
    const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'idoc-init-')));
    const prompt = jest.spyOn(inquirer, 'prompt').mockImplementation(async (questions) => {
      const list = questions as Array<{ name: string; filter?: (input: string) => string }>;
      const dirQuestion = list.find((item) => item.name === 'dir');
      const outputQuestion = list.find((item) => item.name === 'output');
      return {
        projectName: 'demo-docs',
        force: false,
        theme: true,
        dir: dirQuestion?.filter?.('docs'),
        output: outputQuestion?.filter?.(''),
      };
    });
    const spy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      process.chdir(root);
      await init('site');
      expect(await fs.pathExists(path.join(root, 'site/idoc.yml'))).toBe(true);
      expect(await fs.readFile(path.join(root, 'site/idoc.yml'), 'utf8')).toContain('demo-docs');
      expect(await fs.pathExists(path.join(root, 'site/themes/default'))).toBe(true);
      expect(await fs.pathExists(path.join(root, 'site/docs/README.md'))).toBe(true);

      await init('site');
      expect(spy.mock.calls.some((call) => String(call.join(' ')).includes('already exists'))).toBe(true);
    } finally {
      prompt.mockRestore();
      spy.mockRestore();
      process.chdir(originalCwd);
      await fs.remove(root);
    }
  });

  it('force-regenerates an existing init folder', async () => {
    const originalCwd = process.cwd();
    const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'idoc-init-force-')));
    await fs.ensureDir(path.join(root, 'site'));
    await fs.writeFile(path.join(root, 'site/old.txt'), 'old');
    const prompt = jest.spyOn(inquirer, 'prompt').mockResolvedValue({
      projectName: 'forced',
      force: true,
      theme: false,
      dir: path.join(root, 'site/docs'),
      output: path.join(root, 'site/dist'),
    });
    const spy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      process.chdir(root);
      await init('site');
      expect(await fs.pathExists(path.join(root, 'site/old.txt'))).toBe(false);
      expect(await fs.readFile(path.join(root, 'site/idoc.yml'), 'utf8')).toContain('theme: default');
    } finally {
      prompt.mockRestore();
      spy.mockRestore();
      process.chdir(originalCwd);
      await fs.remove(root);
    }
  });

  it('registers watch handlers for markdown, theme, and config changes', async () => {
    await withFixture(
      {
        'idoc.yml': 'site: DemoSite',
        'idoc.chapters.yml': '- docs/guide.md: Guide\n',
        'docs/guide.md': 'Guide\n===\n',
      },
      async (root) => {
        const handlers: Record<string, (...args: unknown[]) => unknown> = {};
        const watcher = {
          on(event: string, callback: (...args: unknown[]) => unknown) {
            handlers[event] = callback;
            return watcher;
          },
          add: jest.fn(),
          unwatch: jest.fn(),
        };
        const spy = jest.spyOn(chokidar, 'watch').mockReturnValue(watcher as never);
        const logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
        try {
          watch();
          expect(spy).toHaveBeenCalled();

          const guide = findAsset('docs/guide.md')!.path;
          const guideHtml = path.join(root, 'dist/guide.html');
          const themeCssOut = path.join(root, 'dist/css/main.css');
          const themeJsOut = path.join(root, 'dist/js/copy.js');
          const waitForThemeCopy = async () => {
            await waitForFile(themeCssOut);
            await waitForFile(themeJsOut);
            await waitForFile(guideHtml);
            await new Promise((resolve) => setTimeout(resolve, 150));
          };

          await handlers.change(guide);
          await waitForFile(guideHtml);

          await handlers.add(guide);
          await handlers.ready();
          await waitForThemeCopy();
          await handlers.change(config.data.config!.conf);
          await waitForThemeCopy();
          await handlers.change(config.data.config!.chapters);
          await waitForThemeCopy();
          await handlers.change(path.join(config.data.theme!, 'css/main.css'));
          await waitForFile(themeCssOut);
          await handlers.change(path.join(config.data.theme!, 'markdown.ejs'));
          await waitForThemeCopy();

          const extra = path.join(root, 'docs/extra.txt');
          await fs.writeFile(extra, 'asset');
          await handlers.change(extra);
          await waitForFile(path.join(root, 'dist/extra.txt'));

          await fs.writeFile(guideHtml, 'temp');
          await handlers.unlink(guide);
          await waitForFile(guideHtml, false);

          await handlers.unlink(path.join(config.data.theme!, 'css/main.css'));
          await waitForFile(themeCssOut, false);
          expect(await fs.pathExists(path.join(config.data.theme!, 'css/main.css'))).toBe(true);

          await handlers.unlink(extra);
          await waitForFile(path.join(root, 'dist/extra.txt'), false);

          handlers.error(new Error('watch failed'));
        } finally {
          spy.mockRestore();
          logSpy.mockRestore();
        }
      },
    );
  });

  it('runs the CLI for help, version, new, init, watch, and build', async () => {
    const exit = jest.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      await runCli(['--help']);
      expect(exit).toHaveBeenCalledWith(0);

      await runCli(['--version']);
      expect(exit).toHaveBeenCalledWith(0);

      await withFixture(
        {
          'idoc.yml': 'site: DemoSite',
          'docs/guide.md': 'Guide\n===\n',
        },
        async (root) => {
          await runCli(['new', 'cli.md', 'CLI Page']);
          expect(await fs.pathExists(path.join(root, 'docs/cli.md'))).toBe(true);

          const watchSpy = jest.spyOn(chokidar, 'watch').mockReturnValue({
            on: jest.fn().mockReturnThis(),
            add: jest.fn(),
            unwatch: jest.fn(),
          } as never);
          await runCli(['--watch', '--dir', 'docs', '--output', 'dist']);
          expect(watchSpy).toHaveBeenCalled();
          watchSpy.mockRestore();

          await runCli(['--dir', 'docs', '--output', 'dist', '--site', 'CLI Site', '--minify', '--force', '--theme', config.data.theme!]);
          expect(await fs.pathExists(path.join(root, 'dist/guide.html'))).toBe(true);
        },
      );

      const prompt = jest.spyOn(inquirer, 'prompt').mockResolvedValue({
        projectName: 'cli-init',
        force: false,
        theme: false,
        dir: path.join(process.cwd(), 'cli-site/docs'),
        output: path.join(process.cwd(), 'cli-site/dist'),
      });
      const originalCwd = process.cwd();
      const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'idoc-cli-init-')));
      try {
        process.chdir(root);
        await runCli(['init', 'cli-site']);
        expect(await fs.pathExists(path.join(root, 'cli-site/idoc.yml'))).toBe(true);
      } finally {
        prompt.mockRestore();
        process.chdir(originalCwd);
        await fs.remove(root);
      }

      const boom = jest.spyOn(config, 'initConf').mockRejectedValue(new Error('cli failed'));
      await runCli([]);
      expect(exit).toHaveBeenCalledWith(1);
      boom.mockRestore();
    } finally {
      exit.mockRestore();
      logSpy.mockRestore();
    }
  });
});
