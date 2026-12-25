import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import ignore from 'ignore';
import { t } from './i18n.js';

const BUILTIN_PATTERNS = ['.git', '.sxq', 'node_modules', 'dist', 'build', 'coverage', '.DS_Store'];
export const RULE_FILES = ['.gitignore', '.srignore'] as const;
export type RuleFile = typeof RULE_FILES[number];
export type RuleSources = Record<RuleFile, string | null>;

export function isRuleFile(path: string): path is RuleFile {
  return RULE_FILES.some(name => name === path);
}

export async function readRuleSources(cwd: string = process.cwd()): Promise<RuleSources> {
  const sources = {} as RuleSources;
  for (const name of RULE_FILES) {
    try {
      sources[name] = await readFile(join(cwd, name), 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      sources[name] = null;
    }
  }
  return sources;
}

/** 清理范围由两份文件决定，即使它们没有列入本次提交，也要复核原文。 */
export async function verifyRuleSources(expected: RuleSources): Promise<void> {
  const current = await readRuleSources();
  for (const name of RULE_FILES) {
    if (current[name] !== expected[name]) throw new Error(t('sync.rulesChanged', { name }));
  }
}

/**
 * 两份文件独立解析，! 只在本文件内生效。只有项目规则可以清理远端。
 * 内置默认项继续跳过未跟踪文件，保留原有 .gitignore 对默认项的例外。
 */
export function createSyncIgnore(sources: RuleSources) {
  const git = ignore().add(sources['.gitignore'] ?? '');
  const sr = ignore().add(sources['.srignore'] ?? '');
  const defaults = ignore().add(BUILTIN_PATTERNS).add(git);

  function excludes(path: string): boolean {
    return !isRuleFile(path) && (git.ignores(path) || sr.ignores(path));
  }

  function ignores(path: string, tracked = false): boolean {
    return excludes(path) || (!tracked && !isRuleFile(path) && defaults.ignores(path));
  }

  return {
    sources,
    excludes,
    ignores,
    ignoresDir: (path: string, tracked = false) => ignores(`${path}/`, tracked),
  };
}

export type SyncIgnore = ReturnType<typeof createSyncIgnore>;
