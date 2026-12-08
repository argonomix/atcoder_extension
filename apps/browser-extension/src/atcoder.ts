/// <reference types="chrome" />

import type { Language } from '@atcoder-extension/protocol';

type AceEditor = {
  getValue(): string;
  setValue(value: string, cursorPosition: number): void;
};
type AtCoderWindow = Window & {
  ace?: { edit(element: HTMLElement): AceEditor };
};
type AppliedSource = {
  runId: string;
  source: string;
  form: HTMLFormElement;
  isCurrent(): boolean;
};

export type ApplyResult = 'applied' | 'wrong-page' | 'no-form' | 'no-language' | 'language-changed' |
  'conflict' | 'mismatch' | 'waiting';

export function selectedLanguageOption(): HTMLOptionElement | undefined {
  const selects = document.querySelectorAll<HTMLSelectElement>(
    'form.form-code-submit #select-lang select[name="data.LanguageId"]',
  );
  return [...selects].find((element) =>
    !element.matches(':disabled') && element.parentElement?.getClientRects().length,
  )?.selectedOptions[0];
}

// Chrome serializes this function when running it in the page's main world.
export function applySource(
  contestId: string, taskId: string, runId: string, language: Language, source?: string, replace = false,
  expiresAt?: number | null,
): ApplyResult {
  const path = `/contests/${contestId}/tasks/${taskId}`;
  const isProblemPage = () => location.origin === 'https://atcoder.jp' &&
    (location.pathname === path || location.pathname === `${path}/`);
  if (!isProblemPage() || (typeof expiresAt === 'number' && Date.now() >= expiresAt)) return 'wrong-page';

  const key = Symbol.for('atcoder-vscode.sync');
  const context = document as Document & { [key]?: { applied?: AppliedSource } };
  if (!context[key]) {
    context[key] = {};
    const guard = (event: Event) => {
      const status = document.getElementById('atcoder-vscode-sync-status');
      if (!status?.dataset.runId) return;
      const target = event.target;
      const submitter = target instanceof Element
        ? target.closest('button[type="submit"], button:not([type]), input[type="submit"]') : null;
      const targetForm = event.type === 'submit' ? target : submitter?.closest('form');
      if (!(targetForm instanceof HTMLFormElement) || !targetForm.matches('form.form-code-submit')) return;
      const applied = context[key]?.applied;
      const readyUntil = Number(status.dataset.readyUntil);
      if (applied?.runId === status.dataset.runId && applied.form === targetForm &&
          (status.dataset.prepared === 'true' || Date.now() < readyUntil) && applied.isCurrent()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      status.dispatchEvent(new Event('atcoder-vscode-submit-blocked'));
    };
    document.addEventListener('click', guard, true);
    document.addEventListener('submit', guard, true);
  }
  const status = document.getElementById('atcoder-vscode-sync-status');
  if (status?.dataset.runId !== runId) return 'wrong-page';
  if (source === undefined) return 'waiting';

  const page = window as AtCoderWindow;
  const editorElement = document.querySelector<HTMLElement>('#editor.ace_editor');
  const textarea = document.querySelector<HTMLTextAreaElement>('textarea#plain-textarea');
  const form = textarea?.closest('form.form-code-submit');
  if (!editorElement || !textarea || !(form instanceof HTMLFormElement) ||
      !form.contains(editorElement) || !page.ace) return 'no-form';

  const task = form.elements.namedItem('data.TaskScreenName');
  if (!(task instanceof HTMLInputElement || task instanceof HTMLSelectElement) || task.value !== taskId) return 'wrong-page';

  const select = [...form.querySelectorAll<HTMLSelectElement>('#select-lang select[name="data.LanguageId"]')]
    .find((element) => !element.matches(':disabled') && element.parentElement?.getClientRects().length);
  const label = language === 'cpp' ? /^C\+\+23\s*\(GCC\b/i : /\bCPython\b/i;
  const available = (item: HTMLOptionElement) => item.value && !item.matches(':disabled') && label.test(item.label);
  const selected = select?.selectedOptions[0];
  const option = selected && available(selected) ? selected : select && [...select.options].find(available);
  if (!select || !option) return 'no-language';
  if (status.dataset.languageId !== select.value) return 'language-changed';

  if (!textarea.name || form.elements.namedItem(textarea.name) !== textarea || textarea.matches(':disabled')) {
    return 'no-form';
  }

  const editor = page.ace.edit(editorElement);
  const state = context[key];
  // AtCoder copies the visible editor into the other editor when switching modes.
  const activeSource = () => textarea.getClientRects().length ? textarea.value : editor.getValue();
  const codeMatches = (value: string) => editor.getValue() === value && textarea.value === value;
  const previous = state.applied?.form === form ? state.applied : undefined;
  const draft = activeSource();
  const emptyOnStart = previous?.runId !== runId && draft === '';
  if (!replace && draft !== source && draft !== previous?.source && !emptyOnStart) return 'conflict';

  if (select.value !== option.value) {
    select.value = option.value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    if (select.value !== option.value || activeSource() !== draft) return 'mismatch';
  }
  if (editor.getValue() !== source) editor.setValue(source, -1);
  if (textarea.value !== source) {
    textarea.value = source;
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // AtCoder copies Ace into this same textarea on submit when Ace mode is active.
  const isCurrent = () => {
    if (!isProblemPage() || !codeMatches(source) || select.value !== option.value || !form.isConnected) return false;
    const data = new FormData(form);
    return data.get('data.TaskScreenName') === taskId && data.get(textarea.name) === source &&
      data.get('data.LanguageId') === option.value;
  };
  if (!isCurrent()) return 'mismatch';
  status.dataset.languageId = option.value;
  state.applied = { runId, source, form, isCurrent };
  return 'applied';
}
