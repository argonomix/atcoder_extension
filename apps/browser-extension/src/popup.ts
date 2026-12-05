/// <reference types="chrome" />

import {
  BRIDGE_HOST, BRIDGE_PATH, REQUEST_TIMEOUT_MS, VERSION, parsePairingCode, parseProblemUrl,
  parseProbeResponse, type Problem, type ProbeRequest, type ProbeResponse,
} from '@atcoder-extension/protocol';
import { applyProbe, type ApplyResult } from './atcoder';

const pairing = document.querySelector<HTMLInputElement>('#pairing')!;
const check = document.querySelector<HTMLButtonElement>('#check')!;
const insert = document.querySelector<HTMLButtonElement>('#insert')!;
const label = document.querySelector<HTMLElement>('#problem')!;
const status = document.querySelector<HTMLElement>('#status')!;

function requestProbe(port: number, token: string, problem: Problem): Promise<ProbeResponse> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws://${BRIDGE_HOST}:${port}${BRIDGE_PATH}`);
    const timeout = setTimeout(() => fail('VS Code への接続がタイムアウトしました。'), REQUEST_TIMEOUT_MS);
    const cleanup = () => {
      clearTimeout(timeout);
      socket.onclose = socket.onerror = null;
      socket.close();
    };
    function fail(message: string) {
      cleanup();
      reject(new Error(message));
    }
    socket.onopen = () => {
      const request: ProbeRequest = { type: 'probe', version: VERSION, token, problem };
      socket.send(JSON.stringify(request));
    };
    socket.onerror = () => fail('VS Code に接続できません。ブリッジと拡張機能 ID を確認してください。');
    socket.onclose = (event) => fail(event.code === 1008
      ? 'ペアリングが拒否されました。VS Code でコードをコピーし直してください。'
      : 'VS Code との接続が切断されました。');
    socket.onmessage = ({ data }) => {
      const response = typeof data === 'string' ? parseProbeResponse(data, problem) : undefined;
      if (!response) {
        fail('VS Code から想定外の応答を受け取りました。');
        return;
      }
      cleanup();
      resolve(response);
    };
  });
}

const resultMessage: Record<ApplyResult, string> = {
  applied: 'Python (CPython) を選択し、エディタとフォームの値が一致することを確認しました。',
  'no-form': '公式の提出欄が見つかりません。AtCoder にログインして問題ページを開き直してください。',
  'no-python': '公式フォームに Python (CPython) が見つかりません。',
  'has-code': '提出欄にコードがあるため、上書きしませんでした。',
  'wrong-page': '問題ページが変わりました。拡張機能を開き直してください。',
  mismatch: '公式フォームへの反映を確認できませんでした。提出欄の内容と言語を確認してください。',
};

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const tabId = tab?.id;
  const problem = tab?.url ? parseProblemUrl(tab.url) : undefined;
  if (tabId === undefined || !problem) {
    label.textContent = 'AtCoder の問題ページで拡張機能を開いてください。';
    return;
  }
  label.textContent = `${problem.contestId} / ${problem.taskId}`;
  const stored = await chrome.storage.session.get('pairingCode');
  if (!pairing.value && typeof stored.pairingCode === 'string') pairing.value = stored.pairingCode;

  // Capture the document before pairing so a reload cannot redirect the write.
  const [page] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => location.href,
  });
  if (!page?.documentId || page.result !== tab.url) {
    status.textContent = resultMessage['wrong-page'];
    return;
  }
  const documentId = page.documentId;

  const run = async (apply: boolean) => {
    const code = pairing.value.trim();
    const credentials = parsePairingCode(code);
    if (!credentials) {
      status.textContent = 'VS Code のペアリングコードを貼り付けてください。';
      pairing.focus();
      return;
    }
    check.disabled = insert.disabled = pairing.disabled = true;
    status.textContent = 'VS Code に接続中…';
    try {
      const response = await requestProbe(credentials.port, credentials.token, problem);
      await chrome.storage.session.set({ pairingCode: code });
      if (!apply) {
        status.textContent = 'VS Code との認証済み接続を確認しました。';
        return;
      }

      const [result] = await chrome.scripting.executeScript({
        target: { tabId, documentIds: [documentId] },
        world: 'MAIN',
        func: applyProbe,
        args: [problem.contestId, problem.taskId, response.source],
      }).catch(() => []);
      status.textContent = resultMessage[result?.result ?? 'wrong-page'];
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : '接続を確認できませんでした。';
    } finally {
      check.disabled = insert.disabled = pairing.disabled = false;
    }
  };

  check.addEventListener('click', () => void run(false));
  insert.addEventListener('click', () => void run(true));
  check.disabled = insert.disabled = false;
}

void init().catch(() => {
  status.textContent = 'このタブにアクセスできませんでした。問題ページで拡張機能を開き直してください。';
});
