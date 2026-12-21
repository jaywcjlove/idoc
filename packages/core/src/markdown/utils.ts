import path from 'path';
import { getCodeString } from 'rehype-rewrite';
import { Root, RootContent, ElementContent } from 'hast';
import { config, normalizePath } from '../utils/conf.js';
import { type Chapter, getFormatChapter } from '../utils/chapters.js';

function findTitle(nodes: Array<RootContent | ElementContent> = []): string | undefined {
  for (const item of nodes) {
    if (item.type === 'element' && item.tagName === 'h1') {
      return getCodeString(item.children).replace(/\n/g, '').trim().slice(0, 120);
    }
    if ('children' in item && Array.isArray(item.children)) {
      const title = findTitle(item.children);
      if (title !== undefined) {
        return title;
      }
    }
  }
}

export function getTitle(node: Root) {
  return findTitle(node.children);
}

export function getDescription(node: Root) {
  const desElm = node.children.find((item) => {
    if (item.type === 'element' && item.tagName === 'p') {
      return !!item.children.find((item) => item.type === 'text' && item.value.trim().replace(/\n/g, ''));
    }
    return false;
  });
  if (desElm && desElm.type === 'element') {
    return getCodeString(desElm.children);
  }
}

export const isAbsoluteURL = (str: string) => /^[a-z][a-z0-9+.-]*:/.test(str);
export const isOutReadme = (mdPath: string) =>
  path.relative(config.data.root, mdPath).toLocaleLowerCase() === 'readme.md';
export function getPrevOrNextPage(
  type: 'prev' | 'next',
  { raw, label }: Chapter,
  chapters: Chapter[] = [],
  mdPath: string,
  htmlPath: string,
): Chapter {
  const entirePath = path.resolve(config.data.dir, mdPath);
  const outputPath = path.resolve(config.data.output, htmlPath);
  const outReadme = isOutReadme(mdPath);
  const index = chapters.findIndex((item) => {
    if (outReadme && normalizePath(item.from) === normalizePath(path.resolve(config.data.dir, path.basename(mdPath)))) {
      return true;
    }
    return normalizePath(item.from) === normalizePath(entirePath);
  });
  let result: Chapter = {};
  if (raw && label) {
    return getFormatChapter({ [raw]: label }, outputPath);
  }
  if (type === 'next') {
    let n = index;
    while (n < chapters.length) {
      n++;
      const chapter = chapters[n];
      if (chapter && !chapter.isFolder) {
        result = chapter;
        break;
      }
    }
  }
  if (type === 'prev') {
    let n = index;
    while (n > -1) {
      n--;
      const chapter = chapters[n];
      if (chapter && !chapter.isFolder) {
        result = chapter;
        break;
      }
    }
  }
  if (label) {
    result.label = label;
  }
  return result;
}
