/// <reference types="chrome" />

import { LANGUAGE_LABEL, parseProblemUrl, problemKey, type BrowserCommand, type BrowserResult, type Language } from '@atcoder-extension/protocol';
import { selectedLanguageOption } from './atcoder';
import type { SyncStatus, SyncUpdate } from './background';

type Run = { id: string; language: Language; source?: string; running: boolean; retry: boolean; timer?: number };

const statusId = 'atcoder-vscode-sync-status';
const freshnessMs = 1750;
const unreachable: SyncStatus = {
  result: 'failed', message: '拡張機能との接続が切れました。問題ページを開き直してください。',
};

function mount() {
  const problemUrl = location.href;
  const problem = parseProblemUrl(problemUrl);
  if (!problem || document.getElementById(statusId)) return;
  const statement = document.getElementById('task-statement');
  const languageField = document.querySelector('form.form-code-submit #select-lang');
  const anchor = languageField ?? statement;

  const panel = document.createElement('div');
  panel.id = statusId;
  panel.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-block:8px 12px';
  const status = document.createElement('span');
  status.setAttribute('role', 'status');

  if (!languageField) {
    status.textContent = 'VS Code で開くには、AtCoder にログインしてこの問題ページを開いてください。';
    panel.append(status);
    anchor?.after(panel);
    return;
  }

  function button(label: string) {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = label;
    return element;
  }

  const open = button('VS Code で開く');
  const stop = button('同期を終了');
  const replace = button('VS Code のコードで置き換える');
  const resume = button('同期を再開');
  stop.hidden = replace.hidden = resume.hidden = true;
  panel.append(open, status, replace, resume, stop);
  languageField.after(panel);

  let sessionId: string | undefined;
  let pairingId: string | undefined;
  let run: Run | undefined;
  let expiry: number | undefined;

  function pause() {
    clearTimeout(run?.timer);
    clearTimeout(expiry);
    delete panel.dataset.readyUntil;
  }

  function begin(language: Language, source?: string): Run {
    pause();
    delete panel.dataset.prepared;
    run = { id: crypto.randomUUID(), language, source, running: false, retry: false };
    panel.dataset.runId = run.id;
    panel.dataset.languageId = selectedLanguageOption()?.value ?? '';
    stop.hidden = false;
    replace.hidden = resume.hidden = true;
    return run;
  }

  async function update(current: Run, action: SyncUpdate['action'], replaceDraft = false, expiresAt?: number): Promise<BrowserResult> {
    if (current.running || run !== current || !sessionId) return 'busy';
    current.running = true;
    replace.disabled = true;
    const requestStarted = Date.now();
    const result = await chrome.runtime.sendMessage<SyncUpdate, SyncStatus | undefined>({
      type: 'sync-source', action, problemUrl, sessionId, pairingId, runId: current.id, language: current.language, replace: replaceDraft,
      source: action === 'prepare' ? current.source : undefined, expiresAt,
    }).catch(() => undefined) ?? unreachable;
    current.running = false;
    if (run !== current) return 'no-page';
    pairingId = result.pairingId ?? pairingId;
    current.retry = result.retry === true;
    status.textContent = result.message;
    replace.disabled = false;
    replace.hidden = result.result !== 'conflict';
    pause();
    if (result.result === 'applied') {
      if (action === 'prepare') {
        panel.dataset.prepared = 'true';
        resume.hidden = false;
      } else if (!document.hidden) {
        const readyUntil = requestStarted + freshnessMs;
        panel.dataset.readyUntil = String(readyUntil);
        expiry = window.setTimeout(() => {
          delete panel.dataset.readyUntil;
          status.textContent = '同期を再確認中…';
        }, Math.max(0, readyUntil - Date.now()));
      }
    }
    if (current.retry && !document.hidden) {
      current.timer = window.setTimeout(() => void update(current, 'read'), result.result === 'applied' ? 450 : 1000);
    }
    return result.result;
  }

  open.addEventListener('click', async (event) => {
    if (!event.isTrusted || open.disabled) return;
    const option = selectedLanguageOption();
    const label = option?.value && !option.matches(':disabled') ? option.label : '';
    const language = /\bCPython\b/i.test(label) ? 'python' : /^C\+\+23\s*\(GCC\b/i.test(label) ? 'cpp' : undefined;
    if (!language) {
      status.textContent = '公式の言語欄で Python (CPython) または C++23 (GCC) を選んでください。';
      return;
    }
    sessionId = crypto.randomUUID();
    pairingId = undefined;
    const current = begin(language);
    status.textContent = `VS Code で ${LANGUAGE_LABEL[language]} を開いています…`;
    open.disabled = true;
    await update(current, 'open');
    open.disabled = false;
  });

  replace.addEventListener('click', (event) => {
    if (!event.isTrusted || !run || run.running || replace.hidden) return;
    void update(run, run.source === undefined ? 'read' : 'prepare', true);
  });
  resume.addEventListener('click', (event) => {
    if (!event.isTrusted || !run || resume.hidden) return;
    void update(begin(run.language), 'read');
  });
  stop.addEventListener('click', (event) => {
    if (!event.isTrusted) return;
    pause();
    run = undefined;
    delete panel.dataset.runId;
    delete panel.dataset.prepared;
    stop.hidden = replace.hidden = resume.hidden = true;
    status.textContent = '同期を終了しました。';
  });
  panel.addEventListener('atcoder-vscode-submit-blocked', () => {
    status.textContent = replace.hidden
      ? '提出を保留しました。同期するか、同期を終了して提出欄を確認してください。'
      : '提出を保留しました。ブラウザの下書きと VS Code のコードを確認してください。';
  });

  function refresh() {
    if (!run?.retry || document.hidden) return;
    clearTimeout(run.timer);
    void update(run, 'read');
  }
  document.addEventListener('visibilitychange', () => document.hidden ? pause() : refresh());
  window.addEventListener('pagehide', pause);
  window.addEventListener('pageshow', refresh);

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || message?.type !== 'browser-command') return;
    const command = message.command as BrowserCommand;
    if (!sessionId || message.sessionId !== sessionId || problemKey(command.problem) !== problemKey(problem) ||
        Date.now() >= command.expiresAt) {
      respond('no-page' satisfies BrowserResult);
      return;
    }
    if (open.disabled) {
      respond('busy' satisfies BrowserResult);
      return;
    }
    const current = begin(command.language, command.action === 'switch' ? undefined : command.source);
    status.textContent = command.action === 'switch' ? 'VS Code の言語を反映中…' : '提出を準備中…';
    void update(current, command.action === 'switch' ? 'read' : 'prepare', false, command.expiresAt).then(respond);
    return true;
  });
}

mount();
