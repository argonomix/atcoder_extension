import { constants, lstatSync, realpathSync, unlinkSync, type Stats } from 'node:fs';
import { lstat, open, readdir, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';
import { directoryExists, draftFile, languages } from './storage';

const retentionMs = 7 * 24 * 60 * 60 * 1000;
const problemId = /^[a-zA-Z0-9_-]{1,128}$/;
const draftNames = languages.map((language) => draftFile('', language));

export function isWithin(root: string, file: string): boolean {
  const path = relative(root, file);
  return path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

const activityFile = (file: string) => join(dirname(file), `.${basename(file)}.last-used`);

export async function recordDraftOpen(practice: string, file: string, when: Date): Promise<void> {
  const [contest, task, name, extra] = relative(practice, file).split(sep);
  if (extra !== undefined || !problemId.test(contest) || !problemId.test(task) || !draftNames.includes(name)) return;
  if (!isDraft(lstatSync(file, { throwIfNoEntry: false })) || realpathSync(file) !== file) return;

  const marker = activityFile(file);
  const { O_CREAT, O_NOFOLLOW, O_NONBLOCK, O_WRONLY } = constants;
  const handle = await open(marker, O_CREAT | O_NOFOLLOW | O_NONBLOCK | O_WRONLY, 0o600);
  try {
    const info = await handle.stat();
    if (!isDraft(info)) throw new Error(`Invalid draft activity record: ${marker}`);
    if (info.mtimeMs < when.getTime()) await handle.utimes(when, when);
  } finally {
    await handle.close();
  }
}

export async function sweepDrafts(options: {
  practice: string;
  cutoffTime: number;
  isProtected(file: string): boolean;
  stopped(): boolean;
  log(message: string): void;
}): Promise<{ deleted: number; errors: number }> {
  const { practice, cutoffTime, isProtected, stopped, log } = options;
  const expiry = cutoffTime - retentionMs;
  let deleted = 0;
  let errors = 0;

  for (const contest of await directories(practice)) {
    if (stopped()) break;
    for (const task of await directories(contest)) {
      if (stopped()) break;
      for (const language of languages) {
        const file = draftFile(task, language);
        try {
          if (stopped() || isProtected(file)) continue;
          const source = await lstat(file).catch(missing);
          if (!isDraft(source)) continue;
          const marker = activityFile(file);
          const activity = await lstat(marker).catch(missing);
          if (!activity) {
            // Start a full retention period when a previously untracked draft is first seen.
            if (await directoryExists(task) && !stopped()) {
              await writeFile(marker, '', { flag: 'wx', mode: 0o600 }).catch((error: NodeJS.ErrnoException) => {
                if (error.code !== 'EEXIST') throw error;
              });
            }
            continue;
          }
          if (!isDraft(activity) || latestUse(source, activity) > expiry) continue;

          // Recheck identity and editor state together immediately before unlinking.
          if (stopped() || isProtected(file) || realpathSync(file) !== file) continue;
          const current = lstatSync(file, { throwIfNoEntry: false });
          const currentActivity = lstatSync(marker, { throwIfNoEntry: false });
          if (!isDraft(current) || !isDraft(currentActivity) || !sameFile(source, current) ||
              !sameFile(activity, currentActivity) || latestUse(current, currentActivity) > expiry) continue;
          unlinkSync(file);
          deleted += 1;
          unlinkSync(marker);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
          errors += 1;
          log(`Could not finish cleaning ${file}: ${String(error)}`);
        }
      }
    }
  }
  return { deleted, errors };
}

async function directories(parent: string): Promise<string[]> {
  if (!await directoryExists(parent)) return [];
  const items = await readdir(parent, { withFileTypes: true }).catch(missing) ?? [];
  return items.filter((item) => item.isDirectory() && problemId.test(item.name)).map((item) => join(parent, item.name));
}

function isDraft(stat: Stats | undefined): stat is Stats {
  return !!stat?.isFile() && stat.nlink === 1;
}

function sameFile(before: Stats, after: Stats): boolean {
  return before.dev === after.dev && before.ino === after.ino && before.size === after.size &&
    before.mtimeMs === after.mtimeMs && before.ctimeMs === after.ctimeMs;
}

function latestUse(source: Stats, activity: Stats): number {
  return Math.max(source.mtimeMs, source.ctimeMs, activity.mtimeMs, activity.ctimeMs);
}

function missing(error: NodeJS.ErrnoException): undefined {
  if (error.code !== 'ENOENT') throw error;
}
