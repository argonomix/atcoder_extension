/// <reference types="chrome" />

import {
  BRIDGE_HOST, BRIDGE_PATH, isLanguage, LANGUAGE_LABEL, parseBrowserCommand, parsePairingCode, parseProblemSamples,
  parseProblemUrl, problemKey, REQUEST_TIMEOUT_MS, SAMPLE_BYTES_LIMIT, SAMPLE_COUNT_LIMIT, SOURCE_LIMIT, VERSION,
  type BrowserCommand, type BrowserResult, type Language, type SyncRequest,
} from '@atcoder-extension/protocol';
import { applySource } from './atcoder';
import { requestBridge, type Pairing } from './connection';
import { collectSamples } from './samples';

const resultMessage = {
  'no-form': '提出欄が見つかりません。AtCoder にログインして問題ページを開き直してください。',
  conflict: '提出欄に別のコードがあります。',
  'wrong-page': '問題ページが変わりました。「VS Code で開く」を押し直してください。',
  mismatch: '反映を確認できませんでした。提出欄のコードと言語を確認してください。',
  'language-changed': '提出言語が変わりました。「VS Code で開く」を押してください。',
};

const sourceError = {
  'not-open': 'VS Code で問題を開き直してください。',
  'file-error': 'VS Code の問題ファイルを開けませんでした。',
  'source-too-large': 'コードが同期できるサイズを超えています。',
};

export type SyncUpdate = {
  type: 'sync-source';
  action: 'open' | 'read' | 'prepare';
  problemUrl: string;
  sessionId: string;
  pairingId?: string;
  runId: string;
  language: Language;
  replace: boolean;
  source?: string;
  expiresAt?: number;
};
export type SyncStatus = { result: BrowserResult; message: string; retry?: boolean; pairingId?: string };

type Target = { tabId: number; documentId: string; sessionId: string; pairingId: string };
const targets = new Map<string, Target>();
let commandSocket: { socket: WebSocket; pairingId: string } | undefined;

async function deliver(command: BrowserCommand, pairingId: string): Promise<BrowserResult> {
  const key = problemKey(command.problem);
  const target = targets.get(key);
  if (!target || target.pairingId !== pairingId || Date.now() >= command.expiresAt) return 'no-page';
  const { tabId, documentId, sessionId } = target;
  let result: BrowserResult;
  try {
    result = await chrome.tabs.sendMessage(tabId, { type: 'browser-command', sessionId, command }, { documentId }) ?? 'no-page';
  } catch {
    if (targets.get(key) === target) targets.delete(key);
    return 'no-page';
  }
  if (targets.get(key) !== target || Date.now() >= command.expiresAt) return 'no-page';
  if (command.action !== 'submit') return result;
  if (result !== 'applied' && result !== 'conflict' && result !== 'no-form' && result !== 'no-language') return result;
  // Leave authentication and the final click in the official browser UI.
  const tab = await chrome.tabs.update(tabId, { active: true }).catch(() => undefined);
  if (tab?.windowId === undefined) return result;
  const window = await chrome.windows.update(tab.windowId, { focused: true }).catch(() => undefined);
  return result === 'applied' && window?.focused ? 'manual-submit' : result;
}

function connectCommands(pairingId: string, { port, token }: NonNullable<ReturnType<typeof parsePairingCode>>) {
  if (commandSocket?.pairingId === pairingId) return;
  commandSocket?.socket.close();
  const socket = new WebSocket(`ws://${BRIDGE_HOST}:${port}${BRIDGE_PATH}`);
  commandSocket = { socket, pairingId };
  const handshakeTimeout = setTimeout(() => socket.close(), REQUEST_TIMEOUT_MS);
  socket.onopen = () => socket.send(JSON.stringify({ type: 'listen', token, version: VERSION }));
  socket.onmessage = ({ data }) => {
    if (commandSocket?.socket !== socket || typeof data !== 'string') return;
    if (data === 'listening') clearTimeout(handshakeTimeout);
    if (data === 'listening' || data === 'heartbeat') return;
    const command = parseBrowserCommand(data);
    if (!command) return socket.close(1008);
    void deliver(command, pairingId).catch(() => 'failed').then((result) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'result', id: command.id, result }));
    });
  };
  socket.onclose = () => {
    clearTimeout(handshakeTimeout);
    if (commandSocket?.socket !== socket) return;
    commandSocket = undefined;
    // Refresh the route after a brief connection loss. The next page operation can also reconnect it.
    setTimeout(() => {
      if (!commandSocket && [...targets.values()].some((target) => target.pairingId === pairingId)) {
        connectCommands(pairingId, { port, token });
      }
    }, 3000);
  };
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'session' || !changes.pairing) return;
  const next = changes.pairing.newValue as Pairing | undefined;
  for (const [key, target] of targets) {
    if (target.pairingId !== next?.id) targets.delete(key);
  }
  if (commandSocket && commandSocket.pairingId !== next?.id) {
    const { socket } = commandSocket;
    commandSocket = undefined;
    socket.close();
  }
});

function forgetTab(tabId: number) {
  for (const [key, target] of targets) {
    if (target.tabId === tabId) targets.delete(key);
  }
  if (!targets.size && commandSocket) {
    const { socket } = commandSocket;
    commandSocket = undefined;
    socket.close();
  }
}

