import { readFile, realpath } from 'node:fs/promises';
import * as vscode from 'vscode';
import {
  problemKey, SOURCE_LIMIT, type BrowserAction, type Language, type Problem, type ProblemSamples, type SampleCase,
  type SyncRequest, type SyncSource,
} from '@atcoder-extension/protocol';
import { archiveFile, archiveRootKey, createFile, directoryExists, draftDirectory, draftFile, fileExists, languages } from './storage';

const starter: Record<Language, string> = {
  python: 'def main():\n    pass\n\nif __name__ == "__main__":\n    main()\n',
  cpp: '#include <iostream>\n\nint main() {\n    std::ios::sync_with_stdio(false);\n    std::cin.tie(nullptr);\n}\n',
};

const modeKey = 'storageMode';
type Mode = 'temporary' | 'persistent';
type OpenedSource = { problem: Problem; language: Language; file: string };
export type SampleTarget = OpenedSource & { source: string; samples: ProblemSamples & { cases: SampleCase[] } };

function sourceKey(problem: Problem, language: Language): string {
  return `${problemKey(problem)}/${language}`;
}

function findDocument(file: string): vscode.TextDocument | undefined {
  return vscode.workspace.textDocuments.find((item) => item.uri.scheme === 'file' && item.uri.fsPath === file);
}

function readDocument(file: string) {
  return findDocument(file) ?? vscode.workspace.openTextDocument(vscode.Uri.file(file));
}

function archiveLanguages(): readonly Language[] {
  const setting = vscode.workspace.getConfiguration('atcoder').get<string>('archiveLanguages', 'cpp');
  if (setting === 'both') return languages;
  return setting === 'python' ? ['python'] : ['cpp'];
}

