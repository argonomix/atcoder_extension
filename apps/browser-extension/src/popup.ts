/// <reference types="chrome" />

import { VERSION, parsePairingCode, parseProblemUrl } from '@atcoder-extension/protocol';
import { requestBridge, type Pairing } from './connection';

const pairing = document.querySelector<HTMLInputElement>('#pairing')!;
const check = document.querySelector<HTMLButtonElement>('#check')!;
const label = document.querySelector<HTMLElement>('#problem')!;
const status = document.querySelector<HTMLElement>('#status')!;

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const problem = tab?.url ? parseProblemUrl(tab.url) : undefined;
  if (!problem) {
    label.textContent = 'AtCoder の問題ページで拡張機能を開いてください。';
    return;
  }
  label.textContent = `${problem.contestId} / ${problem.taskId}`;
  const stored = await chrome.storage.session.get<{ pairing?: Pairing }>('pairing');
  if (!pairing.value && stored.pairing) pairing.value = stored.pairing.code;

  check.addEventListener('click', async () => {
    const code = pairing.value.trim();
    const credentials = parsePairingCode(code);
    if (!credentials) {
      status.textContent = 'VS Code のペアリングコードを貼り付けてください。';
      pairing.focus();
      return;
    }
    check.disabled = pairing.disabled = true;
    status.textContent = 'VS Code に接続中…';
    try {
      await requestBridge({ type: 'probe', version: VERSION, token: credentials.token, problem }, credentials.port);
      const { pairing: current } = await chrome.storage.session.get<{ pairing?: Pairing }>('pairing');
      if (current?.code !== code) await chrome.storage.session.set({ pairing: { id: crypto.randomUUID(), code } });
      status.textContent = '接続しました。問題ページの「VS Code で開く」を押してください。';
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'VS Code に接続できませんでした。';
    } finally {
      check.disabled = pairing.disabled = false;
    }
  });
  check.disabled = false;
}

void init().catch(() => {
  status.textContent = 'このタブにアクセスできませんでした。問題ページで拡張機能を開き直してください。';
});
