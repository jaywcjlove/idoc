import fs from 'fs-extra';
import os from 'os';
import path from 'path';
import { cacheCopyiedFiles, config, type Config } from '../src/utils/conf.js';
import { cacheFile } from '../src/utils/cacheFileStat.js';

export function findAsset(suffix: string) {
  const normalizedSuffix = suffix.split(/[\\/]/).join('/');
  return config.data.asset.find((item) => item.path.split(/[\\/]/).join('/').endsWith(normalizedSuffix));
}

export function readHtmlTitle(html: string) {
  return (
    html
      .match(/<title>([^<]*)<\/title>/)?.[1]
      ?.replace(/\s+/g, ' ')
      .trim() || ''
  );
}

export function resetConfig(root: string) {
  config.data.root = root;
  config.data.dir = '';
  config.data.output = '';
  config.data.chapters = [];
  config.data.asset = [];
  config.data.scope = [];
  config.data.scopePrivate = [];
  config.data.data = {};
  config.data.site = 'idoc';
  config.data.title = undefined;
  config.data.description = undefined;
  config.data.keywords = '';
  config.data.theme = undefined;
  config.data.sideEffectFiles = undefined;
  config.data.page = {};
  config.data.global = {} as Config;
  config.data.version = undefined;
  config.data.readme = undefined;
  config.data.tocs = undefined;
  config.data.minify = undefined;
  config.data.menus = undefined;
  config.data.homepage = undefined;
  config.data.giscus = undefined;
  config.data.editButton = undefined;
  config.data.openSource = undefined;
  config.data.cacheFileStat = undefined;
  config.data.copyAssets = undefined;
  config.data.rewrite = undefined;
  config.data.meta = undefined;
  config.data.logo = undefined;
  config.data.favicon = undefined;
  config.data.footer = undefined;
  cacheCopyiedFiles.length = 0;
  cacheFile.data = {};
  cacheFile.isSave = false;
}

export async function withFixture<T>(files: Record<string, string | Buffer>, run: (root: string) => Promise<T>) {
  const originalCwd = process.cwd();
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'idoc-test-')));
  try {
    for (const [relativePath, content] of Object.entries(files)) {
      const filepath = path.join(root, relativePath);
      await fs.ensureDir(path.dirname(filepath));
      await fs.writeFile(filepath, content);
    }
    process.chdir(root);
    resetConfig(root);
    await config.initConf();
    await config.getChaptersConf();
    await config.getFiles();
    await config.getReadme();
    return await run(root);
  } finally {
    process.chdir(originalCwd);
    resetConfig(originalCwd);
    await fs.remove(root);
  }
}
