/// <reference types="chrome" />

import {
  isLanguage, LANGUAGE_LABEL, parsePairingCode, parseProblemSamples, parseProblemUrl,
  SAMPLE_BYTES_LIMIT, SAMPLE_COUNT_LIMIT, VERSION, type Language, type SyncRequest,
} from '@atcoder-extension/protocol';
import { applySource } from './atcoder';
import { requestBridge, type Pairing } from './connection';
import { collectSamples } from './samples';

const resultMessage = {
  waiting: 'VS Code と同期中…',
  'no-form': '提出欄が見つかりません。AtCoder にログインして問題ページを開き直してください。',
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
  language: Language;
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

  const target = { tabId, documentIds: [documentId] };
  const base = { version: VERSION, token: credentials.token, problem, language: update.language } as const;
  let request: SyncRequest = { ...base, type: 'read' };
  if (update.action === 'open') {
    const [page] = await chrome.scripting.executeScript({
      target, func: collectSamples, args: [problem, SAMPLE_COUNT_LIMIT, SAMPLE_BYTES_LIMIT],
    }).catch(() => []);
    request = { ...base, type: 'open', samples: parseProblemSamples(page?.result) };
  }
  const response = await requestBridge(request, credentials.port);
  if ('error' in response) {
    return {
      applied: false,
      message: sourceError[response.error],
      retry: response.error === 'source-too-large',
    };
  }
  const [page] = await chrome.scripting.executeScript({
    target,
    world: 'MAIN',
    func: applySource,
    args: [problem.contestId, problem.taskId, update.runId, response.language, response.source, update.replace],
  });
  const result = page?.result ?? 'wrong-page';
  const language = LANGUAGE_LABEL[update.language];
  return {
    applied: result === 'applied',
    message: result === 'applied' ? `同期済み · ${language}` : result === 'no-language'
      ? `公式フォームに ${language} が見つかりません。` : resultMessage[result],
    retry: result === 'applied' || result === 'conflict' || result === 'mismatch',
    conflict: result === 'conflict',
  };
}

chrome.runtime.onMessage.addListener((message: Partial<SyncUpdate> | null, sender, respond) => {
  if (message?.type !== 'sync-source' || (message.action !== 'open' && message.action !== 'read') ||
      typeof message.pairingId !== 'string' || typeof message.runId !== 'string' ||
      typeof message.problemUrl !== 'string' || typeof message.replace !== 'boolean' ||
      !isLanguage(message.language)) return;
  void sync(message as SyncUpdate, sender).then(respond, (error) => respond({
    applied: false,
    message: error instanceof Error ? error.message : 'VS Code と同期できませんでした。',
    retry: true,
  } satisfies SyncStatus));
  return true;
});
