/// <reference types="chrome" />

import type { SyncStatus, SyncUpdate } from './background';
import { LANGUAGE_LABEL, type Language } from '@atcoder-extension/protocol';

type Run = { id: string; pairingId: string; problemUrl: string; language: Language; running: boolean; retry: boolean; timer?: number };

const statusId = 'atcoder-vscode-sync-status';
const freshnessMs = 1750;
const unreachable: SyncStatus = {
  applied: false, message: '拡張機能との接続が切れました。問題ページを開き直してください。', retry: false,
};

if (!document.getElementById(statusId)) {
  const panel = document.createElement('aside');
  panel.id = statusId;
  panel.hidden = true;
  panel.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:9999;max-width:360px;padding:10px 12px;background:#fff;color:#222;border:1px solid #aaa;border-radius:6px;box-shadow:0 2px 8px #0002;font:14px system-ui';
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  const stop = document.createElement('button');
  stop.type = 'button';
  stop.textContent = '同期を終了';
  stop.style.marginLeft = '8px';
  const replace = document.createElement('button');
  replace.type = 'button';
  replace.textContent = 'VS Code のコードで置き換える';
  replace.hidden = true;
  replace.style.marginLeft = '8px';
  const switchLanguage = document.createElement('button');
  switchLanguage.type = 'button';
  switchLanguage.style.marginLeft = '8px';
  panel.append(status, switchLanguage, stop, replace);
  document.body.append(panel);

  let run: Run | undefined;
  let expiry: number | undefined;
  switchLanguage.addEventListener('click', (event) => {
    if (!event.isTrusted || !run) return;
    start(run.pairingId, run.problemUrl, run.language === 'python' ? 'cpp' : 'python');
  });
  replace.addEventListener('click', (event) => {
    if (!event.isTrusted || !run || run.running || replace.hidden) return;
    clearTimeout(run.timer);
    void update(run, 'read', true);
  });
  stop.addEventListener('click', () => {
    pause();
    run = undefined;
    delete panel.dataset.runId;
    panel.hidden = true;
  });
  panel.addEventListener('atcoder-vscode-submit-blocked', () => {
    status.textContent = replace.hidden
      ? '提出を保留しました。同期済みになるまで待つか、同期を終了して提出欄を確認してください。'
      : '提出を保留しました。同期を再開するには VS Code のコードを反映してください。';
  });

  async function update(current: Run, action: SyncUpdate['action'], replaceDraft = false) {
    if (current.running || run !== current) return;
    current.running = true;
    replace.disabled = true;
    const requestStarted = Date.now();
    const result = await chrome.runtime.sendMessage<SyncUpdate, SyncStatus | undefined>({
      type: 'sync-source', action, pairingId: current.pairingId, runId: current.id, problemUrl: current.problemUrl,
      language: current.language, replace: replaceDraft,
    }).catch(() => undefined) ?? unreachable;
    current.running = false;
    if (run !== current) return;
    current.retry = result.retry;
    status.textContent = result.message;
    switchLanguage.disabled = false;
    replace.disabled = false;
    replace.hidden = !result.conflict;
    clearTimeout(expiry);
    delete panel.dataset.readyUntil;
    if (result.applied && !document.hidden) {
      const readyUntil = requestStarted + freshnessMs;
      panel.dataset.readyUntil = String(readyUntil);
      expiry = window.setTimeout(() => {
        delete panel.dataset.readyUntil;
        status.textContent = '同期を再確認中…';
      }, Math.max(0, readyUntil - Date.now()));
    }
    if (current.retry && !document.hidden) {
      current.timer = window.setTimeout(() => void update(current, 'read'), result.applied ? 450 : 1000);
    }
  }

  function pause() {
    clearTimeout(run?.timer);
    clearTimeout(expiry);
    delete panel.dataset.readyUntil;
    if (run?.retry) status.textContent = '同期を再確認中…';
  }
  function resume() {
    if (run?.retry && !document.hidden) {
      clearTimeout(run.timer);
      void update(run, 'read');
    }
  }
  document.addEventListener('visibilitychange', () => document.hidden ? pause() : resume());
  window.addEventListener('pagehide', pause);
  window.addEventListener('pageshow', resume);

  function start(pairingId: string, problemUrl: string, language: Language) {
    pause();
    run = { id: crypto.randomUUID(), pairingId, problemUrl, language, running: false, retry: true };
    panel.dataset.runId = run.id;
    status.textContent = `VS Code で ${LANGUAGE_LABEL[language]} を開いています…`;
    switchLanguage.textContent = language === 'python' ? 'C++ に切り替え' : 'Python に切り替え';
    switchLanguage.disabled = true;
    replace.hidden = true;
    panel.hidden = false;
    void update(run, 'open');
  }

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || message?.type !== 'start-sync' ||
        typeof message.pairingId !== 'string' || typeof message.problemUrl !== 'string') return;
    start(message.pairingId, message.problemUrl, run?.language ?? 'python');
    respond(true);
  });
}
