/// <reference types="chrome" />

import { VERSION, parsePairingCode, parseProblemUrl } from '@atcoder-extension/protocol';
import { applySource } from './atcoder';
import { requestBridge, type Pairing } from './connection';

const pairing = document.querySelector<HTMLInputElement>('#pairing')!;
const check = document.querySelector<HTMLButtonElement>('#check')!;
const open = document.querySelector<HTMLButtonElement>('#open')!;
const label = document.querySelector<HTMLElement>('#problem')!;
const status = document.querySelector<HTMLElement>('#status')!;

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const tabId = tab?.id;
  const problem = tab?.url ? parseProblemUrl(tab.url) : undefined;
  if (tabId === undefined || !problem) {
    label.textContent = 'AtCoder の問題ページで拡張機能を開いてください。';
    return;
  }
  label.textContent = `${problem.contestId} / ${problem.taskId}`;
  const stored = await chrome.storage.session.get<{ pairing?: Pairing }>('pairing');
  if (!pairing.value && stored.pairing) pairing.value = stored.pairing.code;

  // Bind all later actions to this document, including across reloads of the same URL.
  const [page] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => location.href,
  });
  if (!page?.documentId || page.result !== tab.url) {
    status.textContent = '問題ページが変わりました。拡張機能を開き直してください。';
    return;
  }
  const documentId = page.documentId;

  const run = async (startSync: boolean) => {
    const code = pairing.value.trim();
    const credentials = parsePairingCode(code);
    if (!credentials) {
      status.textContent = 'VS Code のペアリングコードを貼り付けてください。';
      pairing.focus();
      return;
    }
    check.disabled = open.disabled = pairing.disabled = true;
    status.textContent = 'VS Code に接続中…';
    try {
      await requestBridge(
        { type: 'probe', version: VERSION, token: credentials.token, problem }, credentials.port,
      );
      const current = (await chrome.storage.session.get<{ pairing?: Pairing }>('pairing')).pairing;
      const selected = current?.code === code ? current : { id: crypto.randomUUID(), code };
      await chrome.storage.session.set({ pairing: selected });
      if (!startSync) {
        status.textContent = 'VS Code との認証済み接続を確認しました。';
        return;
      }

      const target = { tabId, documentIds: [documentId] };
      const [guard] = await chrome.scripting.executeScript({
        target, world: 'MAIN', func: applySource, args: [problem.contestId, problem.taskId, '', 'python'],
      });
      if (guard?.result !== 'waiting') throw new Error('問題ページが変わりました。拡張機能を開き直してください。');
      await chrome.scripting.executeScript({ target, files: ['sync.js'] });
      const started = await chrome.tabs.sendMessage(tabId, {
        type: 'start-sync', pairingId: selected.id, problemUrl: page.result,
      }, { documentId });
      if (started !== true) throw new Error('問題ページで同期を開始できませんでした。');
      window.close();
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'VS Code に接続できませんでした。';
    } finally {
      check.disabled = open.disabled = pairing.disabled = false;
    }
  };

  check.addEventListener('click', () => void run(false));
  open.addEventListener('click', () => void run(true));
  check.disabled = open.disabled = false;
}

void init().catch(() => {
  status.textContent = 'このタブにアクセスできませんでした。問題ページで拡張機能を開き直してください。';
});