chrome.tabs.onRemoved.addListener(forgetTab);
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status === 'loading') forgetTab(tabId);
});

async function sync(update: SyncUpdate, sender: chrome.runtime.MessageSender): Promise<SyncStatus> {
  const problem = parseProblemUrl(update.problemUrl);
  const senderProblem = sender.url ? parseProblemUrl(sender.url) : undefined;
  const tabId = sender.tab?.id;
  const documentId = sender.documentId;
  const noPage: SyncStatus = { result: 'no-page', message: resultMessage['wrong-page'] };
  if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || tabId === undefined || !documentId ||
      !problem || !senderProblem || problemKey(senderProblem) !== problemKey(problem)) return noPage;

  const key = problemKey(problem);
  const { pairing } = await chrome.storage.session.get<{ pairing?: Pairing }>('pairing');
  const credentials = pairing && parsePairingCode(pairing.code);
  if (!pairing || !credentials) {
    return { result: 'no-page', message: '拡張機能のアイコンから VS Code とペアリングしてください。' };
  }
  if (update.action !== 'open' && update.pairingId !== pairing.id) {
    return { result: 'no-page', message: 'ペアリングが変わりました。「VS Code で開く」を押し直してください。' };
  }
  const target = { tabId, documentId, sessionId: update.sessionId, pairingId: pairing.id };
  let destination: Target | undefined;
  // A second tab may keep its own live sync, but explicit commands belong to the last opened tab.
  if (update.action === 'prepare' || update.expiresAt !== undefined) {
    destination = targets.get(key);
    if (destination?.sessionId !== target.sessionId || destination.documentId !== documentId ||
        destination.tabId !== tabId || destination.pairingId !== pairing.id) return noPage;
  }
  const injection = { tabId, documentIds: [documentId] };
  const base = { version: VERSION, token: credentials.token, problem, language: update.language } as const;
  let source = update.source;
  if (update.action !== 'prepare') {
    let request: SyncRequest = { ...base, type: 'read' };
    try {
      if (update.action === 'open') {
        targets.set(key, target);
        const [guard] = await chrome.scripting.executeScript({
          target: injection, world: 'MAIN', func: applySource,
          args: [problem.contestId, problem.taskId, update.runId, update.language],
        });
        if (guard?.result !== 'waiting') {
          if (targets.get(key) === target) targets.delete(key);
          return noPage;
        }
        const [page] = await chrome.scripting.executeScript({
          target: injection, func: collectSamples, args: [problem, SAMPLE_COUNT_LIMIT, SAMPLE_BYTES_LIMIT],
        }).catch(() => []);
        request = { ...base, type: 'open', samples: parseProblemSamples(page?.result) };
      }
      const response = await requestBridge(request, credentials.port);
      if ('error' in response) {
        const retry = response.error === 'source-too-large';
        if (update.action === 'open' && targets.get(key) === target) {
          if (retry) connectCommands(pairing.id, credentials);
          else targets.delete(key);
        }
        return { result: 'failed', message: sourceError[response.error], retry, pairingId: pairing.id };
      }
      if (targets.get(key)?.pairingId === pairing.id) connectCommands(pairing.id, credentials);
      source = response.source;
    } catch (error) {
      if (update.action === 'open' && targets.get(key) === target) targets.delete(key);
      throw error;
    }
  }
  if (source === undefined || (destination && targets.get(key) !== destination)) return noPage;
  const [page] = await chrome.scripting.executeScript({
    target: injection, world: 'MAIN', func: applySource,
    args: [problem.contestId, problem.taskId, update.runId, update.language, source, update.replace, update.expiresAt ?? null],
  });
  const result = page?.result ?? 'wrong-page';
  if (result === 'wrong-page' || result === 'waiting') return noPage;
  const language = LANGUAGE_LABEL[update.language];
  if (result === 'applied') {
    const label = update.action === 'prepare' ? '提出準備済み' : '同期済み';
    return { result, message: `${label} · ${language}`, retry: update.action !== 'prepare', pairingId: pairing.id };
  }
  if (result === 'no-language') return { result, message: `公式フォームに ${language} が見つかりません。`, pairingId: pairing.id };
  return {
    result: result === 'mismatch' ? 'failed' : result,
    message: resultMessage[result],
    retry: update.action !== 'prepare' && (result === 'conflict' || result === 'mismatch'),
    pairingId: pairing.id,
  };
}

chrome.runtime.onMessage.addListener((message: Partial<SyncUpdate> | null, sender, respond) => {
  if (message?.type !== 'sync-source' || (message.action !== 'open' && message.action !== 'read' && message.action !== 'prepare') ||
      typeof message.sessionId !== 'string' || typeof message.runId !== 'string' ||
      typeof message.problemUrl !== 'string' || typeof message.replace !== 'boolean' || !isLanguage(message.language) ||
      (message.action === 'prepare' && (typeof message.source !== 'string' || message.source.length > SOURCE_LIMIT)) ||
      (message.expiresAt !== undefined && (!Number.isSafeInteger(message.expiresAt) || message.expiresAt <= Date.now()))) return;
  void sync(message as SyncUpdate, sender).then(respond, (error) => respond({
    result: 'failed',
    message: error instanceof Error ? error.message : 'VS Code と同期できませんでした。',
    retry: message.action === 'read',
  } satisfies SyncStatus));
  return true;
});
