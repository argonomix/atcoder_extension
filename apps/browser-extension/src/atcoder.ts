type AceEditor = {
  getValue(): string;
  setValue(value: string, cursorPosition: number): void;
};
type AtCoderWindow = Window & {
  ace?: { edit(element: HTMLElement): AceEditor };
};

export type ApplyResult = 'applied' | 'wrong-page' | 'no-form' | 'no-python' | 'has-code' | 'mismatch';

// Chrome serializes this function when running it in the page's main world.
export function applyProbe(contestId: string, taskId: string, source: string): ApplyResult {
  const path = `/contests/${contestId}/tasks/${taskId}`;
  if (location.origin !== 'https://atcoder.jp' ||
      (location.pathname !== path && location.pathname !== `${path}/`)) return 'wrong-page';

  const page = window as AtCoderWindow;
  const editorElement = document.querySelector<HTMLElement>('#editor.ace_editor');
  const textarea = document.querySelector<HTMLTextAreaElement>('textarea#plain-textarea');
  const form = textarea?.closest('form.form-code-submit');
  if (!editorElement || !textarea || !(form instanceof HTMLFormElement) ||
      !form.contains(editorElement) || !page.ace) return 'no-form';

  const task = form.elements.namedItem('data.TaskScreenName');
  if ((task instanceof HTMLInputElement || task instanceof HTMLSelectElement) && task.value !== taskId) {
    return 'wrong-page';
  }

  const select = [...form.querySelectorAll<HTMLSelectElement>('#select-lang select[name="data.LanguageId"]')]
    .find((element) => !element.matches(':disabled') && element.parentElement?.getClientRects().length);
  const python = select && [...select.options].find((option) =>
    option.value && !option.matches(':disabled') && /\bCPython\b/i.test(option.label),
  );
  if (!select || !python) return 'no-python';

  if (!textarea.name || form.elements.namedItem(textarea.name) !== textarea || textarea.matches(':disabled')) {
    return 'no-form';
  }

  const editor = page.ace.edit(editorElement);
  if (editor.getValue() !== '' || textarea.value !== '') return 'has-code';

  select.value = python.value;
  select.dispatchEvent(new Event('change', { bubbles: true }));
  if (select.value !== python.value) return 'mismatch';
  if (editor.getValue() !== '' || textarea.value !== '') return 'has-code';

  editor.setValue(source, -1);
  textarea.value = source;
  textarea.dispatchEvent(new Event('input', { bubbles: true }));

  // AtCoder copies Ace into this same textarea on submit when Ace mode is active.
  const data = new FormData(form);
  return editor.getValue() === source && data.get(textarea.name) === source &&
    data.get('data.LanguageId') === python.value ? 'applied' : 'mismatch';
}
