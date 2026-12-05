import { lstat, mkdir, open, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import * as vscode from 'vscode';
import { SOURCE_LIMIT, type Language, type Problem, type SyncRequest, type SyncSource } from '@atcoder-extension/protocol';

const starter: Record<Language, { name: string; source: string }> = {
  python: {
    name: 'main.py',
    source: 'def main():\n    pass\n\n\nif __name__ == "__main__":\n    main()\n',
  },
  cpp: {
    name: 'main.cpp',
    source: '#include <iostream>\n\nint main() {\n    std::ios::sync_with_stdio(false);\n    std::cin.tie(nullptr);\n}\n',
  },
};

async function problemFile(storage: string, problem: Problem, language: Language): Promise<vscode.Uri> {
  await mkdir(storage, { recursive: true });
  let directory = await realpath(storage);
  for (const part of ['practice', problem.contestId, problem.taskId]) {
    directory = join(directory, part);
    await mkdir(directory).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'EEXIST') throw error;
    });
    if (!(await lstat(directory)).isDirectory()) throw new Error('Invalid problem directory');
  }
  const template = starter[language];
  const file = join(directory, template.name);
  const handle = await open(file, 'wx').catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'EEXIST') throw error;
  });
  if (handle) {
    try {
      await handle.writeFile(template.source, 'utf8');
    } finally {
      await handle.close();
    }
  }
  if (!(await lstat(file)).isFile() || await realpath(file) !== file) throw new Error('Invalid problem file');
  return vscode.Uri.file(file);
}

export function problemSources(storage: vscode.Uri) {
  const opened = new Map<string, vscode.Uri>();
  let opening = Promise.resolve();

  async function sourceFor(request: SyncRequest): Promise<SyncSource> {
    const key = `${request.problem.contestId}/${request.problem.taskId}/${request.language}`;
    let uri = opened.get(key);
    if (request.type === 'open') {
      uri = await problemFile(storage.fsPath, request.problem, request.language);
    }
    if (!uri) return { error: 'not-open' };

    const existing = vscode.workspace.textDocuments.find((item) => item.uri.fsPath === uri.fsPath && item.uri.scheme === 'file');
    if (!existing && await realpath(uri.fsPath) !== uri.fsPath) return { error: 'file-error' };
    const document = existing ?? await vscode.workspace.openTextDocument(uri);
    if (request.type === 'open') {
      await vscode.window.showTextDocument(document, { preview: false });
      opened.set(key, uri);
    }
    const source = document.getText().replace(/\r\n?/g, '\n');
    return source.length > SOURCE_LIMIT ? { error: 'source-too-large' } : { source };
  }

  return (request: SyncRequest): Promise<SyncSource> => {
    if (request.type === 'read') return sourceFor(request);
    const result = opening.then(() => sourceFor(request));
    // Keep editor focus in request order when opens overlap.
    opening = result.then(() => undefined, () => undefined);
    return result;
  };
}
