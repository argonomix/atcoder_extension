import { spawn } from 'node:child_process';
import { constants, realpathSync } from 'node:fs';
import { lstat, mkdir, open, realpath, type FileHandle } from 'node:fs/promises';
import { join } from 'node:path';
import * as vscode from 'vscode';
import { isWithin, recordDraftOpen, sweepDrafts } from './draftCleanup';
import { archiveRootKey, practiceRoot } from './storage';

export function draftLifecycle(context: vscode.ExtensionContext) {
  const output = vscode.window.createOutputChannel('AtCoder');
  const stop = new AbortController();
  const pending = new Set<Promise<void>>();
  const startupTabs = new Set<string>();
  let starting = true;
  let practice: string | undefined;
  let lock: FileHandle | undefined;
  const enabled = () => vscode.workspace.getConfiguration('atcoder').get<boolean>('cleanupTemporaryFiles', false) === true;
  const log = (message: string) => output.appendLine(message);
  const initialTabs = () => vscode.window.tabGroups.all.flatMap((group) => group.tabs.flatMap(tabFiles));

  function rememberStartupTab(file: string) {
    startupTabs.add(file);
    const canonical = canonicalPath(file);
    if (canonical) startupTabs.add(canonical);
  }

  async function initialize() {
    if (process.platform !== 'linux') return;
    const cleanupAtStartup = enabled();
    const storage = context.globalStorageUri.fsPath;
    await mkdir(storage, { recursive: true });
    const canonicalStorage = await realpath(storage);
    const path = join(canonicalStorage, '.practice.lock');
    const { O_CREAT, O_NOFOLLOW, O_NONBLOCK, O_RDWR } = constants;
    lock = await open(path, O_CREAT | O_NOFOLLOW | O_NONBLOCK | O_RDWR, 0o600);
    const info = await lock.stat();
    const entry = await lstat(path);
    if (!info.isFile() || info.nlink !== 1 || info.ino !== entry.ino || info.dev !== entry.dev) {
      throw new Error('Invalid AtCoder draft lock.');
    }
    const root = practiceRoot(canonicalStorage);
    if (cleanupAtStartup && await flock(lock, true, stop.signal)) {
      try {
        const archive = context.globalState.get<string>(archiveRootKey);
        const archivePath = archive && await realpath(archive);
        const stopped = () => stop.signal.aborted || !enabled();
        const { deleted, errors } = await sweepDrafts({
          practice: root,
          cutoffTime: Date.now(),
          stopped,
          isProtected: (file) => Boolean(archivePath && isWithin(archivePath, file)) ||
            startupTabs.has(file) || initialTabs().includes(file) ||
            vscode.workspace.textDocuments.some((doc) => doc.uri.scheme === 'file' &&
              (doc.uri.fsPath === file || (doc.isDirty && canonicalPath(doc.uri.fsPath) === file))),
          log,
        });
        log(`Draft cleanup removed ${deleted} file(s) with ${errors} error(s).`);
      } catch (error) {
        log(`Draft cleanup stopped: ${String(error)}`);
      }
    } else if (cleanupAtStartup) {
      log('Draft cleanup skipped because another AtCoder window is using the storage.');
    }

    // Keep a shared lock for the lifetime of every host, even when cleanup is disabled.
    await flock(lock, false, stop.signal);
    practice = root;
  }

  const ready = initialize().catch((error) => {
    if (!stop.signal.aborted) log(`Draft cleanup unavailable: ${String(error)}`);
  }).finally(() => {
    starting = false;
    startupTabs.clear();
  });

  function recordOpen(file: string) {
    if (stop.signal.aborted) return Promise.resolve();
    const when = new Date();
    if (starting) rememberStartupTab(file);
    const work = ready.then(async () => {
      if (!practice || stop.signal.aborted) return;
      const path = canonicalPath(file);
      const archive = context.globalState.get<string>(archiveRootKey);
      if (path && isWithin(practice, path) && (!archive || !isWithin(archive, path))) {
        await recordDraftOpen(practice, path, when);
      }
    }).catch((error) => log(`Could not record draft activity: ${String(error)}`));
    pending.add(work);
    void work.then(() => pending.delete(work));
    return work;
  }

  const tabs = vscode.window.tabGroups.onDidChangeTabs(({ opened }) => {
    for (const file of opened.flatMap(tabFiles)) void recordOpen(file);
  });
  for (const file of initialTabs()) void recordOpen(file);

  function dispose() {
    if (stop.signal.aborted) return;
    stop.abort();
    tabs.dispose();
    void ready.then(async () => {
      await Promise.allSettled(pending);
      try {
        await lock?.close();
      } finally {
        output.dispose();
      }
    }).catch(() => undefined);
  }

  return { ready, recordOpen, dispose };
}

function tabFiles(tab: vscode.Tab): string[] {
  const { input } = tab;
  if (!input || typeof input !== 'object') return [];
  // Diff and merge editors can have more than one file open in a single tab.
  const resources = input as Partial<Record<'uri' | 'original' | 'modified' | 'base' | 'input1' | 'input2' | 'result', vscode.Uri>>;
  return Object.values({
    uri: resources.uri, original: resources.original, modified: resources.modified,
    base: resources.base, input1: resources.input1, input2: resources.input2, result: resources.result,
  }).flatMap((uri) => uri?.scheme === 'file' ? [uri.fsPath] : []);
}

function canonicalPath(file: string): string | undefined {
  try {
    return realpathSync(file);
  } catch {
    return undefined;
  }
}

function flock(handle: FileHandle, exclusive: boolean, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve, reject) => {
    // The inherited descriptor holds the lock in this host after flock exits.
    const args = exclusive ? ['--nonblock', '--exclusive', '3'] : ['--shared', '3'];
    const child = spawn('/usr/bin/flock', args, { signal, stdio: ['ignore', 'ignore', 'ignore', handle.fd] });
    child.once('error', reject);
    child.once('close', (code) => {
      if (code === 0) resolve(true);
      else if (exclusive && code === 1) resolve(false);
      else reject(new Error(`flock exited with code ${code}`));
    });
  });
}
