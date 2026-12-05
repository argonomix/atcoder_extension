import { createHash } from 'node:crypto';
import { link, lstat, mkdir, mkdtemp, realpath, rm, rmdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Language, Problem } from '@atcoder-extension/protocol';

export const languages = ['python', 'cpp'] as const;
export const archiveRootKey = 'archiveRoot';
const extensions: Record<Language, string> = { python: 'py', cpp: 'cpp' };

export async function directoryExists(directory: string): Promise<boolean> {
  const info = await lstat(directory).catch(missing);
  if (!info) return false;
  if (!info.isDirectory() || await realpath(directory) !== directory) throw new Error(`Invalid directory: ${directory}`);
  return true;
}

export async function draftDirectory(storage: string, problem: Problem): Promise<string> {
  await mkdir(storage, { recursive: true });
  const practice = practiceRoot(await realpath(storage));
  const contest = join(practice, problem.contestId);
  const task = join(contest, problem.taskId);
  for (const directory of [practice, contest, task]) {
    await mkdir(directory).catch(alreadyExists);
    if (!await directoryExists(directory)) throw new Error(`Missing directory: ${directory}`);
  }
  return task;
}

export function practiceRoot(storage: string): string {
  return join(storage, 'practice');
}

export function draftFile(directory: string, language: Language): string {
  return join(directory, `main.${extensions[language]}`);
}

export function archiveFile(root: string, problem: Problem, language: Language): string {
  const { contestId, taskId } = problem;
  // The first underscore identifies the contest in the usual AtCoder task IDs.
  let name = taskId.startsWith(`${contestId}_`) && !contestId.includes('_') ? taskId : `${contestId}~${taskId}`;
  if (name.length > 250) name = `${taskId}~~${createHash('sha256').update(contestId).digest('hex')}`;
  return join(root, `${name}.${extensions[language]}`);
}

export async function fileExists(file: string): Promise<boolean> {
  const info = await lstat(file).catch(missing);
  if (!info) return false;
  if (!info.isFile() || await realpath(file) !== file) throw new Error(`Invalid source file: ${file}`);
  return true;
}

export async function createFile(file: string, source: string | Buffer): Promise<void> {
  const parent = dirname(file);
  if (!await directoryExists(parent)) throw new Error(`Missing directory: ${parent}`);
  const staging = await mkdtemp(join(parent, '.atcoder-'));
  const pending = join(staging, 'source');
  try {
    await writeFile(pending, source, { flag: 'wx' });
    // Publish the complete file without replacing any existing file.
    await link(pending, file).catch(alreadyExists);
  } finally {
    await rm(pending, { force: true });
    await rmdir(staging);
  }
  if (!await fileExists(file)) throw new Error(`Missing source file: ${file}`);
}

function alreadyExists(error: NodeJS.ErrnoException): void {
  if (error.code !== 'EEXIST') throw error;
}

function missing(error: NodeJS.ErrnoException): undefined {
  if (error.code !== 'ENOENT') throw error;
}
