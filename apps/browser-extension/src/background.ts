/// <reference types="chrome" />

import { parsePairingCode, parseProblemUrl, VERSION } from '@atcoder-extension/protocol';
import { applySource } from './atcoder';
import { requestBridge, type Pairing } from './connection';

const resultMessage = {
  applied: '同期済み · Python (CPython)',
  waiting: 'VS Code と同期中…',
  'no-form': '提出欄が見つかりません。AtCoder にログインして問題ページを開き直してください。',
  'no-python': '公式フォームに Python (CPython) が見つかりません。',
  conflict: '提出欄に別のコードがあります。同期を一時停止しています。',
  'wrong-page': '問題ページが変わりました。拡張機能を開き直してください。',
  mismatch: '反映を確認できませんでした。提出欄のコードと言語を確認してください。',
};

const sourceError = {
  'not-open': 'VS Code で問題を開き直してください。',
  'file-error': 'VS Code の問題ファイルを開けませんでした。',
  'source-too-large': 'コードが同期できるサイズを超えています。',
};

export type SyncUpdate = {
  type: 'sync-source';
  action: 'open' | 'read';
  pairingId: string;
  runId: string;
  problemUrl: string;
  replace: boolean;
};
export type SyncStatus = { applied: boolean; message: string; retry: boolean; conflict?: boolean };

async function sync(update: SyncUpdate, sender: chrome.runtime.MessageSender): Promise<SyncStatus> {
  const problem = parseProblemUrl(update.problemUrl);
  const currentProblem = sender.url ? parseProblemUrl(sender.url) : undefined;
  const tabId = sender.tab?.id;
  const documentId = sender.documentId;
  if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || tabId === undefined || !documentId ||
      !problem || currentProblem?.contestId !== problem.contestId || currentProblem.taskId !== problem.taskId) {
    return { applied: false, message: resultMessage['wrong-page'], retry: false };
  }
  const { pairing } = await chrome.storage.session.get<{ pairing?: Pairing }>('pairing');
  const credentials = pairing?.id === update.pairingId ? parsePairingCode(pairing.code) : undefined;
  if (!credentials) {
    return { applied: false, message: 'ペアリングが変わりました。拡張機能から同期を開始し直してください。', retry: false };
  }

  const response = await requestBridge({ type: update.action, version: VERSION, token: credentials.token, problem }, credentials.port);
  if ('error' in response) {
    return {
      applied: false,
      message: sourceError[response.error],
      retry: response.error === 'source-too-large',
    };
  }
  const [page] = await chrome.scripting.executeScript({
    target: { tabId, documentIds: [documentId] },
    world: 'MAIN',
    func: applySource,
    args: [problem.contestId, problem.taskId, update.runId, response.source, update.replace],
  });
  const result = page?.result ?? 'wrong-page';
  return {
    applied: result === 'applied',
    message: resultMessage[result],
    retry: result === 'applied' || result === 'conflict' || result === 'mismatch',
    conflict: result === 'conflict',
  };
}

chrome.runtime.onMessage.addListener((message: Partial<SyncUpdate> | null, sender, respond) => {
  if (message?.type !== 'sync-source' || (message.action !== 'open' && message.action !== 'read') ||
      typeof message.pairingId !== 'string' || typeof message.runId !== 'string' ||
      typeof message.problemUrl !== 'string' || typeof message.replace !== 'boolean') return;
  void sync(message as SyncUpdate, sender).then(respond, (error) => respond({
    applied: false,
    message: error instanceof Error ? error.message : 'VS Code と同期できませんでした。',
    retry: true,
  } satisfies SyncStatus));
  return true;
});