export function problemSources(context: vscode.ExtensionContext, recordOpen: (file: string) => Promise<void>) {
  const opened = new Map<string, OpenedSource>();
  const openedFiles = new Map<string, OpenedSource>();
  const samplesByProblem = new Map<string, ProblemSamples>();
  let opening = Promise.resolve();

  function inOrder<T>(work: () => Promise<T>): Promise<T> {
    const result = opening.then(work);
    // Keep opens and promotion in order while reads continue to serve the current editor.
    opening = result.then(() => undefined, () => undefined);
    return result;
  }

  async function selectRoot(): Promise<string | undefined> {
    const selection = await vscode.window.showOpenDialog({
      canSelectFiles: false,
      canSelectFolders: true,
      canSelectMany: false,
      openLabel: 'Use as AtCoder Archive',
    });
    if (!selection) return;
    if (selection[0].scheme !== 'file') throw new Error('Choose a directory in the extension host filesystem.');
    const root = await realpath(selection[0].fsPath);
    if (!await directoryExists(root)) throw new Error('The archive directory is unavailable.');
    await context.globalState.update(archiveRootKey, root);
    return root;
  }

  async function getRoot(): Promise<string | undefined> {
    const root = context.globalState.get<string>(archiveRootKey);
    if (root && !await directoryExists(root)) throw new Error(`AtCoder archive directory is unavailable: ${root}`);
    return root;
  }

  async function setMode(): Promise<void> {
    const mode = context.globalState.get<Mode>(modeKey, 'temporary');
    const choice = await vscode.window.showQuickPick([
      { label: 'Temporary', mode: 'temporary' as const, description: 'Keep new files in extension storage' },
      { label: 'Persistent', mode: 'persistent' as const, description: 'Create new files for the configured languages in the archive' },
    ], { title: 'AtCoder Storage Mode', placeHolder: `Current mode: ${mode}` });
    if (!choice) return;
    if (choice.mode === 'persistent' && !context.globalState.get<string>(archiveRootKey) && !await selectRoot()) return;
    await context.globalState.update(modeKey, choice.mode);
    void vscode.window.showInformationMessage(`AtCoder storage mode: ${choice.label}`);
  }

  async function resolveSource(problem: Problem, language: Language): Promise<OpenedSource> {
    const previous = opened.get(sourceKey(problem, language));
    if (previous && (findDocument(previous.file)?.isDirty || await fileExists(previous.file))) return previous;

    const root = await getRoot();
    const archive = root && archiveFile(root, problem, language);
    if (archive && await fileExists(archive)) return { problem, language, file: archive };

    const directory = await draftDirectory(context.globalStorageUri.fsPath, problem);
    const draft = draftFile(directory, language);
    if (!root || !archive || !archiveLanguages().includes(language) || findDocument(draft) || await fileExists(draft)) {
      return { problem, language, file: draft };
    }

    const mode = context.globalState.get<Mode>(modeKey, 'temporary');
    const otherLanguage = language === 'python' ? 'cpp' : 'python';
    const persistent = mode === 'persistent' || await fileExists(archiveFile(root, problem, otherLanguage));
    return { problem, language, file: persistent ? archive : draft };
  }

  function open(problem: Problem, language: Language, samples?: ProblemSamples) {
    return inOrder(async () => {
      const entry = await resolveSource(problem, language);
      if (!findDocument(entry.file) && !await fileExists(entry.file)) await createFile(entry.file, starter[language]);
      const document = await readDocument(entry.file);
      if (samples) {
        const key = problemKey(problem);
        samplesByProblem.set(key, { ...samplesByProblem.get(key), ...samples });
      }
      openedFiles.set(entry.file, entry);
      await vscode.window.showTextDocument(document, { preview: false });
      await recordOpen(entry.file);
      opened.set(sourceKey(problem, language), entry);
      return document;
    });
  }

  async function sync(request: SyncRequest): Promise<SyncSource> {
    const { problem, language } = request;
    if (request.type === 'open') return syncSource(await open(problem, language, request.samples));

    const entry = opened.get(sourceKey(problem, language));
    if (!entry) return { error: 'not-open' };
    if (!findDocument(entry.file) && !await fileExists(entry.file)) return { error: 'file-error' };
    return syncSource(await readDocument(entry.file));
  }

  async function sourcesToArchive(problem: Problem, selected: readonly Language[], root?: string) {
    const directory = await draftDirectory(context.globalStorageUri.fsPath, problem);
    const sources: { lang: Language; file: string }[] = [];
    for (const lang of selected) {
      const previous = opened.get(sourceKey(problem, lang));
      const draft = draftFile(directory, lang);
      const target = root && archiveFile(root, problem, lang);
      if (previous && (findDocument(previous.file) || await fileExists(previous.file))) {
        sources.push({ lang, file: previous.file });
      } else if (findDocument(draft)?.isDirty) {
        sources.push({ lang, file: draft });
      } else if (target && await fileExists(target)) {
        sources.push({ lang, file: target });
      } else if (await fileExists(draft)) {
        sources.push({ lang, file: draft });
      }
    }
    return sources;
  }

  async function promote(): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    const current = editor?.document.uri.scheme === 'file'
      ? Array.from(opened.values()).find((entry) => entry.file === editor.document.uri.fsPath)
      : undefined;
    if (!current) throw new Error('Open an AtCoder problem from the browser and select its editor first.');

    const { problem, language } = current;
    const selected = archiveLanguages();
    const noSource = 'No source for the configured archive languages. Open the relevant language or change AtCoder: Archive Languages.';
    const existingRoot = await getRoot();
    if (!existingRoot && (await sourcesToArchive(problem, selected)).length === 0) {
      void vscode.window.showInformationMessage(noSource);
      return;
    }
    const root = existingRoot ?? await selectRoot();
    if (!root) return;

    await inOrder(async () => {
      const sources = await sourcesToArchive(problem, selected, root);
      if (sources.length === 0) {
        void vscode.window.showInformationMessage(noSource);
        return;
      }
      const copies = [];
      for (const { lang, file } of sources) {
        const key = sourceKey(problem, lang);
        const target = archiveFile(root, problem, lang);
        if (file === target) continue;
        const document = findDocument(file);
        if (!document && !await fileExists(file)) throw new Error(`Missing source file: ${file}`);
        const source = document ? Buffer.from(document.getText(), 'utf8') : await readFile(file);
        await verifyTarget(target, source);
        copies.push({ key, lang, file, target, source });
      }

      for (const { target, source } of copies) {
        if (!await fileExists(target)) await createFile(target, source);
        if (!await verifyTarget(target, source)) throw new Error(`Missing archived source: ${target}`);
      }
      const latestFiles = await Promise.all(copies.map(({ file }) => findDocument(file) ? undefined : readFile(file)));
      // Keep syncing the originals if a buffer changed while the copies were being written.
      for (const [index, copy] of copies.entries()) {
        const original = findDocument(copy.file);
        const latest = original ? Buffer.from(original.getText(), 'utf8') : latestFiles[index];
        if (!latest || !copy.source.equals(latest)) {
          throw new Error(`Source changed during archiving. The original was kept: ${copy.file}`);
        }
        const archived = findDocument(copy.target);
        if (archived && !copy.source.equals(Buffer.from(archived.getText(), 'utf8'))) {
          throw new Error(`Archive already contains different code. Both files were kept: ${copy.target}`);
        }
      }
      for (const { key, lang, target } of copies) {
        const entry = { problem, language: lang, file: target };
        opened.set(key, entry);
        openedFiles.set(target, entry);
      }
      const activeCopy = copies.find(({ lang }) => lang === language);
      if (activeCopy && vscode.window.activeTextEditor?.document === editor?.document) {
        await vscode.window.showTextDocument(await readDocument(activeCopy.target), { preview: false });
      }
      const targets = sources.map(({ lang }) => archiveFile(root, problem, lang));
      void vscode.window.showInformationMessage(`AtCoder archive: ${targets.join(', ')}`);
    });
  }

  function activeSolution() {
    const document = vscode.window.activeTextEditor?.document;
    const entry = document?.uri.scheme === 'file' ? openedFiles.get(document.uri.fsPath) : undefined;
    if (!document || !entry) throw new Error('Open an AtCoder problem from the browser and select its editor first.');
    return { document, entry };
  }

  async function switchLanguage(): Promise<BrowserAction> {
    const { entry } = activeSolution();
    const language = entry.language === 'python' ? 'cpp' : 'python';
    await open(entry.problem, language);
    return { action: 'switch', problem: entry.problem, language };
  }

  function submission(action: 'prepare' | 'submit'): BrowserAction {
    const { document, entry } = activeSolution();
    const snapshot = syncSource(document);
    if ('error' in snapshot) throw new Error('The code is too large to send to the browser.');
    return { action, problem: entry.problem, language: entry.language, source: snapshot.source };
  }

  function activeSampleTarget(): SampleTarget {
    const { document, entry } = activeSolution();
    const samples = samplesByProblem.get(problemKey(entry.problem));
    if (!samples?.cases) throw new Error('No sample pairs were found. Reopen the AtCoder problem from its browser page.');
    return { ...entry, source: document.getText(), samples: { ...samples, cases: samples.cases } };
  }

  return { sync, promote, selectRoot, setMode, activeSampleTarget, switchLanguage, submission };
}

function syncSource(document: vscode.TextDocument): SyncSource {
  const source = document.getText().replace(/\r\n?/g, '\n');
  return source.length > SOURCE_LIMIT ? { error: 'source-too-large' } : { source };
}

async function verifyTarget(file: string, source: Buffer): Promise<boolean> {
  if (await fileExists(file)) {
    const existing = await readFile(file);
    const document = findDocument(file);
    if (source.equals(existing) && (!document || source.equals(Buffer.from(document.getText(), 'utf8')))) return true;
  } else if (!findDocument(file)) {
    return false;
  }
  throw new Error(`Archive already contains different code. Both files were kept: ${file}`);
}
