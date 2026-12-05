import { lstat, mkdir, open, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import * as vscode from 'vscode';
import { SOURCE_LIMIT, type Problem, type SyncRequest, type SyncSource } from '@atcoder-extension/protocol';

async function problemFile(storage: string, problem: Problem): Promise<vscode.Uri> {
  await mkdir(storage, { recursive: true });
  let directory = await realpath(storage);
  for (const part of ['practice', problem.contestId, problem.taskId]) {
    directory = join(directory, part);
    await mkdir(directory).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'EEXIST') throw error;
    });
    if (!(await lstat(directory)).isDirectory()) throw new Error('Invalid problem directory');
  }
  const file = join(directory, 'main.py');
  try {
    const handle = await open(file, 'wx');
    await handle.close();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
  if (!(await lstat(file)).isFile() || await realpath(file) !== file) throw new Error('Invalid problem file');
  return vscode.Uri.file(file);
}

export function problemSources(storage: vscode.Uri) {
  const opened = new Map<string, vscode.Uri>();

  return async (request: SyncRequest): Promise<SyncSource> => {
    const key = `${request.problem.contestId}/${request.problem.taskId}`;
    let uri = opened.get(key);
    if (request.type === 'open') {
      uri = await problemFile(storage.fsPath, request.problem);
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
  };
}
